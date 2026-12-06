/**
 * @module shared/scheduler/apiScheduler
 * @description The scheduler every Okta API request goes through, running in the background
 * service worker. Reach for it to schedule, gate, cancel or observe requests.
 *
 * @remarks
 * - Requests queue by priority. Concurrency is bounded globally and per Okta rate-limit
 *   bucket, and gating reads the parsed rate-limit headers per bucket. An exhausted
 *   `/api/v1/apps` budget stops app traffic without stopping a group lookup that has its own.
 * - Retries use exponential backoff, and a resolved failure is retried on 429 only.
 * - Identical in-flight or queued GETs for the same tab are coalesced onto one leader request.
 * - A 401 suspends the tab's session: further requests for that tab settle against the known
 *   failure, apart from one probe at a time.
 * - Plans (declared request budgets) are advisory and gate nothing, except a leg's declared
 *   pace cap, which holds back only that plan's own requests.
 * - State changes are broadcast to subscribers; see {@link ApiScheduler.onStateChange}.
 *
 * @see docs/scheduler.md
 */

import { createLogger } from '../utils/logger';
import { flushAllPending, recordRequest } from '../requestLog';
import { OperationCancelledError } from './cancellation';
import { RateLimitDetector, bucketOf, percentRemaining } from './rateLimitDetector';
import { PlanRegistry, type PlanDeclaration, type PlanEstimate } from './plan';
import { isSessionExpired, normalizeRequestResult } from './requestResult';
import type {
  QueuedRequest,
  RequestPriority,
  SchedulerStatus,
  SchedulerConfig,
  SchedulerState,
  SchedulerMetrics,
  RequestFailure,
  RequestResult,
  RateLimitInfo,
  BucketState,
} from './types';

const log = createLogger('ApiScheduler');

/**
 * Upper bound on the per-bucket cap derived for a caller who sets
 * `maxConcurrent` but not {@link SchedulerConfig.maxConcurrentPerBucket}.
 *
 * Not a tuning knob: raising it lets a one-line config edit seat more
 * concurrent requests against a single Okta bucket than any build has run with.
 */
const PRE_BUCKET_CAP_CEILING = 5;

const DEFAULT_CONFIG: SchedulerConfig = {
  // Ten total, four per bucket: a bucket is the only thing Okta meters, and at
  // 10/4 two saturated families still leave two seats for a third.
  maxConcurrent: 10,
  maxConcurrentPerBucket: 4,
  minRemainingThreshold: 10, // Cooldown when <10% remaining
  cooldownDuration: 30000, // 30 seconds cooldown fallback
  retryDelay: 2000, // 2 second base retry delay
  maxRetries: 2, // Retry up to 2 times
  requestTimeout: 30000, // 30 second timeout per request
};

/**
 * Key for the gate that is not any one bucket's: the most-restrictive
 * observation seen anywhere, which governs a request whose own bucket Okta has
 * not reported on yet. Not a valid Okta path, so it can never collide with a
 * real bucket key from `bucketOf`.
 */
const GLOBAL_GATE = '*';

/**
 * How many cancelled plan ids to remember. Only has to outlast the unwinding of
 * the operations that were cancelled, which is a matter of seconds.
 */
const MAX_CANCELLED_PLANS = 64;

/**
 * How long a bucket stays listed after its last request settled. Ten minutes
 * outlives both the ~60s header expiry and the 5-minute `PLAN_STALE_MS` reap,
 * so a row's disappearance is governed by this one value.
 */
const BUCKET_MEMORY_MS = 10 * 60 * 1000;

/**
 * How many settled buckets are remembered at once, least-recently-active
 * evicted first. A bound on the list the UI must render: `bucketOf` keys an
 * unrecognised path under itself, so the key space is not closed.
 */
const MAX_REMEMBERED_BUCKETS = 12;

/**
 * Statuses a *resolved* failure may be retried on.
 *
 * 429 only: it is the one status meaning the same request will work shortly.
 * A 401 is handled as session suspension instead, a 403 repeats forever, and a
 * 5xx would mean re-issuing a write whose fate this layer cannot know.
 * Transport throws and timeouts reach {@link ApiScheduler.retryRequest} via the
 * `catch` instead.
 */
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([429]);

/**
 * Priority queue and executor for Okta API requests. One instance is created in
 * the background worker; the processing loop starts in the constructor.
 */
export class ApiScheduler {
  private queue: QueuedRequest[] = [];
  private activeRequests: Map<string, QueuedRequest> = new Map();
  // Identical in-flight/queued GETs coalesced onto one leader request. Extra
  // callers wait for the leader's result instead of issuing their own fetch.
  private coalescableGets: Map<
    string,
    {
      request: QueuedRequest;
      waiters: Array<{ resolve: (r: RequestResult) => void; reject: (e: Error) => void }>;
    }
  > = new Map();
  private rateLimitDetector: RateLimitDetector;
  /**
   * Declared-but-unspent work (`shared/scheduler/plan`). Its estimates are
   * advisory and gate nothing; they feed the Activity Bar's view of what an
   * operation intends to spend. The one thing it gates is a leg's declared
   * pace cap, which holds back only that plan's own requests (see
   * {@link gateFor}).
   */
  private plans: PlanRegistry;
  private config: SchedulerConfig;
  private status: SchedulerStatus = 'idle';
  /**
   * When each armed gate lifts, keyed by rate-limit bucket, plus
   * {@link GLOBAL_GATE} — the most-restrictive-anywhere backstop that governs a
   * request whose own bucket Okta has not reported on (see {@link gateKeyFor}).
   */
  private cooldowns: Map<string, number> = new Map();
  /**
   * Buckets that have gone quiet but are still worth listing, holding only when
   * a request last settled there.
   *
   * It retains the row's existence and nothing else — no budget number is kept
   * here, so a lapsed header reading can never be resurrected as a current one;
   * {@link buildBucketStates} reads every count and limit from the live
   * sources. Not persisted across a service-worker suspension.
   */
  private rememberedBuckets: Map<string, { lastActiveAt: number }> = new Map();
  private isPaused: boolean = false;
  private processingInterval: ReturnType<typeof setInterval> | null = null;
  // Re-entrancy guard for processQueue: notifyStateChange runs listeners
  // synchronously mid-drain, and a listener may call back into the scheduler.
  // A blocked call marks `reprocessRequested` so the running drain loops again
  // instead of double-dispatching (or silently dropping the wake-up).
  private isProcessing: boolean = false;
  private reprocessRequested: boolean = false;
  // Bumped by clearQueue() (a user Cancel). A request sleeping in retry backoff
  // captures this before it waits and, on waking, rejects instead of reviving if
  // the value moved — so Cancel also stops mid-backoff requests, not just queued ones.
  private cancelGeneration: number = 0;

