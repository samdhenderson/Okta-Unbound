/**
 * @module shared/requestLog
 * @description Persists a rolling, verbose log of every Okta API request made, grouped by the
 * human-readable reason a caller gave.
 *
 * @remarks
 * - `recordRequest` is called once per settled request (final success, or final failure after
 *   retries) and folds it into an open batch keyed by reason.
 * - A batch reaches storage only via {@link flushAllPending}, which the scheduler calls the
 *   moment it goes fully idle. That is also the moment the MV3 worker may suspend, so an open
 *   batch is never lost to suspension.
 * - Entries live in `chrome.storage.session` under `apiRequestLog`, newest-first, capped at
 *   50 entries. Session storage is memory only: the log is never written to disk and is gone
 *   when the browser closes. One batch occupies one slot regardless of size.
 * - Endpoint strings are redacted with `redactEndpoint` before reaching storage, because an
 *   admin-typed query string can carry PII. Redaction decodes each part first, but it is
 *   still pattern-based, so a request whose query is wholly admin-typed (the rule preview's
 *   user search) is scheduled with `logQuery: false` and recorded by its path alone
 *   ({@link WITHHELD_QUERY}).
 * - A GET coalesced onto an in-flight identical GET is not separately recorded. Only the leader
 *   that hit the network is.
 */

import { createLogger } from './utils/logger';
import { redactEndpoint } from './utils/redact';
import type {
  RequestLogEndpoint,
  RequestLogEntry,
  RequestLogHistory,
  RequestLogOutcome,
} from './requestLogTypes';

const log = createLogger('RequestLog');

const REQUEST_LOG_STORAGE_KEY = 'apiRequestLog';
const MAX_REQUEST_LOG_SIZE = 50;

/**
 * Most distinct endpoints kept per batch entry. A larger batch still records
 * its true `requestCount`; `endpoints` becomes a truncated, representative
 * sample and {@link RequestLogEntry.endpointsTruncated} says so.
 */
export const MAX_LOGGED_ENDPOINTS = 20;

/** Longest endpoint string kept; a longer one is cut and marked with an ellipsis. */
const MAX_LOGGED_ENDPOINT_CHARS = 512;

const FALLBACK_REASON = 'Unlabeled request';

/**
 * Bounds a `reason` string so a malformed or huge value can't bloat storage.
 * Enforced here as well as at the background message boundary, because
 * `recordRequest` is also reachable from internal callers.
 */
const MAX_REASON_LENGTH = 80;

/** What replaces the query string of a request scheduled with `logQuery: false`. */
export const WITHHELD_QUERY = '?<withheld>';

/** `endpoint` with any query string replaced by {@link WITHHELD_QUERY}; unchanged without one. */
function withholdQuery(endpoint: string): string {
  const queryStart = endpoint.indexOf('?');
  return queryStart === -1 ? endpoint : endpoint.slice(0, queryStart) + WITHHELD_QUERY;
}

/** One request's settle-time facts, as seen by the scheduler. */
export interface SettledRequest {
  /** Caller-supplied "why". Falls back to a generic label when absent. */
  reason?: string;
  method: string;
  endpoint: string;
  /**
   * `false` records {@link endpoint} by its path alone, the query replaced with
   * {@link WITHHELD_QUERY}. Absent (or `true`) records it whole, redacted.
   */
  logQuery?: boolean;
  /** When the request was first scheduled (not this attempt's start). */
  timestamp: number;
  /** Wall-clock time from scheduling to this settle, including any retries. */
  durationMs: number;
  success: boolean;
}

interface PendingBatch {
  reason: string;
  requestCount: number;
  endpoints: Map<string, RequestLogEndpoint>;
  /** Uncapped count of distinct endpoints seen, to detect truncation of `endpoints`. */
  distinctEndpointCount: number;
  firstTimestamp: number;
  lastSettledAt: number;
  successCount: number;
  failureCount: number;
}

const pending = new Map<string, PendingBatch>();

/**
 * Record one settled request, folding it into the open batch for its reason
 * (opening a new batch if none is open). Call once per request, on both
 * success and final failure: never on a mid-flight retry.
 */
