/**
 * @module shared/scheduler/types
 * @description Type definitions for the centralized API scheduling system: queued requests,
 * rate-limit info, scheduler config, state and metrics, and request results. Shared across
 * `ApiScheduler` and `RateLimitDetector`.
 *
 * @see docs/scheduler.md
 */

import type { PlanSummary } from './plan';

/**
 * Queue priority for a scheduled request. Ordered
 * `interactive` &gt; `high` &gt; `normal` &gt; `low`.
 *
 * `interactive` is reserved for latency-sensitive, user-initiated work such as
 * a type-ahead search. It is the only tier that bypasses the **soft** gates (a
 * soft cooldown and the approaching-limit threshold), so a typed search never
 * stalls. It still respects `maxConcurrent`, `maxConcurrentPerBucket` and hard
 * exhaustion (`remaining <= 0`), so it can never force a 429.
 */
export type RequestPriority = 'interactive' | 'high' | 'normal' | 'low';
/** Coarse lifecycle status of the scheduler, surfaced to the UI. */
export type SchedulerStatus = 'idle' | 'processing' | 'throttled' | 'cooldown' | 'paused';

/** One request as the scheduler holds it, from enqueue to settle. */
export interface QueuedRequest {
  id: string;
  endpoint: string;
  method: string;
  body?: unknown;
  priority: RequestPriority;
  tabId: number;
  timestamp: number;
  /**
   * Human-readable "why" for the verbose request audit log
   * (`shared/requestLog`). Absent falls back to a generic label there.
   */
  reason?: string;
  /**
   * The operation plan (`shared/scheduler/plan`) this request was declared part
   * of. Absent is ordinary: the ledger is advisory, so an undeclared request
   * still runs and still counts against its bucket, just with no operation row.
   */
  planId?: string;
  /**
   * `false` records this request in the persisted request log
   * (`shared/requestLog`) by its path alone, the query withheld, because the
   * query carries admin-typed values. Absent (or `true`) logs the endpoint whole.
   */
  logQuery?: boolean;
  resolve: (response: RequestResult) => void;
  reject: (error: Error) => void;
  retryCount: number;
  maxRetries: number;
  /**
   * Set the moment the request is first handed to the content script, and never
   * cleared. A request that has been dispatched may have reached Okta, whatever
   * happens to it afterwards (a retry re-queues it), so it can never be settled
   * as `notSent`. Absent means it has never left the scheduler.
   */
  dispatched?: boolean;
}

/** Rate-limit information parsed from one Okta response's headers. */
export interface RateLimitInfo {
  limit: number; // X-Rate-Limit-Limit
  remaining: number; // X-Rate-Limit-Remaining
  reset: number; // X-Rate-Limit-Reset (Unix timestamp in seconds)
  /** The exact endpoint whose response carried these headers. Reporting only. */
  endpoint: string;
  /**
   * The Okta rate-limit bucket {@link endpoint} belongs to (`bucketOf`). The
   * observation is keyed by this, since Okta meters per endpoint family.
   */
  bucket: string;
  timestamp: number;
}

/** Tuning knobs for {@link RequestPriority} dispatch, gating, and retries. */
export interface SchedulerConfig {
  maxConcurrent: number; // Max parallel requests
  /**
   * Max parallel requests **within a single Okta rate-limit bucket**
   * (`bucketOf`), on top of, never instead of,
   * {@link SchedulerConfig.maxConcurrent}.
   *
   * A bucket is the only thing Okta meters; without a per-bucket cap, one
   * family's fan-out occupies every seat the extension has. A bucket at its cap
   * yields its turn: `drainQueue` skips it and dispatches another family
   * instead of ending the pass.
   *
   * Unlike the rate-limit *gate*, this keys on the endpoint's real bucket even
   * when Okta has said nothing about it: how many seats a family may hold does
   * not depend on observation. `interactive` grants no exemption.
   *
   * Must satisfy `0 < maxConcurrentPerBucket < maxConcurrent` when supplied
   * explicitly, since a cap at or above the global ceiling governs nothing.
   */
  maxConcurrentPerBucket: number;
  minRemainingThreshold: number; // Trigger cooldown when remaining < this (percentage)
  cooldownDuration: number; // How long to pause when threshold hit (ms)
  retryDelay: number; // Base retry delay for failed requests (ms)
  maxRetries: number; // Max retry attempts per request
  requestTimeout: number; // Timeout for individual requests (ms)
}

