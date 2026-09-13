/**
 * @module shared/scheduler/requestResult
 * @description The runtime half of {@link RequestResult}: the no-HTTP-response
 * sentinel, the boundary normalizer that guarantees it, and the one predicate
 * allowed to decide that a failure means "the Okta session is gone".
 *
 * `RequestResult` (`shared/scheduler/types`) is a discriminated union whose
 * failure arm carries a **non-optional** `status`. A failure that never saw a
 * response — a `fetch` that throws, or a boundary guard that rejects before
 * sending — carries {@link NO_HTTP_STATUS} rather than omitting the field.
 *
 * @see `shared/scheduler/types` for the union itself.
 */

import type { RequestResult } from './types';

/**
 * Status used by a failure that never produced an HTTP response at all: the
 * `fetch` threw (offline, DNS, connection reset, CORS refusal), or a
 * content-script boundary guard rejected the request before sending it.
 *
 * `0` matches the platform's own convention and cannot collide with a real
 * status, since HTTP defines none below 100. **It is falsy** — compare it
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
 * Normalize an untyped transport payload into a {@link RequestResult}.
 *
 * Results arrive over `chrome.tabs.sendMessage`, typed as `any`, and may carry
 * no `status` at all. This is the one place that keeps the union's promise
 * honest: every failure leaves here with a status, the one it arrived with or
 * {@link NO_HTTP_STATUS}.
 *
 * Nothing else is inspected or reshaped — the Okta JSON is validated at the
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
