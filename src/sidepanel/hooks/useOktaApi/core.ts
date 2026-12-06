/**
 * @module sidepanel/hooks/useOktaApi/core
 * @description Core primitives every operation module builds on: side-panel to content-script
 * messaging and scheduler-routed Okta API requests.
 *
 * @remarks
 * - `sendMessage` talks directly to the content script. `makeApiRequest` routes through the
 *   background `ApiScheduler`.
 * - All raw Okta API traffic MUST go through `makeApiRequest`.
 *
 * @see docs/scheduler.md
 */

import type { MessageRequest, MessageResponse, OperationCallbacks } from './types';
import type { RequestResult, RequestPriority } from '@/shared/scheduler/types';
import { runBatch, type BatchProgress, type BatchOutcome } from '@/shared/scheduler/runBatch';
import type { PlanEstimate, PlanLegInput } from '@/shared/scheduler/plan';
import { fanOutEstimate } from '@/shared/scheduler/planEstimate';
import type { OperationPlanUpdate } from '@/shared/types';
import { createLogger } from '@/shared/utils/logger';
import { NotConnectedError } from '@/shared/scheduler/requestResult';
import { currentUserSchema } from '@/shared/schemas/okta';
import { recordRequestId } from '../../activity/recordedRequestIds';
import {
  getCachedCurrentUser,
  cacheCurrentUser,
  type Actor,
  type ResolvedActor,
} from './currentUserCache';

export type { Actor } from './currentUserCache';

const log = createLogger('useOktaApi');

/**
 * Substrings Chrome uses when a `runtime.sendMessage` loses the port because the
 * MV3 service worker was suspending / still waking up. Matched case-insensitively.
 */
const TRANSIENT_PORT_ERROR_PATTERNS = [
  'message port closed before a response',
  'receiving end does not exist',
];

/** Retries allowed after a transient port failure (GET only). */
const TRANSIENT_PORT_MAX_RETRIES = 2;

/** Backoff before retry attempt N (0-indexed): ~250ms, then ~500ms. */
const TRANSIENT_PORT_RETRY_DELAYS_MS = [250, 500];

/**
 * Is `message` one of the transient MV3 service-worker wakeup failures a plain
 * re-send can recover from?
 *
 * Does not match `Extension context invalidated`: the extension was reloaded
 * underneath the panel, which no retry can fix, so it must reach the caller.
 */
export function isTransientPortError(message: string): boolean {
  const normalized = message.toLowerCase();
  return TRANSIENT_PORT_ERROR_PATTERNS.some((pattern) => normalized.includes(pattern));
}

/**
 * Global progress lifecycle hooks the operation runner drives. Supplied by
 * `useOktaApi` from `ProgressContext` (or no-ops outside a provider).
 */
export interface ProgressBridge {
  /** Begin a named operation over `total` items. */
  start: (name: string, total: number) => void;
  /** Report live batch counts. */
  reportBatch: (progress: BatchProgress, message?: string) => void;
  /** End the operation. */
  complete: () => void;
}

/**
 * Options for {@link CoreApi.makeApiRequest}.
 *
 * `reason` is required: it is the "why" the verbose request log
 * (`shared/requestLog`) shows. Inside a {@link CoreApi.runOperation} task,
 * reuse the `name` passed to `runOperation`.
 */
export interface MakeApiRequestOptions {
  method?: string;
  body?: unknown;
  priority?: RequestPriority;
  /** Human-readable "why", e.g. `'Load group members'`. Shown in the History tab's verbose mode. */
  reason: string;
  /** The {@link PlanHandle} this request belongs to, inside a {@link CoreApi.withPlan} block. */
  planId?: string;
  /**
   * `false` keeps the query string out of the persisted request log: the
   * request is recorded by its path alone. Set it when the query carries
   * admin-typed values (a user `search=`). Omit to log the endpoint whole.
   */
  logQuery?: boolean;
}