/**
 * One Okta rate-limit bucket, as the Activity Bar sees it: how much budget is
 * left, and how much of what remains is already spoken for.
 *
 * A bucket appears here once anything has touched it: a header observation, a
 * queued or in-flight request, an active plan's declared leg, or a request that
 * settled here recently enough to still be remembered. The plan source is why a
 * bucket can be listed with {@link BucketState.planned} work and no traffic yet.
 *
 * The remembered source retains the row's existence, **never a number**: a
 * remembered-but-idle bucket reports zero counts and a `null` budget, so a
 * memory can never pass for a reading.
 */
export interface BucketState {
  /** Bucket key from `bucketOf`, e.g. `/api/v1/users`. */
  bucket: string;
  /**
   * Quota size from `X-Rate-Limit-Limit`, or `null` when Okta has not reported
   * on this bucket yet. `null` is not zero: an unobserved bucket has an unknown
   * budget, and the bar says so rather than drawing an empty gauge.
   */
  limit: number | null;
  /** Remaining budget, or `null` when unobserved. */
  remaining: number | null;
  /**
   * When this bucket's window resets, in **milliseconds** since the epoch, or
   * `null` when unobserved. Converted from Okta's seconds-based header.
   */
  resetAt: number | null;
  /** Queued requests whose endpoint buckets here. */
  queued: number;
  /** In-flight requests whose endpoint buckets here. */
  active: number;
  /** Requests active plans still expect to spend here (`shared/scheduler/plan`). */
  planned: number;
  /**
   * When this bucket's gate lifts, or `null` when it is not gated. Reflects the
   * gate that actually governs it: for an unobserved bucket, the global
   * backstop, the same rule `gateKeyFor` applies at dispatch.
   */
  gatedUntil: number | null;
  /**
   * When a request last **settled** in this bucket during this worker's
   * lifetime, in milliseconds since the epoch, or `null` when none has. That
   * is what distinguishes *at rest* from *never used*.
   *
   * Not a budget reading, and must never be presented as one: a remembered
   * bucket whose window has reset reports `limit`/`remaining`/`resetAt` as
   * `null`. `null` after a service-worker restart is correct, not lossy.
   */
  lastActiveAt: number | null;
}

/** The scheduler snapshot broadcast to the side panel. */
export interface SchedulerState {
  status: SchedulerStatus;
  queueLength: number;
  activeRequests: number;
  totalProcessed: number;
  /**
   * The most-restrictive observation seen anywhere. Kept as the one-number
   * summary the collapsed bar shows; {@link SchedulerState.buckets} is the
   * per-bucket truth behind it.
   */
  rateLimitInfo: RateLimitInfo | null;
  cooldownEndsAt: number | null; // Timestamp when cooldown ends
  errorCount: number;
  lastError: string | null;
  /**
   * Every bucket currently worth showing, most-pressured first. Okta enforces
   * quotas per endpoint family, so `/api/v1/apps` can be exhausted while
   * `/api/v1/groups` sits untouched.
   */
  buckets: BucketState[];
  /** Active operation plans (`shared/scheduler/plan`), oldest first. */
  plans: PlanSummary[];
  /**
   * The remaining-percentage at or below which the scheduler starts backing
   * off, learned from the org's own warning-threshold setting. Published so the
   * bar colours "low" at the line the scheduler actually acts on.
   */
  minRemainingThresholdPercent: number;
  /**
   * Tabs whose Okta session the scheduler has watched expire (a 401), and for
   * which it is holding requests rather than spending them. Riding
   * the `schedulerStateChanged` broadcast is what makes one 401 a single
   * masthead statement rather than an error on every mounted surface. Per tab,
   * because a tab holds one org's session.
   *
   * Absent reads the same as empty (nothing is known to have expired), and
   * never as "expired".
   */
  expiredSessionTabIds?: number[];
}

