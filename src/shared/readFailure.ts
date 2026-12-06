/**
 * @module shared/readFailure
 * @description Why a read failed, as a typed reason code derived once from structural
 * evidence: the HTTP status a failure carried, or the type of the error a read threw.
 *
 * @remarks
 * - A correctness decision never reads a string written for a human. A surface showing a
 *   failed read decides what to say, and whether to offer a retry, from a {@link ReadFailure}.
 *   It never reads `err.message`, which can carry Okta's own error text.
 * - The sentences live beside the component that renders them
 *   (`sidepanel/components/shared/readFailureText`). This module holds codes only.
 *
 * @see docs/claims.md
 */

import { ZodError } from 'zod';
import { OperationCancelledError } from './scheduler/cancellation';
import { NO_HTTP_STATUS, NotConnectedError, OktaRequestError } from './scheduler/requestResult';
import { PaginatedFetchError } from './utils/oktaPagination';
import { OktaResponseShapeError } from './schemas/okta';

/**
 * Why a read failed. One code per thing an admin can act on differently.
 *
 * - `rate-limited`: Okta answered 429 after the scheduler's own retries.
 * - `transport`: no HTTP response arrived (`NO_HTTP_STATUS`).
 * - `server`: Okta answered 5xx. `status` names which.
 * - `refused`: any other 4xx, which an identical retry gets again. `status` names which.
 * - `not-found`: 404. Okta has no record with that id.
 * - `forbidden`: 403. The signed-in admin role may not read it.
 * - `unreadable`: Okta answered, and the answer failed the zod boundary.
 * - `session-expired`: 401. The Okta session ended. The shell says so, once.
 * - `no-tab`: no Okta tab to send the read through. The shell says so, once.
 * - `cancelled`: the admin cancelled the operation the read belonged to.
 * - `unreported`: the read threw without a status or a typed error, so no reason is
 *   known. Named, never guessed.
 */
export type ReadFailure =
  | { readonly code: 'rate-limited' }
  | { readonly code: 'transport' }
  | { readonly code: 'server'; readonly status: number }
  | { readonly code: 'refused'; readonly status: number }
  | { readonly code: 'not-found' }
  | { readonly code: 'forbidden' }
  | { readonly code: 'unreadable' }
  | { readonly code: 'session-expired' }
  | { readonly code: 'no-tab' }
  | { readonly code: 'cancelled' }
  | { readonly code: 'unreported' };

/** The code half of a {@link ReadFailure}. */
export type ReadFailureCode = ReadFailure['code'];

/**
 * The reason a failure's HTTP status names.
 *
 * @param status - An HTTP status, or `NO_HTTP_STATUS` for a failure with no response.
 * @returns The matching {@link ReadFailure}; a status outside every range is `unreported`.
 */
export function readFailureOfStatus(status: number): ReadFailure {
  if (status === NO_HTTP_STATUS) return { code: 'transport' };
  if (status === 401) return { code: 'session-expired' };
  if (status === 403) return { code: 'forbidden' };
  if (status === 404) return { code: 'not-found' };
  if (status === 429) return { code: 'rate-limited' };
  if (status >= 500 && status <= 599) return { code: 'server', status };
  if (status >= 400 && status <= 499) return { code: 'refused', status };
  return { code: 'unreported' };
}

/** A settled request failure: the `{ success: false, status }` arm of a result. */
function isStatusFailure(value: unknown): value is { success: false; status: number } {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { success?: unknown; status?: unknown };
  return candidate.success === false && typeof candidate.status === 'number';
}

/**
 * Derive a {@link ReadFailure} from whatever a failed read produced: a thrown
 * error or a settled `{ success: false, status }` result.
 *
 * Reads the status a failure carried, or the error's type; never its message.
 *
 * @param failure - The caught error, or the failed result.
 * @returns The reason code; `unreported` when the failure carries no evidence.
 */
export function readFailureOf(failure: unknown): ReadFailure {
  if (failure instanceof NotConnectedError) return { code: 'no-tab' };
  if (failure instanceof OperationCancelledError) return { code: 'cancelled' };
  if (failure instanceof ZodError || failure instanceof OktaResponseShapeError) {
    return { code: 'unreadable' };
  }
  if (failure instanceof OktaRequestError || failure instanceof PaginatedFetchError) {
    return failure.status === undefined
      ? { code: 'unreported' }
      : readFailureOfStatus(failure.status);
  }
  if (isStatusFailure(failure)) return readFailureOfStatus(failure.status);
  return { code: 'unreported' };
}

/**
 * Whether retrying the same read can change the answer.
 *
 * @param failure - The failure to classify.
 * @returns `true` when a pane should offer its own reload.
 * @remarks
 * - `forbidden`, `not-found`, `refused` and `unreadable` give the same answer twice, so a
 *   retry button for them would do nothing. They are not retryable.
 * - `session-expired` and `no-tab` are the shell's to recover, not a pane's.
 */
export function isRetryable(failure: ReadFailure): boolean {
  switch (failure.code) {
    case 'rate-limited':
    case 'transport':
    case 'server':
    case 'cancelled':
    case 'unreported':
      return true;
    default:
      return false;
  }
}

/**
 * Build the error a settled request result carries, as an {@link OktaRequestError} with its
 * status, so a caller further up keeps the evidence.
 *
 * @param result - A failed result.
 * @param context - App-authored description of the operation. This function does not read it.
 * @returns The error for the caller to throw.
 * @remarks `result.error` is deliberately not carried. It can be Okta's `errorSummary`, and
 *   an error's message reaches a log line whenever a caller logs the error.
 */
export function failedRequestError(
  result: { status?: number; error?: string },
  context: string,
): OktaRequestError {
  return new OktaRequestError(result.status, context);
}