/** Options for {@link CoreApi.runOperation}. */
export interface RunOperationOptions<T> {
  /** Max concurrent tasks; defaults to the scheduler cap (5). */
  concurrency?: number;
  /** Return `true` from a settled error to stop launching further work (e.g. a 403 wall). */
  stopOnError?: (error: unknown, item: T, index: number) => boolean;
  /** Derive the status message shown in the activity bar from the live counts. */
  message?: (progress: BatchProgress) => string;
  /**
   * Declare this operation's request budget so the activity bar can show what
   * the fan-out costs before it is spent. Supply the endpoint each item hits
   * (the plan is keyed by its bucket) and, when an item costs more than one
   * request, how many. The per-item worker receives the resulting `planId` and
   * must pass it in its {@link MakeApiRequestOptions}, or its requests run
   * unattributed.
   */
  plan?: {
    endpoint: string;
    method?: string;
    requestsPerItem?: number;
    /**
     * Hold the fan-out to at most this many requests per rolling minute in the
     * endpoint's bucket (`PlanLegInput.maxPerMinute`), for an operation that
     * would otherwise spend most of a low org-wide budget.
     */
    maxPerMinute?: number;
  };
}

/**
 * Shared transport surface passed into every operation factory: the target tab,
 * the two message transports, the cancellation guard, and progress callbacks.
 */
export interface CoreApi {
  /** Content-script tab currently connected to an Okta session, or `null` when disconnected. */
  targetTabId: number | null;
  /** Send a message straight to the content script (bypasses the scheduler; not for Okta API calls). */
  sendMessage: <T = unknown>(message: MessageRequest) => Promise<MessageResponse<T>>;
  /**
   * Enqueue an Okta API request via the background scheduler; `options.priority`
   * orders it against other in-flight work, and `options.reason` is required;
   * see {@link MakeApiRequestOptions}.
   */
  makeApiRequest: (endpoint: string, options: MakeApiRequestOptions) => Promise<RequestResult>;
  /**
   * Resolve the signed-in admin (for audit attribution) as a discriminated
   * {@link Actor}. There is no placeholder identity, so branch on `kind`.
   */
  getCurrentUser: () => Promise<Actor>;
  /** Throws if the caller has requested cancellation; call between iterations in long loops. */
  checkCancelled: () => void;
  /** Clear any prior cancellation; call once at the start of a cancellable operation. */
  resetCancellation: () => void;
  /**
   * Run a list of Okta calls as one tracked, cancellable operation.
   *
   * Owns the progress lifecycle (start → live counts → complete) and runs the
   * work through {@link runBatch} with bounded concurrency and the shared
   * cancellation guard. This is the standard way to perform any multi-call
   * read or write.
   *
   * @param name - Operation label shown in the activity bar.
   * @param items - Work items.
   * @param task - Per-item worker; issues its own scheduler request(s). Receives
   * the declared `planId` as a third argument when `options.plan` is set, and
   * must pass it through in its {@link MakeApiRequestOptions}.
   * @param options - See {@link RunOperationOptions}.
   * @returns The {@link BatchOutcome}; never throws for cancellation (inspect `cancelled`).
   */
  runOperation: <T, R>(
    name: string,
    items: T[],
    task: (item: T, index: number, planId?: string) => Promise<R>,
    options?: RunOperationOptions<T>,
  ) => Promise<BatchOutcome<T, R>>;
  /**
   * Run a walk-shaped operation that declares its request budget up front.
   *
   * The counterpart to {@link CoreApi.runOperation} for work that is not a
   * per-item fan-out, such as a pagination walk or an export. The callback receives a
   * {@link PlanHandle}: pass `handle.planId` in every request's
   * {@link MakeApiRequestOptions} so the requests are attributed, and call
   * `handle.refine` as pages land so the estimate rises with what is known.
   * The plan is closed on success, failure, and cancellation alike.
   *
   * @param name - Operation label shown in the activity bar.
   * @param legs - One entry per bucket this operation will spend against.
   * @param run - The operation itself.
   * @returns Whatever `run` returns.
   */
  withPlan: <R>(
    name: string,
    legs: PlanLegInput[],
    run: (handle: PlanHandle) => Promise<R>,
  ) => Promise<R>;
  /** Progress/result callbacks used to surface operation feedback to the UI. */
  callbacks: OperationCallbacks;
}