/**
 * A request that reached Okta and came back with a response the transport
 * considered successful (`response.ok`).
 *
 * @see {@link RequestResult}
 */
export interface RequestSuccess {
  /** Discriminant. */
  success: true;
  // Raw transport payload — the scheduler is response-shape-agnostic; the actual
  // Okta JSON is validated at the content-script zod boundary before use.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any;
  /** Response headers (the rate-limit and `link` headers are read off these). */
  headers?: Record<string, string>;
  /** HTTP status of the successful response, when the producer supplied one. */
  status?: number;
}

/**
 * A request that did not succeed, and that can say *how* it failed.
 *
 * `status` is **not optional here**: every failure carries either the real HTTP
 * status Okta returned or `NO_HTTP_STATUS`
 * (`shared/scheduler/requestResult`) when there was no HTTP response at all. A
 * caller narrowed to this arm always has a status to branch on.
 *
 * @see {@link RequestResult}
 */
export interface RequestFailure {
  /** Discriminant. */
  success: false;
  /**
   * HTTP status, or `NO_HTTP_STATUS` (`shared/scheduler/requestResult`) when there was no HTTP response.
   * Always present; that is the point of this arm.
   */
  status: number;
  /** Human-readable failure summary. Never a response body or PII. */
  error?: string;
  // Error payload as returned by Okta, when it parsed as JSON. Same untrusted
  // status as `RequestSuccess['data']` — validate before reading.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any;
  /** Response headers, when the failure came with a response. */
  headers?: Record<string, string>;
  /**
   * Okta's `errorCauses` text, validated and bounded at the content-script
   * boundary. Untrusted: re-validate before reading (`readOktaRejection`), render
   * as text, never log.
   */
  errorCauses?: unknown;
  /**
   * `true` when the scheduler settled this request **without sending it**,
   * because the tab's Okta session had ended (queued behind the 401, or arriving
   * while the session was suspended). Okta never saw it, so it is safe to count
   * as "not sent" and to offer again once the session is back. Absent on every
   * request that reached Okta, a 401 included: its outcome is Okta's to report.
   * Read it with `wasNotSent` (`shared/scheduler/requestResult`).
   */
  notSent?: true;
  /**
   * `true` when the scheduler refused or dropped this request because its
   * operation was stopped (the plan was cancelled from the activity bar, or the
   * queue was cleared), so a walk can tell a stop from a failure. Okta never saw
   * it. Read it with `wasCancelled` (`shared/scheduler/requestResult`).
   */
  cancelled?: true;
}

/**
 * Request execution result: a discriminated union on `success`.
 *
 * Narrowing on `success` is the supported way to read one. `!result.success`
 * gives you a {@link RequestFailure} with a guaranteed `status`; `result.success`
 * gives you a {@link RequestSuccess}. Use
 * `isSessionExpired` (`shared/scheduler/requestResult`) rather than comparing
 * `status` to 401 by hand.
 */
export type RequestResult = RequestSuccess | RequestFailure;

/** Counters the scheduler keeps for debugging and the Activity Bar. */
export interface SchedulerMetrics {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  retriedRequests: number;
  cacheHits: number;
  /** GET requests served by joining an identical in-flight request (de-duplicated). */
  coalescedRequests: number;
  averageWaitTime: number;
  averageExecutionTime: number;
  cooldownEvents: number;
  throttleEvents: number;
}