  // Plans the user has cancelled, kept as a tombstone after the plan itself is
  // gone. Cancelling drops what is queued, but the loop that was feeding the
  // queue is still running and would enqueue its next request a moment later;
  // without this, "cancel this operation" would drop one batch and then watch
  // the operation carry on regardless.
  private cancelledPlans: string[] = [];

  /**
   * Tabs whose Okta session the scheduler has watched expire, each holding the
   * 401 failure that proved it.
   *
   * Keyed by tab because a tab holds one origin's session: an admin with two
   * orgs open has not lost both because one expired.
   */
  private expiredSessions: Map<number, RequestFailure> = new Map();

  // Metrics
  private metrics: SchedulerMetrics = {
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    retriedRequests: 0,
    cacheHits: 0,
    coalescedRequests: 0,
    averageWaitTime: 0,
    averageExecutionTime: 0,
    cooldownEvents: 0,
    throttleEvents: 0,
  };

  private lastError: string | null = null;
  private stateListeners: Set<(state: SchedulerState) => void> = new Set();
  private dirtyListeners: Set<() => void> = new Set();

  /**
   * @param config - Partial overrides merged over `DEFAULT_CONFIG`.
   * @throws When `maxConcurrentPerBucket` is supplied and is not strictly
   * between zero and the effective `maxConcurrent` — a cap at or above the
   * global ceiling governs nothing.
   */
  constructor(config: Partial<SchedulerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    // A caller that moves the ceiling and says nothing about the per-bucket cap
    // gets a derived one: the default 4 is stated relative to the default
    // ceiling of 10, so it cannot simply be carried over. Clamping to
    // PRE_BUCKET_CAP_CEILING means a raised ceiling widens parallelism *across*
    // buckets only, never within one.
    if (config.maxConcurrent !== undefined && config.maxConcurrentPerBucket === undefined) {
      this.config.maxConcurrentPerBucket = Math.min(
        PRE_BUCKET_CAP_CEILING,
        this.config.maxConcurrent,
      );
    }

    // Only an explicit cap is validated; the derived one is clamped by
    // construction.
    if (config.maxConcurrentPerBucket !== undefined) {
      const { maxConcurrent, maxConcurrentPerBucket } = this.config;
      if (maxConcurrentPerBucket <= 0 || maxConcurrentPerBucket >= maxConcurrent) {
        throw new Error(
          `maxConcurrentPerBucket must satisfy 0 < ${maxConcurrentPerBucket} < ${maxConcurrent}`,
        );
      }
    }
    this.rateLimitDetector = new RateLimitDetector();
    this.plans = new PlanRegistry(bucketOf);

    log.debug('Initialized with config:', this.config);

    // Start processing loop
    this.startProcessing();
  }

  /**
   * Enqueue an API request and resolve when it completes (or rejects after
   * retries are exhausted).
   *
   * @param endpoint - Okta path (may include query string).
   * @param method - HTTP method.
   * @param body - Optional request body (ignored for GET).
   * @param tabId - Tab whose content script executes the fetch.
   * @param priority - Queue priority; higher runs first.
   * @param reason - Human-readable "why", recorded to the verbose request
   * audit log ({@link recordRequest}) when the request settles. Omit only when
   * there is genuinely no caller-facing label; it falls back to a generic one.
   * @param planId - The operation plan this request belongs to, if any.
   * @param logQuery - `false` records the request in the request log by its
   * path alone, the query withheld ({@link QueuedRequest.logQuery}).
   * @returns The {@link RequestResult} once the request settles.
   */
  async scheduleRequest(
    endpoint: string,
    method: string,
    body: unknown,
    tabId: number,
    priority: RequestPriority = 'normal',
    reason?: string,
    planId?: string,
    logQuery?: boolean,
  ): Promise<RequestResult> {
    // A request belonging to a cancelled operation never enters the queue — the
    // one place the plan ledger is authoritative rather than advisory.
    if (planId && this.cancelledPlans.includes(planId)) {
      throw new OperationCancelledError();
    }

    // The session behind this tab is known to be gone and a probe is already
    // out. Settle against the known 401 rather than spending a request to
    // rediscover it; settled, not rejected, because callers already
    // handle a `RequestResult` failure.
    const expired = this.expiredSessions.get(tabId);
    if (expired && !this.canProbe(tabId)) {
      return this.sessionExpiredFailure(expired);
    }

    const dedupKey = this.getGetDedupKey(method, endpoint, tabId);

    // Coalesce an identical in-flight/queued GET onto the leader's result.
    if (dedupKey) {
      const existing = this.coalescableGets.get(dedupKey);
      if (existing) {
        this.metrics.coalescedRequests++;
        // The leader is recorded when it settles, so a joiner can still tighten
        // it: if any caller asked for the query withheld, the one entry is.
        if (logQuery === false) existing.request.logQuery = false;
        log.debug('Coalescing duplicate GET onto in-flight request:', {
          endpoint: endpoint.split('?')[0],
        });
        return new Promise((resolve, reject) => existing.waiters.push({ resolve, reject }));
      }
    }

    return new Promise((resolve, reject) => {
      const request: QueuedRequest = {
        id: this.generateRequestId(),
        endpoint,
        method,
        body,
        priority,
        tabId,
        timestamp: Date.now(),
        reason,
        planId,
        logQuery,
        resolve: (result: RequestResult) => resolve(result),
        reject,
        retryCount: 0,
        maxRetries: this.config.maxRetries,
      };

      // Register this GET as the coalescing leader and fan its result out to any
      // callers that joined while it was in flight, clearing the slot on settle.
      if (dedupKey) {
        const entry: {
          request: QueuedRequest;
          waiters: Array<{ resolve: (r: RequestResult) => void; reject: (e: Error) => void }>;
        } = { request, waiters: [] };
        this.coalescableGets.set(dedupKey, entry);
        request.resolve = (result: RequestResult) => {
          this.coalescableGets.delete(dedupKey);
          resolve(result);
          entry.waiters.forEach((w) => w.resolve(result));
        };
        request.reject = (error: Error) => {
          this.coalescableGets.delete(dedupKey);
          reject(error);
          entry.waiters.forEach((w) => w.reject(error));
        };
      }

      this.addToQueue(request);
      this.metrics.totalRequests++;
      this.notifyStateChange();

      // Restart the fallback interval if the idle scheduler stopped it.
      this.startProcessing();

      // Deferred one microtask so a synchronous burst of schedules is fully
      // enqueued (and priority-ordered) before the first dispatch.
      void Promise.resolve().then(() => this.processQueue());

      log.debug('Scheduled request:', {
        id: request.id,
        endpoint: endpoint.split('?')[0],
        method,
        priority,
        queueLength: this.queue.length,
      });
    });
  }

