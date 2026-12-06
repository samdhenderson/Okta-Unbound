/**
 * @module shared/scheduler/requestResult
 * @description The runtime half of {@link RequestResult}: the no-HTTP-response sentinel, the
 * boundary normalizer that guarantees it, the predicates that read a settled result, and the
 * typed errors a failed read leaves behind.
 *
 * @remarks
 * - `RequestResult` (`shared/scheduler/types`) is a discriminated union whose failure arm
 *   carries a non-optional `status`. A failure that never saw a response, such as a `fetch`
 *   that throws or a boundary guard that rejects before sending, carries
 *   {@link NO_HTTP_STATUS} rather than omitting the field.
 * - {@link isSessionExpired} is the one predicate allowed to decide that a failure means
 *   "the Okta session is gone".
 * - A surface that catches {@link OktaRequestError} or {@link NotConnectedError} decides on
 *   the type and the status it carries, never on its message.
 *
 * @see docs/claims.md
 */

import type { RequestResult } from './types';

/**
 * Status used by a failure that never produced an HTTP response at all: the
 * `fetch` threw (offline, DNS, connection reset, CORS refusal), or a
 * content-script boundary guard rejected the request before sending it.
 *
 * `0` matches the platform's own convention and cannot collide with a real
 * status, since HTTP defines none below 100. **It is falsy**, so compare it
 * explicitly (`status === NO_HTTP_STATUS`), never for truthiness.
 */
export const NO_HTTP_STATUS = 0;

/** HTTP status Okta returns when the admin session is no longer valid. */
const HTTP_UNAUTHORIZED = 401;

/**
 * Does this result mean the Okta session has expired?
 *
 * 401 only: it is the one status meaning the session cookie is gone or stale
 * and the admin must re-authenticate. A **403** is a permission the admin's role
 * lacks, and signing in again returns the same 403. A **429** wants backoff. A
 * {@link NO_HTTP_STATUS} transport failure says nothing about the session.
 *
 * @param result - Any settled {@link RequestResult}.
 * @returns `true` only for a failure carrying HTTP 401.
 */
export function isSessionExpired(result: RequestResult): boolean {
  return !result.success && result.status === HTTP_UNAUTHORIZED;
}

/**
 * Did the scheduler settle this request without sending it, because the Okta
 * session had ended?
 *
 * The one predicate for "not sent". `true` only for a failure the
 * scheduler marked: a request that reached Okta and came back 401 is not "not
 * sent", and a write left in flight at the 401 is an unknown outcome, never
 * offered again.
 *
 * @param result - Any settled {@link RequestResult}.
 */
export function wasNotSent(result: RequestResult): boolean {
  return !result.success && result.notSent === true;
}

/**
 * Was this request stopped by the scheduler rather than answered, because its
 * operation was cancelled from the activity bar or the queue was cleared?
 *
 * The one predicate for "stopped", so a walk reports a stop as a stop and never
 * as a failure (`docs/claims.md`: say what happened).
 *
 * @param result - Any settled {@link RequestResult}.
 */
export function wasCancelled(result: RequestResult): boolean {
  return !result.success && result.cancelled === true;
}

/**
 * Normalize an untyped transport payload into a {@link RequestResult}.
 *
 * Results arrive over `chrome.tabs.sendMessage`, typed as `any`, and may carry
 * no `status` at all. This is the one place that keeps the union's promise
 * honest: every failure leaves here with a status, the one it arrived with or
 * {@link NO_HTTP_STATUS}.
 *
 * Nothing else is inspected or reshaped; the Okta JSON is validated at the
 * content-script zod boundary.
 *
 * @param raw - The message payload returned by the content script.
 * @returns The same result, with a guaranteed `status` on the failure arm.
 */
export function normalizeRequestResult(raw: unknown): RequestResult {
  const candidate = (raw ?? {}) as Partial<RequestResult> & { status?: unknown };
  if (candidate.success === true) {
    return candidate as RequestResult;
  }
  return {
    ...(candidate as object),
    success: false,
    status: typeof candidate.status === 'number' ? candidate.status : NO_HTTP_STATUS,
  };
}

/**
 * A read or write that Okta answered with a failure, thrown with the status that
 * answer carried. A caller that needs to know *why* reads {@link status}.
 *
 * The message is fixed (the status and nothing else), so a logger handed the
 * error never carries Okta's own `errorSummary` (identifiers and outcomes only).
 */
export class OktaRequestError extends Error {
  /**
   * HTTP status of the failed response, {@link NO_HTTP_STATUS} when none arrived,
   * or `undefined` when the result that failed did not say.
   */
  readonly status: number | undefined;

  /**
   * @param status - The failure's HTTP status, {@link NO_HTTP_STATUS}, or `undefined`.
   * @param context - What was being done, for the log line (app-authored, never
   *   Okta's text). The status is appended.
   */
  constructor(status: number | undefined, context = 'An Okta request failed') {
    super(`${context} (status ${status ?? 'unreported'})`);
    this.name = 'OktaRequestError';
    this.status = status;
  }
}

/**
 * Thrown when an operation is asked to reach Okta while the panel has no Okta tab
 * to send it through. Carries no status: no request was made.
 */
export class NotConnectedError extends Error {
  constructor() {
    // The message is pinned by the transport's tests; no surface renders it.
    super('No target tab ID - not connected to Okta page');
    this.name = 'NotConnectedError';
  }
}