/** What a {@link CoreApi.withPlan} block hands to the work it wraps. */
export interface PlanHandle {
  /**
   * Pass this in every {@link MakeApiRequestOptions} inside the block. A request
   * that omits it still runs, because the ledger is advisory, but goes uncounted.
   */
  planId: string;
  /**
   * Update one leg's estimate as the operation learns more, e.g. from
   * `refinedWalkEstimate` (`shared/scheduler/planEstimate`) after each page.
   * Fire-and-forget: a failed refinement never fails the walk it describes.
   */
  refine: (endpoint: string, estimate: PlanEstimate) => void;
}

/** Mint an opaque plan id; only ever compared, never parsed. */
function newPlanId(): string {
  return `plan-${crypto.randomUUID()}`;
}

/**
 * Build the {@link CoreApi} transport surface for a given Okta tab.
 *
 * @param targetTabId - Content-script tab holding the live Okta session, or `null` if not connected.
 * @param checkCancelled - Throws when the caller has requested cancellation.
 * @param resetCancellation - Clears any prior cancellation.
 * @param progress - The progress lifecycle hooks the operation runner drives.
 * @param callbacks - Progress/result callbacks used to surface operation feedback to the UI.
 * @returns The {@link CoreApi} consumed by every `create*Operations` factory.
 * @remarks `sendMessage` and `makeApiRequest` both throw if `targetTabId` is `null`.
 */