  /**
   * Coalescing key for an idempotent GET, or `null` for mutations. Includes the
   * full endpoint so query strings stay distinct, and the tabId so identical
   * paths against different orgs never share one response.
   */
  private getGetDedupKey(method: string, endpoint: string, tabId: number): string | null {
    return method.toUpperCase() === 'GET' ? `GET ${tabId} ${endpoint}` : null;
  }

  /** Insert into the queue in priority order (interactive > high > normal > low). */
  private addToQueue(request: QueuedRequest): void {
    const priorityOrder = { interactive: 0, high: 1, normal: 2, low: 3 };
    const requestPriorityValue = priorityOrder[request.priority];

    let insertIndex = this.queue.length;
    for (let i = 0; i < this.queue.length; i++) {
      if (priorityOrder[this.queue[i].priority] > requestPriorityValue) {
        insertIndex = i;
        break;
      }
    }

    this.queue.splice(insertIndex, 0, request);
  }

  /** Start the fallback processing loop, if it is not already running. */
  private startProcessing(): void {
    if (this.processingInterval) return;

    // Fallback tick: dispatch is event-driven (on schedule and on settle), but
    // the 50ms loop still catches time-based wake-ups such as a cooldown ending.
    this.processingInterval = setInterval(() => {
      this.processQueue();
    }, 50);

    log.debug('Started processing loop');
  }