export function recordRequest(request: SettledRequest): void {
  const reason = (request.reason?.trim() || FALLBACK_REASON).slice(0, MAX_REASON_LENGTH);
  const loggedEndpoint =
    request.logQuery === false ? withholdQuery(request.endpoint) : request.endpoint;
  const redacted = redactEndpoint(loggedEndpoint);
  const redactedEndpoint =
    redacted.length > MAX_LOGGED_ENDPOINT_CHARS
      ? `${redacted.slice(0, MAX_LOGGED_ENDPOINT_CHARS - 1)}…`
      : redacted;

  let batch = pending.get(reason);
  if (!batch) {
    batch = {
      reason,
      requestCount: 0,
      endpoints: new Map(),
      distinctEndpointCount: 0,
      firstTimestamp: request.timestamp,
      lastSettledAt: request.timestamp,
      successCount: 0,
      failureCount: 0,
    };
    pending.set(reason, batch);
  }

  batch.requestCount += 1;
  batch.lastSettledAt = Math.max(batch.lastSettledAt, request.timestamp + request.durationMs);
  if (request.success) {
    batch.successCount += 1;
  } else {
    batch.failureCount += 1;
  }

  const endpointKey = `${request.method} ${redactedEndpoint}`;
  if (!batch.endpoints.has(endpointKey)) {
    batch.distinctEndpointCount += 1;
    if (batch.endpoints.size < MAX_LOGGED_ENDPOINTS) {
      batch.endpoints.set(endpointKey, { method: request.method, endpoint: redactedEndpoint });
    }
  }
}

function outcomeOf(batch: PendingBatch): RequestLogOutcome {
  if (batch.failureCount === 0) return 'all';
  if (batch.successCount === 0) return 'none';
  return 'partial';
}

/**
 * Close every open batch and persist each as one {@link RequestLogEntry}.
 * Called by the scheduler exactly when it transitions to fully idle.
 */
export async function flushAllPending(): Promise<void> {
  if (pending.size === 0) return;

  const batches = Array.from(pending.values());
  pending.clear();

  const entries: RequestLogEntry[] = batches.map((batch) => ({
    id: generateEntryId(),
    timestamp: batch.firstTimestamp,
    reason: batch.reason,
    requestCount: batch.requestCount,
    endpoints: Array.from(batch.endpoints.values()),
    endpointsTruncated: batch.distinctEndpointCount > batch.endpoints.size,
    durationMs: Math.max(0, batch.lastSettledAt - batch.firstTimestamp),
    outcome: outcomeOf(batch),
  }));

  await appendEntries(entries);
}

function generateEntryId(): string {
  return `req_log_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

async function appendEntries(newEntries: RequestLogEntry[]): Promise<void> {
  const history = await getRequestLog();
  // Newest-first, oldest evicted — same ordering/cap convention as `undoManager`.
  history.entries = [...newEntries.reverse(), ...history.entries].slice(0, history.maxSize);
  try {
    await chrome.storage.session.set({ [REQUEST_LOG_STORAGE_KEY]: history });
  } catch {
    log.error('Failed to save request log');
  }
}

/**
 * Gets the current request log. A stored `maxSize` can only lower the cap, never
 * raise it, and the entries are cut to the cap on every read.
 */
export async function getRequestLog(): Promise<RequestLogHistory> {
  try {
    const result = await chrome.storage.session.get([REQUEST_LOG_STORAGE_KEY]);
    const history = result[REQUEST_LOG_STORAGE_KEY] as RequestLogHistory | undefined;

    if (history && Array.isArray(history.entries)) {
      const stored = history.maxSize;
      const maxSize =
        Number.isInteger(stored) && stored > 0
          ? Math.min(stored, MAX_REQUEST_LOG_SIZE)
          : MAX_REQUEST_LOG_SIZE;
      return { entries: history.entries.slice(0, maxSize), maxSize };
    }

    return { entries: [], maxSize: MAX_REQUEST_LOG_SIZE };
  } catch {
    log.error('Failed to get request log');
    return { entries: [], maxSize: MAX_REQUEST_LOG_SIZE };
  }
}

/** Clears the entire request log. */
export async function clearRequestLog(): Promise<void> {
  try {
    await chrome.storage.session.set({
      [REQUEST_LOG_STORAGE_KEY]: { entries: [], maxSize: MAX_REQUEST_LOG_SIZE },
    });
  } catch {
    log.error('Failed to clear request log');
  }
}

/**
 * Remove the log an earlier version kept on disk in `chrome.storage.local`. Run
 * once on update; a failure leaves the old copy for the next update to remove.
 */
export async function removeLegacyRequestLog(): Promise<void> {
  try {
    await chrome.storage.local.remove(REQUEST_LOG_STORAGE_KEY);
  } catch {
    log.error('Failed to remove the on-disk request log');
  }
}