export function createCoreApi(
  targetTabId: number | null,
  checkCancelled: () => void,
  resetCancellation: () => void,
  progress: ProgressBridge,
  callbacks: OperationCallbacks,
): CoreApi {
  /**
   * Send a message to the content script and await its response. Logs the
   * action name only, never the body, which may carry payloads/PII.
   */
  const sendMessage = async <T = unknown>(message: MessageRequest): Promise<MessageResponse<T>> => {
    if (!targetTabId) {
      throw new NotConnectedError();
    }

    log.debug('Sending message', { action: message.action });
    const response = await chrome.tabs.sendMessage(targetTabId, message);
    log.debug('Received response', { action: message.action, success: response?.success });

    return response;
  };

  /**
   * Enqueue an Okta API request through the background scheduler, which enforces
   * rate limits and honors `priority`. Only the path (query stripped) is logged.
   *
   * A send that races the MV3 worker's suspension rejects with a dropped message
   * port; those are retried up to {@link TRANSIENT_PORT_MAX_RETRIES} times, but
   * **only for GET**, because a port error does not say whether the request already
   * executed, so a write is never re-enqueued. Every other rejection propagates.
   */
  const makeApiRequest = async (
    endpoint: string,
    options: MakeApiRequestOptions,
  ): Promise<RequestResult> => {
    const { method = 'GET', body, priority = 'normal', reason, planId, logQuery } = options;

    if (!targetTabId) {
      throw new NotConnectedError();
    }

    log.debug('Scheduling API request via background', {
      endpoint: endpoint.split('?')[0],
      method,
      priority,
    });

    // Reads are safely repeatable; writes are not.
    const retryable = method.toUpperCase() === 'GET';
    let response: RequestResult;
    let attempt = 0;

    for (;;) {
      try {
        response = await chrome.runtime.sendMessage({
          action: 'scheduleApiRequest',
          endpoint,
          method,
          body,
          tabId: targetTabId,
          priority,
          reason,
          planId,
          logQuery,
        });
        break;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!retryable || attempt >= TRANSIENT_PORT_MAX_RETRIES || !isTransientPortError(message)) {
          throw error;
        }
        // Identifiers and outcomes only — never the body or the error payload.
        log.debug('Retrying scheduled API request after transient port error', {
          endpoint: endpoint.split('?')[0],
          attempt: attempt + 1,
        });
        const delay = TRANSIENT_PORT_RETRY_DELAYS_MS[attempt];
        await new Promise((resolve) => setTimeout(resolve, delay));
        attempt += 1;
      }
    }

    log.debug('Received scheduled response', {
      endpoint: endpoint.split('?')[0],
      success: response?.success,
    });
    // A write's request id is the System Log's transaction id for every event it
    // caused — succeeded or refused — so Activity can name this panel as the actor.
    // Held in memory for the session only; never logged.
    const requestId = response?.headers?.['x-okta-request-id'];
    if (!retryable && typeof requestId === 'string') recordRequestId(requestId);
    return response;
  };

  /**
   * Resolve the signed-in admin via `/api/v1/users/me`, for audit attribution.
   *
   * Served from a per-tab TTL cache when fresh (see `currentUserCache`). **Only
   * a `kind: 'resolved'` actor is cached**: caching an unavailable actor would
   * pin it for the whole TTL and mislabel every audited operation in that window.
   */
  const getCurrentUser = async (): Promise<Actor> => {
    if (targetTabId !== null) {
      const cached = getCachedCurrentUser(targetTabId);
      if (cached) return cached;
    }

    try {
      const response = await makeApiRequest('/api/v1/users/me', {
        reason: 'Resolve current admin identity',
      });
      if (!response.success || !response.data) {
        return { kind: 'unavailable', reason: 'failed' };
      }
      // Validate at the boundary rather than reading `any` off the raw payload.
      const parsed = currentUserSchema.safeParse(response.data);
      const email = parsed.success ? parsed.data.profile?.email : undefined;
      if (!parsed.success || !email) {
        return { kind: 'unavailable', reason: 'no-email' };
      }
      // Cache the parsed identity, never the raw response. `id` is best-effort
      // and empty if Okta omitted it.
      const actor: ResolvedActor = { kind: 'resolved', email, id: parsed.data.id ?? '' };
      if (targetTabId !== null) {
        cacheCurrentUser(targetTabId, actor);
      }
      return actor;
    } catch {
      // Throws: the current-user request and its zod parse; the message can be Okta's errorSummary. Fixed string only.
      log.error('Failed to get current user');
      return { kind: 'unavailable', reason: 'threw' };
    }
  };

  /**
   * Post an `updateOperationPlan` message, swallowing any failure. The ledger is
   * advisory, so an undeliverable update degrades the display, never the
   * operation, which is why nothing here is awaited.
   */
  const postPlanUpdate = (message: OperationPlanUpdate): void => {
    void chrome.runtime.sendMessage({ action: 'updateOperationPlan', ...message }).catch(() => {
      log.debug('Plan update dropped', { op: message.op });
    });
  };

  const withPlan = async <R>(
    name: string,
    legs: PlanLegInput[],
    run: (handle: PlanHandle) => Promise<R>,
  ): Promise<R> => {
    const planId = newPlanId();

    if (targetTabId !== null) {
      postPlanUpdate({ op: 'declare', planId, name, tabId: targetTabId, legs });
    }

    const handle: PlanHandle = {
      planId,
      refine: (endpoint, estimate) => postPlanUpdate({ op: 'refine', planId, endpoint, estimate }),
    };

    try {
      return await run(handle);
    } finally {
      // Closed on every path: a plan that outlived its operation would hold a
      // row in the bar promising work nobody is doing.
      postPlanUpdate({ op: 'complete', planId });
    }
  };

  const runOperation = async <T, R>(
    name: string,
    items: T[],
    task: (item: T, index: number, planId?: string) => Promise<R>,
    options: RunOperationOptions<T> = {},
  ): Promise<BatchOutcome<T, R>> => {
    resetCancellation();
    progress.start(name, items.length);

    const drive = (planId?: string) =>
      runBatch(items, (item, index) => task(item, index, planId), {
        concurrency: options.concurrency,
        stopOnError: options.stopOnError,
        throwIfCancelled: checkCancelled,
        onProgress: (p) => progress.reportBatch(p, options.message?.(p)),
      });

    try {
      const plan = options.plan;
      if (!plan) return await drive();

      // A fan-out's cost is exact: the item list is in hand, so the request
      // count is items × requests-per-item with nothing estimated.
      return await withPlan(
        name,
        [
          {
            endpoint: plan.endpoint,
            method: plan.method,
            estimate: fanOutEstimate(items.length, plan.requestsPerItem),
            maxPerMinute: plan.maxPerMinute,
          },
        ],
        (handle) => drive(handle.planId),
      );
    } finally {
      progress.complete();
    }
  };

  return {
    withPlan,
    targetTabId,
    sendMessage,
    makeApiRequest,
    getCurrentUser,
    checkCancelled,
    resetCancellation,
    runOperation,
    callbacks,
  };
}