  /**
   * Stop the fallback interval. Called when the scheduler goes fully idle so an
   * MV3 service worker is not kept alive by an empty 50ms loop;
   * {@link scheduleRequest} restarts it.
   */
  private stopProcessing(): void {
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = null;
      log.debug('Stopped processing loop');
    }
  }

  /** Stop the processing loop. */
  stop(): void {
    this.stopProcessing();
  }

  /**
   * Drain the queue, filling every free `maxConcurrent` slot in one pass.
   * Invoked on schedule and on settle, with the 50ms interval as a fallback;
   * the re-entrancy guard makes a concurrent invocation loop the running drain
   * once more instead of double-dispatching.
   */
  private processQueue(): void {
    if (this.isProcessing) {
      this.reprocessRequested = true;
      return;
    }
    this.isProcessing = true;
    try {
      do {
        this.reprocessRequested = false;
        this.drainQueue();
      } while (this.reprocessRequested);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Is a gate armed right now? Expired entries are dropped as they are found,
   * so this doubles as the cooldown reaper.
   *
   * @param key - A bucket key, or {@link GLOBAL_GATE}.
   */
  private isGated(key: string): boolean {
    const endsAt = this.cooldowns.get(key);
    if (endsAt === undefined) return false;
    if (Date.now() >= endsAt) {
      this.cooldowns.delete(key);
      log.debug('Cooldown ended, resuming processing', { gate: key });
      return false;
    }
    return true;
  }

  /** Whether any gate at all is armed (drops expired entries on the way). */
  private anyGateArmed(): boolean {
    let armed = false;
    for (const key of [...this.cooldowns.keys()]) {
      if (this.isGated(key)) armed = true;
    }
    return armed;
  }

  /**
   * Which gate governs this request, and whether Okta has actually reported on
   * the bucket it belongs to.
   *
   * An observed bucket answers for itself. An unobserved one falls back to the
   * most-restrictive observation anywhere, since it has no budget of its own to
   * plead.
   */
  private gateKeyFor(request: QueuedRequest): { key: string; observed: boolean } {
    const bucket = bucketOf(request.endpoint);
    const observed = this.rateLimitDetector.getForBucket(bucket) !== null;
    return { key: observed ? bucket : GLOBAL_GATE, observed };
  }

  /**
   * How many in-flight requests belong to a bucket right now.
   *
   * @param bucket - A bucket key from `bucketOf`.
   * @param excludeId - A request to leave out of the count. Used by
   * {@link shouldEnterCooldown}, where the settling request is still listed as
   * active but its spend is already in the header being judged.
   */
  private activeInBucket(bucket: string, excludeId?: string): number {
    let count = 0;
    for (const active of this.activeRequests.values()) {
      if (active.id === excludeId) continue;
      if (bucketOf(active.endpoint) === bucket) count++;
    }
    return count;
  }

  /**
   * May this request dispatch right now?
   *
   * An `interactive` request may jump the soft gate, but only while the budget
   * governing it has hard headroom left, so it can never force a 429 (see
   * {@link RequestPriority}). It does not jump the per-bucket concurrency cap.
   *
   * @param request - A queued candidate.
   * @returns `'go'` to dispatch, `'gated'` to skip it and try the next queued
   * request, or `'cooldown'` when the soft threshold has just been crossed and
   * the caller must arm this request's gate.
   */
  private gateFor(request: QueuedRequest): 'go' | 'gated' | 'cooldown' {
    const { key, observed } = this.gateKeyFor(request);
    const bucket = observed ? key : undefined;
    const ownBucket = bucketOf(request.endpoint);
    const inFlightHere = this.activeInBucket(ownBucket);

    // The seat cap is keyed on the endpoint's real bucket whether or not Okta
    // has reported on it — unlike {@link gateKeyFor}, which pools unobserved
    // families under the global gate. How many seats one family may hold does
    // not depend on observation, and pooling would bite hardest at cold start.
    //
    // Checked ahead of the interactive bypass: this is a seat limit, not a soft
    // rate-limit gate, and it admits no exemption.
    if (inFlightHere >= this.config.maxConcurrentPerBucket) return 'gated';

    // A plan that declared a pace cap on this bucket holds its own requests to
    // it. Also ahead of the interactive bypass: the cap is the declaring
    // operation's promise to everyone else sharing the bucket. It never arms a
    // cooldown — this plan is waiting on itself, not on Okta — and the queue
    // scan moves on to other plans' requests.
    if (request.planId && this.plans.pacedUntil(request.planId, request.endpoint) !== null) {
      return 'gated';
    }

    if (request.priority === 'interactive' && !this.rateLimitDetector.isLimitExceeded(bucket)) {
      return 'go';
    }

    if (this.isGated(key)) return 'gated';

    // In-flight requests have spent budget no header has counted yet, so they
    // are subtracted from `remaining` before the comparison. An observed bucket
    // is charged only its own in-flight count; the global backstop is charged
    // the full total, since any unobserved family might be the one paying.
    const inFlightCharge = observed ? inFlightHere : this.activeRequests.size;

    if (
      this.rateLimitDetector.isApproachingLimit(
        this.config.minRemainingThreshold,
        inFlightCharge,
        bucket,
      )
    ) {
      return 'cooldown';
    }

    return 'go';
  }

  /**
   * One drain pass: dispatch queued requests until the concurrency cap, an
   * empty queue, or every remaining request being gated stops it. Every gate is
   * re-evaluated per dispatch, so a multi-dispatch drain can never overshoot
   * what a single-dispatch tick would allow.
   *
   * A gated request at the head does not end the pass: the queue is scanned in
   * priority order and the first dispatchable request wins. A request is only
   * skipped when its own bucket says no — either an armed gate or the bucket
   * sitting at `maxConcurrentPerBucket`.
   */
  private drainQueue(): void {
    if (this.isPaused) {
      this.updateStatus('paused');
      return;
    }

    while (this.activeRequests.size < this.config.maxConcurrent && this.queue.length > 0) {
      let index = -1;
      for (let i = 0; i < this.queue.length; i++) {
        const verdict = this.gateFor(this.queue[i]);
        if (verdict === 'go') {
          index = i;
          break;
        }
        // Crossing the soft threshold arms this request's gate; it stays
        // queued and the scan continues into other buckets.
        if (verdict === 'cooldown') this.enterCooldown(this.gateKeyFor(this.queue[i]).key);
      }

      // Nothing in the queue may run yet. `cooldown` is reported only when a
      // gate is genuinely armed; a purely seat-limited pass is ordinary
      // progress and falls through to the status block below as `processing`.
      if (index === -1) {
        if (this.anyGateArmed()) {
          this.updateStatus('cooldown');
          return;
        }
        break;
      }

      const [request] = this.queue.splice(index, 1);
      if (request.planId) this.plans.recordDispatch(request.planId, request.endpoint);

      // Registers itself in activeRequests synchronously, so the loop condition
      // above stays accurate for the next iteration.
      this.updateStatus('processing');
      this.executeRequest(request);
    }

    // Post-drain status: busy while anything is queued or in flight, cooldown
    // while a gate is armed with an empty queue, idle otherwise.
    if (this.queue.length > 0 || this.activeRequests.size > 0) {
      this.updateStatus('processing');
    } else if (this.anyGateArmed()) {
      // Keep the interval ticking through an armed cooldown so its expiry — a
      // time-based wake-up with nothing to settle — is still noticed.
      this.updateStatus('cooldown');
    } else {
      this.updateStatus('idle');
      // Fully idle: stop the fallback interval so the service worker can
      // suspend (scheduleRequest restarts it), and flush open request-log
      // batches at the same moment so none is lost to suspension.
      this.stopProcessing();
      void flushAllPending();
    }
  }

  /** Execute a single request, handling rate-limit headers, retries and settle. */
  private async executeRequest(request: QueuedRequest): Promise<void> {
    this.activeRequests.set(request.id, request);
    // From here the request may reach Okta, so it is never "not sent" again,
    // even once a retry puts it back in the queue.
    request.dispatched = true;
    const startTime = Date.now();

    try {
      log.debug('Executing request:', {
        id: request.id,
        endpoint: request.endpoint.split('?')[0],
        method: request.method,
        attempt: request.retryCount + 1,
      });

      const result = await this.makeApiCall(request);

      if (result.headers) {
        const rateLimitInfo = this.rateLimitDetector.parseHeaders(result.headers, request.endpoint);

        // The gate armed is the bucket this response reported on, never the
        // whole queue.
        if (rateLimitInfo && this.shouldEnterCooldown(rateLimitInfo, request.id)) {
          this.enterCooldown(rateLimitInfo.bucket);
        }
      }

      // Session health is read before anything is decided about the request: a
      // 401 suspends the tab, any success lifts a suspension.
      this.observeSessionHealth(request, result);

      // `makeApiCall` resolves a failure rather than throwing, so a retryable
      // status has to be routed into backoff explicitly.
      if (
        !result.success &&
        RETRYABLE_STATUSES.has(result.status) &&
        request.retryCount < request.maxRetries
      ) {
        log.warn('Retryable failure; backing off:', {
          id: request.id,
          status: result.status,
          attempt: request.retryCount + 1,
        });
        await this.retryRequest(request, new Error(`HTTP ${result.status}`));
        return;
      }

      const executionTime = Date.now() - startTime;
      this.updateAverageExecutionTime(executionTime);

      if (result.success) {
        this.metrics.successfulRequests++;
      } else {
        this.metrics.failedRequests++;
        // The status, never `result.error`: that is Okta's `errorSummary`,
        // which names the failing resource, and `lastError` is broadcast in
        // `SchedulerState`. Outcomes and identifiers only.
        this.lastError = `HTTP ${result.status}`;
      }
      this.activeRequests.delete(request.id);
      request.resolve(result);
      this.recordSettledRequest(request, result.success);

      log.debug('Request completed:', {
        id: request.id,
        success: result.success,
        executionTime: `${executionTime}ms`,
      });
    } catch (error) {
      // Throws: the content-script round trip, whose message can be Okta's
      // errorSummary. Identifiers and the attempt only.
      log.error('Request failed:', {
        id: request.id,
        attempt: request.retryCount + 1,
      });

      if (request.retryCount < request.maxRetries) {
        await this.retryRequest(request, error);
      } else {
        this.metrics.failedRequests++;
        // No HTTP status exists here (the request threw before a result), so a
        // fixed string, never the message: `lastError` is broadcast in
        // `SchedulerState` (same rule as the `HTTP ${status}` branch above).
        this.lastError = 'Request failed';
        this.activeRequests.delete(request.id);
        request.reject(error instanceof Error ? error : new Error('Request failed'));
        this.recordSettledRequest(request, false);
      }
    } finally {
      this.notifyStateChange();
      // A settled request frees a slot (or re-queued itself) — drain now rather
      // than waiting for the fallback tick.
      this.processQueue();
    }
  }

  /**
   * Read one settled result for what it says about the tab's Okta session, and
   * suspend or resume accordingly.
   *
   * Only two results are evidence: a 401 (the one status `isSessionExpired`
   * recognises) means the session is gone, and any success means it is back. A
   * 403 or 404 says nothing about credentials and lifts nothing.
   */
  private observeSessionHealth(request: QueuedRequest, result: RequestResult): void {
    if (isSessionExpired(result)) {
      this.suspendSession(request.tabId, result as RequestFailure);
    } else if (result.success) {
      this.resumeSession(request.tabId);
    }
  }

  /**
   * Stop spending the queue on a session that cannot serve it.
   *
   * Everything already queued for the tab settles immediately with the same
   * failure, without being sent. In-flight requests are left to land, since one
   * may already have reached Okta. Nothing is remembered for replay: re-issuing
   * writes after a re-authentication would re-run an abandoned operation.
   *
   * @param tabId - The tab whose session ended.
   * @param failure - The 401 that proved it.
   */
  private suspendSession(tabId: number, failure: RequestFailure): void {
    if (this.expiredSessions.has(tabId)) return;
    this.expiredSessions.set(tabId, failure);

    const stranded = this.queue.filter((queued) => queued.tabId === tabId);
    if (stranded.length > 0) {
      this.queue = this.queue.filter((queued) => queued.tabId !== tabId);
    }

    // Identifiers and outcomes only — no token, no body, no PII.
    log.warn('Okta session expired; holding requests for this tab', {
      tabId,
      dropped: stranded.length,
    });

    for (const queued of stranded) {
      // The coalescing-aware wrapper for a GET: joined waiters settle too, and
      // the coalescing slot is cleared.
      queued.resolve(this.sessionExpiredFailure(failure, queued.dispatched === true));
    }

    this.notifyStateChange();
  }

  /**
   * Lift a suspension because a request for that tab succeeded.
   *
   * The whole recovery path, and it clears on evidence, never on a timer —
   * nothing polls a dead session. The evidence arrives via the one probe per
   * round that {@link canProbe} still lets through.
   */
  private resumeSession(tabId: number): void {
    if (!this.expiredSessions.delete(tabId)) return;
    log.info('Okta session is answering again; resuming', { tabId });
    this.notifyStateChange();
    this.startProcessing();
    this.processQueue();
  }

  /**
   * Forget a tab that has closed: its expired session can never be answered again,
   * so the entry would otherwise be published forever.
   *
   * @param tabId - The tab Chrome reported removed.
   */
  forgetTab(tabId: number): void {
    if (!this.expiredSessions.delete(tabId)) return;
    log.debug('Forgot expired session for a closed tab', { tabId });
    this.notifyStateChange();
  }

  /**
   * A fresh failure meaning "this never went out, because the session is gone".
   *
   * Not the observed 401 itself: that object carries one particular response's
   * `data` and `headers`, and handing an unvalidated Okta payload to a caller
   * that made a different request would describe someone else's request. Only
   * the status carries over, so `isSessionExpired` stays the single definition.
   *
   * @param observed - The 401 that proved the session had ended.
   * @param attempted - The request was dispatched at least once before this
   * settle (a retry re-queued it). It may have reached Okta, so it settles as an
   * ordinary session-expired failure without `notSent`.
   */
  private sessionExpiredFailure(observed: RequestFailure, attempted = false): RequestFailure {
    // `notSent` means never dispatched (`wasNotSent`): a run counts
    // exactly what Okta did not see, so an attempted request never carries it.
    return {
      success: false,
      status: observed.status,
      error: 'Okta session expired',
      ...(attempted ? {} : { notSent: true }),
    };
  }

  /**
   * May a request for a suspended tab go out as the probe that would end the
   * suspension?
   *
   * At most one at a time: with nothing queued and nothing in flight for the
   * tab, the next request becomes the probe; while it is outstanding, every
   * other request for that tab settles against the known 401. That bounds a
   * suspended session to one request per round while leaving a way back.
   */
  private canProbe(tabId: number): boolean {
    for (const active of this.activeRequests.values()) {
      if (active.tabId === tabId) return false;
    }
    return !this.queue.some((queued) => queued.tabId === tabId);
  }

  /**
   * Fold a finally-settled request (success, or final failure after retries)
   * into the verbose request audit log. Not called for a coalesced GET's
   * joined waiters (only the leader that actually hit the network), and not
   * called for a mid-flight retry — only the terminal outcome.
   */
  private recordSettledRequest(request: QueuedRequest, success: boolean): void {
    // Charged here because this is the one place a request is known to be
    // finally settled, and a coalesced GET's joined waiters never reach it — so
    // `spent` counts requests Okta actually saw, not callers that asked.
    if (request.planId) {
      this.plans.attribute(request.planId, request.endpoint);
    }

    this.rememberBucket(bucketOf(request.endpoint));

    recordRequest({
      reason: request.reason,
      method: request.method,
      endpoint: request.endpoint,
      logQuery: request.logQuery,
      timestamp: request.timestamp,
      durationMs: Date.now() - request.timestamp,
      success,
    });
  }

  /** Dispatch the request to the tab's content script, with a timeout. */
  private async makeApiCall(request: QueuedRequest): Promise<RequestResult> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Request timeout'));
      }, this.config.requestTimeout);

      chrome.tabs
        .sendMessage(request.tabId, {
          action: 'makeApiRequest',
          endpoint: request.endpoint,
          method: request.method,
          body: request.body,
        })
        .then((response) => {
          clearTimeout(timeout);
          // The message payload is untyped `any`, and some content-script
          // producers reply with no status at all — normalizing here is what
          // makes `RequestFailure.status` true at runtime.
          resolve(normalizeRequestResult(response));
        })
        .catch((error) => {
          clearTimeout(timeout);
          reject(error);
        });
    });
  }

  /** Re-queue a failed request at `high` priority after exponential backoff. */
  private async retryRequest(request: QueuedRequest, _error: unknown): Promise<void> {
    request.retryCount++;
    this.metrics.retriedRequests++;

    const backoffDelay = this.config.retryDelay * Math.pow(2, request.retryCount - 1);

    log.debug('Retrying request:', {
      id: request.id,
      attempt: request.retryCount + 1,
      maxRetries: request.maxRetries,
      delayMs: backoffDelay,
    });

    const generation = this.cancelGeneration;
    await new Promise((resolve) => setTimeout(resolve, backoffDelay));
    this.activeRequests.delete(request.id);

    // If the queue was cleared (a user Cancel) while we slept, reject instead of
    // reviving, so the awaiting operation loop unwinds.
    if (this.cancelGeneration !== generation) {
      request.reject(new OperationCancelledError());
      this.notifyStateChange();
      return;
    }

    request.priority = 'high';
    this.addToQueue(request);
  }

  /**
   * Should this response's bucket cool down?
   *
   * @param info - The observation just parsed off a response.
   * @param settlingId - The request that produced `info`.
   * @remarks The verdict arms **`info.bucket`'s** gate, so the charge against
   * its budget is its own in-flight count and nothing else — the same rule
   * {@link gateFor} applies on the dispatch path. Charging the whole
   * `activeRequests` map would cool a quiet family for a busy one's fan-out.
   * `settlingId` is excluded because it is still listed as active here
   * (`activeRequests` is cleared further down `executeRequest`) while Okta had
   * already counted it when it wrote these headers.
   *
   * The fallback charge is deliberately the opposite. A quota that is not a
   * positive number has no usable ratio, so `percentRemaining`
   * (`shared/scheduler/rateLimitDetector`) returns `null` and the question falls
   * through to the most-restrictive observation *anywhere* — never calm.
   * That is a different bucket, which has counted none of this
   * scheduler's in-flight work, so it takes the pessimistic whole-map charge,
   * exactly as `gateFor`'s global backstop does.
   */
  private shouldEnterCooldown(info: RateLimitInfo, settlingId: string): boolean {
    const percent = percentRemaining(info, this.activeInBucket(info.bucket, settlingId));
    if (percent === null) {
      return this.rateLimitDetector.isApproachingLimit(
        this.config.minRemainingThreshold,
        this.activeRequests.size,
      );
    }
    return percent <= this.config.minRemainingThreshold;
  }

  /**
   * Arm one gate.
   *
   * @param gate - The rate-limit bucket to hold back, or {@link GLOBAL_GATE} to
   * hold everything back. A bucket with a live observation is timed by **its**
   * reset; anything else falls back to the most restrictive observation
   * anywhere, and to the configured duration when there is none.
   * @remarks The wait is `min(configured, msUntilReset)`, so a bad clock or a
   * far-future reset cannot stall the queue indefinitely. Re-arming an armed
   * gate extends it only if the new end is later.
   */
  private enterCooldown(gate: string = GLOBAL_GATE): void {
    const info =
      (gate === GLOBAL_GATE ? null : this.rateLimitDetector.getForBucket(gate)) ??
      this.rateLimitDetector.getMostRestrictive();

    const resetWaitTime = info ? this.rateLimitDetector.getMillisecondsUntilReset(info) : 0;
    const cooldownDuration =
      resetWaitTime > 0
        ? Math.min(this.config.cooldownDuration, resetWaitTime)
        : this.config.cooldownDuration;

    const endsAt = Date.now() + cooldownDuration;
    const existing = this.cooldowns.get(gate);
    if (existing !== undefined && existing >= endsAt) return;
    this.cooldowns.set(gate, endsAt);
    this.metrics.cooldownEvents++;

    log.warn('Entering cooldown mode:', {
      gate,
      remaining: info?.remaining,
      limit: info?.limit,
      cooldownDuration: `${Math.ceil(cooldownDuration / 1000)}s`,
      endsAt: new Date(endsAt).toISOString(),
    });

    this.updateStatus('cooldown');
    this.notifyStateChange();
  }

  /**
   * Set the percentage-remaining at or below which a bucket cools down.
   *
   * Lets the background supply the org's own answer: `GET
   * /api/v1/rate-limit-settings/warning-threshold` less a margin, see
   * `shared/scheduler/rateLimitSettings`. Called at most once per org per
   * browser session; when the org does not answer,
   * `DEFAULT_CONFIG.minRemainingThreshold` stands. Takes effect on the next
   * gate evaluation; already-armed gates are left alone.
   *
   * @param percent - Percentage remaining, `0`–`100`. Out-of-range values are
   * ignored rather than clamped.
   */
  setMinRemainingThreshold(percent: number): void {
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      log.warn('Ignoring out-of-range cooldown threshold', { percent });
      return;
    }
    if (this.config.minRemainingThreshold === percent) return;
    log.info('Cooldown threshold updated', {
      from: this.config.minRemainingThreshold,
      to: percent,
    });
    this.config.minRemainingThreshold = percent;
  }

  /** Pause dispatch; queued requests stay queued. */
  pause(): void {
    this.isPaused = true;
    this.updateStatus('paused');
    log.debug('Paused');
  }

  /** Resume dispatch and drain immediately. */
  resume(): void {
    this.isPaused = false;
    log.debug('Resumed');
    // Restart the fallback interval too, in case the scheduler went fully idle
    // while paused.
    this.startProcessing();
    this.processQueue();
  }

  /** Set the status and, on a real transition, push it to subscribers. */
  private updateStatus(status: SchedulerStatus): void {
    if (this.status !== status) {
      this.status = status;
      log.debug('Status changed:', status);
      // Every real transition is pushed so the panel needs no polling; the
      // `!==` guard keeps the 50ms loop from churning notifications.
      this.notifyStateChange();
    }
  }

  /**
   * When the last armed gate lifts, or `null` when none is.
   *
   * The latest end across every gate, not the earliest: `cooldownEndsAt` drives
   * the activity bar's countdown, which tells the reader when the scheduler is
   * unencumbered.
   */
  private latestCooldownEnd(): number | null {
    let latest: number | null = null;
    for (const key of [...this.cooldowns.keys()]) {
      if (!this.isGated(key)) continue;
      const endsAt = this.cooldowns.get(key) as number;
      if (latest === null || endsAt > latest) latest = endsAt;
    }
    return latest;
  }

  /**
   * The current status alone: the cheap read a throttled relay compares on
   * every change, where building {@link getState} would cost a bucket and plan
   * summary each time.
   */
  getStatus(): SchedulerStatus {
    return this.status;
  }

  /** Snapshot of everything the panel renders about the scheduler. */
  getState(): SchedulerState {
    return {
      status: this.status,
      queueLength: this.queue.length,
      activeRequests: this.activeRequests.size,
      totalProcessed: this.metrics.successfulRequests + this.metrics.failedRequests,
      rateLimitInfo: this.rateLimitDetector.getMostRestrictive(),
      cooldownEndsAt: this.latestCooldownEnd(),
      errorCount: this.metrics.failedRequests,
      lastError: this.lastError,
      buckets: this.buildBucketStates(),
      plans: this.plans.summarize(),
      minRemainingThresholdPercent: this.config.minRemainingThreshold,
      expiredSessionTabIds: [...this.expiredSessions.keys()],
    };
  }

  /**
   * Whether a bucket has nothing happening in it: no queued request, nothing in
   * flight, no plan expecting to spend there, and no armed gate.
   *
   * The eviction guard for {@link rememberedBuckets}: a bucket with live work
   * or an armed gate is kept whatever its age or the map's size.
   *
   * @param bucket - A bucket key from `bucketOf`.
   */
  private isBucketQuiet(bucket: string): boolean {
    if (this.queue.some((request) => bucketOf(request.endpoint) === bucket)) return false;
    if (this.activeInBucket(bucket) > 0) return false;
    if (this.plans.plannedForBucket(bucket) > 0) return false;
    if (this.isGated(bucket)) return false;
    return true;
  }

  /**
   * Note that a request just settled in this bucket, and bring the memory back
   * inside both of its bounds.
   *
   * @param bucket - A bucket key from `bucketOf`.
   */
  private rememberBucket(bucket: string): void {
    // Delete-then-set so the Map's insertion order stays the recency order the
    // count-based eviction reads.
    this.rememberedBuckets.delete(bucket);
    this.rememberedBuckets.set(bucket, { lastActiveAt: Date.now() });
    this.pruneRememberedBuckets();
  }

  /**
   * Drop remembered buckets that are past {@link BUCKET_MEMORY_MS}, then — if
   * more than {@link MAX_REMEMBERED_BUCKETS} remain — the least recently active
   * ones until the count fits.
   *
   * Neither bound can evict a bucket that is not {@link isBucketQuiet}. Run on
   * every write *and* every read, since age must expire a row even when nothing
   * is settling.
   */
  private pruneRememberedBuckets(): void {
    const now = Date.now();

    for (const [bucket, { lastActiveAt }] of [...this.rememberedBuckets]) {
      if (now - lastActiveAt >= BUCKET_MEMORY_MS && this.isBucketQuiet(bucket)) {
        this.rememberedBuckets.delete(bucket);
      }
    }

    if (this.rememberedBuckets.size <= MAX_REMEMBERED_BUCKETS) return;

    // Insertion order is recency order (see `rememberBucket`). Non-quiet
    // buckets are skipped, so a map full of busy buckets grows past the cap
    // rather than dropping a live row.
    for (const [bucket] of [...this.rememberedBuckets]) {
      if (this.rememberedBuckets.size <= MAX_REMEMBERED_BUCKETS) break;
      if (this.isBucketQuiet(bucket)) this.rememberedBuckets.delete(bucket);
    }
  }

  /**
   * Every bucket currently worth showing, most-pressured first.
   *
   * The union of five sources, each of which can know about a bucket the others
   * do not: Okta's observations, queued requests, in-flight requests, the legs
   * active plans have declared, and buckets remembered from a recent settle.
   *
   * The remembered source contributes **only a bucket key** — every number is
   * read from the live sources, so a remembered-but-idle bucket reports true
   * zeros and a `null` budget. A memory must never pass for a reading.
   *
   * Sorted by pressure: least headroom first, unranked buckets last.
   */
  private buildBucketStates(): BucketState[] {
    this.pruneRememberedBuckets();

    const buckets = new Set<string>();
    for (const { bucket } of this.rateLimitDetector.getState().bucketLimits) buckets.add(bucket);
    for (const request of this.queue) buckets.add(bucketOf(request.endpoint));
    for (const request of this.activeRequests.values()) buckets.add(bucketOf(request.endpoint));
    for (const bucket of this.plans.plannedBuckets()) buckets.add(bucket);
    for (const bucket of this.rememberedBuckets.keys()) buckets.add(bucket);

    const globalGateEndsAt = this.isGated(GLOBAL_GATE)
      ? (this.cooldowns.get(GLOBAL_GATE) as number)
      : null;

    const states: BucketState[] = [...buckets].map((bucket) => {
      const info = this.rateLimitDetector.getForBucket(bucket);

      // Same question `gateKeyFor` asks at dispatch: an observed bucket answers
      // for itself, an unobserved one falls back to the global backstop.
      const gatedUntil = info
        ? this.isGated(bucket)
          ? (this.cooldowns.get(bucket) as number)
          : null
        : globalGateEndsAt;

      return {
        bucket,
        limit: info?.limit ?? null,
        remaining: info?.remaining ?? null,
        // Okta reports the reset as Unix seconds; the UI takes milliseconds.
        resetAt: info ? info.reset * 1000 : null,
        queued: this.queue.filter((request) => bucketOf(request.endpoint) === bucket).length,
        active: [...this.activeRequests.values()].filter(
          (request) => bucketOf(request.endpoint) === bucket,
        ).length,
        planned: this.plans.plannedForBucket(bucket),
        gatedUntil,
        lastActiveAt: this.rememberedBuckets.get(bucket)?.lastActiveAt ?? null,
      };
    });

    return states.sort(byPressure);
  }

  /**
   * Declare an operation's request budget. The estimates are advisory: nothing
   * is reserved and no request is gated on them. A leg's `maxPerMinute`, when
   * declared, does hold this plan's own requests to that pace.
   *
   * @param declaration - The plan and its legs.
   * @returns Whether the plan is now tracked.
   */
  declarePlan(declaration: PlanDeclaration): boolean {
    const declared = this.plans.declare(declaration) !== null;
    if (declared) this.notifyStateChange();
    return declared;
  }

  /**
   * Update one leg's estimate mid-flight. A paginating walk raises its floor as
   * `Link` headers promise more pages, and settles to an exact count when the walk ends.
   *
   * @param planId - The plan the leg belongs to. An unknown plan is ignored.
   * @param endpoint - The leg to update.
   * @param estimate - The new estimate for that leg.
   */
  refinePlan(planId: string, endpoint: string, estimate: PlanEstimate): void {
    if (!this.plans.has(planId)) return;
    this.plans.refine(planId, endpoint, estimate);
    this.notifyStateChange();
  }

  /** Close a plan normally. */
  completePlan(planId: string): void {
    if (!this.plans.has(planId)) return;
    this.plans.complete(planId);
    this.notifyStateChange();
  }

  /**
   * Cancel one operation: close its plan and drop **only** the queued requests
   * that declared themselves part of it. Narrower than {@link clearQueue},
   * which drains everything. In-flight requests are left to settle, since they have
   * already spent their budget.
   *
   * @returns How many queued requests were dropped.
   */
  cancelPlan(planId: string): number {
    const dropped = this.queue.filter((request) => request.planId === planId);
    if (dropped.length > 0) {
      this.queue = this.queue.filter((request) => request.planId !== planId);
    }

    this.plans.cancel(planId);
    this.tombstone(planId);

    for (const request of dropped) {
      // The coalescing-aware wrapper for GETs: rejects joined waiters too.
      request.reject(new OperationCancelledError());
    }

    log.debug('Cancelled plan', { dropped: dropped.length });
    this.notifyStateChange();
    return dropped.length;
  }

  /**
   * Remember a cancelled plan id so requests still coming down its loop are
   * refused rather than queued. Bounded FIFO; ids are random per operation, so
   * an aged-out slot cannot refuse someone else's work.
   */
  private tombstone(planId: string): void {
    if (this.cancelledPlans.includes(planId)) return;
    this.cancelledPlans.push(planId);
    if (this.cancelledPlans.length > MAX_CANCELLED_PLANS) {
      this.cancelledPlans.shift();
    }
  }

  /** A copy of the current metrics. */
  getMetrics(): SchedulerMetrics {
    return { ...this.metrics };
  }

  /**
   * Subscribe to scheduler state changes.
   *
   * @returns An unsubscribe function that removes the listener.
   */
  onStateChange(listener: (state: SchedulerState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  /**
   * Subscribe to "the state changed" without being handed it. For a listener
   * that throttles: it reads {@link getState} only when it actually forwards,
   * so a change it coalesces away costs no snapshot.
   *
   * @returns An unsubscribe function that removes the listener.
   */
  onStateDirty(listener: () => void): () => void {
    this.dirtyListeners.add(listener);
    return () => this.dirtyListeners.delete(listener);
  }

  /**
   * Tell every listener the state changed; a throwing listener is logged. The
   * state is built only when an {@link onStateChange} listener needs it.
   */
  private notifyStateChange(): void {
    this.dirtyListeners.forEach((listener) => {
      try {
        listener();
      } catch {
        // Throws: a state listener's own throw (app code). Fixed string only.
        log.error('Error in state listener');
      }
    });
    if (this.stateListeners.size === 0) return;
    const state = this.getState();
    this.stateListeners.forEach((listener) => {
      try {
        listener(state);
      } catch {
        // Throws: a state listener's own throw (app code). Fixed string only.
        log.error('Error in state listener');
      }
    });
  }

  /** Generate a unique request id. */
  private generateRequestId(): string {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /** Fold one execution time into the running average. */
  private updateAverageExecutionTime(executionTime: number): void {
    const total = this.metrics.successfulRequests + this.metrics.failedRequests;
    const currentAvg = this.metrics.averageExecutionTime;
    this.metrics.averageExecutionTime = (currentAvg * (total - 1) + executionTime) / total;
  }

  /** Queued plus in-flight requests. */
  getQueueDepth(): number {
    return this.queue.length + this.activeRequests.size;
  }

  /**
   * Drop every queued request and reject its callers.
   *
   * @returns The number of requests dropped.
   * @remarks The queue half of a user "Cancel". Each dropped request is
   * rejected with {@link OperationCancelledError}, not silently discarded, so
   * the operation loop awaiting it unwinds; a coalesced GET's leader fans the
   * error out to its waiters. In-flight requests are left to settle, and a
   * request sleeping in retry backoff rejects on wake via the
   * {@link cancelGeneration} bump. Cancelled requests are not retried and are
   * not counted as failures.
   */
  clearQueue(): number {
    // Signal any request sleeping in retry backoff to reject on wake.
    this.cancelGeneration++;

    const dropped = this.queue;
    this.queue = [];

    for (const request of dropped) {
      // The coalescing-aware wrapper for GETs: rejects joined waiters too.
      request.reject(new OperationCancelledError());
    }

    // No declared plan survives a whole-queue drain, and each is tombstoned
    // because the loops behind them are still running.
    for (const plan of this.plans.summarize()) this.tombstone(plan.id);
    this.plans.reset();

    log.debug(`Cleared ${dropped.length} requests from queue`);
    this.notifyStateChange();
    return dropped.length;
  }

  /** Zero every metric. */
  resetMetrics(): void {
    this.metrics = {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      retriedRequests: 0,
      cacheHits: 0,
      coalescedRequests: 0,
      averageWaitTime: 0,
      averageExecutionTime: 0,
      cooldownEvents: 0,
      throttleEvents: 0,
    };
    log.debug('Metrics reset');
  }
}

/**
 * Sort comparator: least headroom first, unobserved buckets last.
 *
 * Ranks by *fraction* so buckets with different quota sizes are comparable —
 * 50 left of 100 is under more pressure than 200 left of 1000. A bucket with no
 * fraction sorts to the bottom by name rather than being guessed at.
 */
function byPressure(a: BucketState, b: BucketState): number {
  const fractionOf = (state: BucketState): number | null =>
    state.limit && state.limit > 0 && state.remaining !== null
      ? state.remaining / state.limit
      : null;

  const left = fractionOf(a);
  const right = fractionOf(b);

  if (left === null && right === null) return a.bucket.localeCompare(b.bucket);
  if (left === null) return 1;
  if (right === null) return -1;
  if (left !== right) return left - right;
  return a.bucket.localeCompare(b.bucket);
}
