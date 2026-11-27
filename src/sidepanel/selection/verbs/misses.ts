/**
 * @module sidepanel/selection/verbs/misses
 * @description Why an item a run set out to change was not changed — as a
 * **code**, decided from what Okta answered and what the run did, never from an
 * error sentence (`docs/claims.md`).
 *
 * Two facts decide everything a reader does next, and they are kept apart:
 *
 * - **Was it sent?** An item the run never sent — the reader stopped the run, or
 *   the run halted at a permissions wall — changed nothing in Okta, ever.
 * - **What did Okta say?** A 403 or a 404 is an answer a retry repeats. A 401 or
 *   a 429 is a refusal before acting. No answer at all leaves it unknown whether
 *   the write landed.
 *
 * Only {@link MISS_RETRYABLE} reasons are offered again, and they are the two
 * that were provably never sent: an item the reader's own stop left unstarted
 * (`skipped` in a stopped batch), and one the scheduler held because the session
 * had ended (`wasNotSent`, ADR-0028). Nothing that was started is ever offered: a retry never re-sends a write Okta may
 * already have applied, and never repeats one Okta will refuse the same way.
 */
import { isSessionExpired, wasNotSent } from '../../../shared/scheduler/requestResult';
import type { RequestResult } from '../../../shared/scheduler/types';
import type { BatchItemResult } from '../../../shared/scheduler/runBatch';
import type { MissReason, VerbMiss } from './types';

/** Whether a miss of this reason is offered again. See the module doc. */
export const MISS_RETRYABLE: Record<MissReason, boolean> = {
  forbidden: false,
  'not-found': false,
  'rate-limited': false,
  'session-expired': false,
  'no-answer': false,
  'okta-error': false,
  'signed-out': true,
  stopped: true,
  halted: false,
};

/** The reading order of the outcome's groups: answers first, then what was never sent. */
export const MISS_ORDER: readonly MissReason[] = [
  'forbidden',
  'not-found',
  'session-expired',
  'rate-limited',
  'okta-error',
  'no-answer',
  'signed-out',
  'halted',
  'stopped',
];

/**
 * The CSV's outcome cell for a miss, so the file names the same reason the
 * dialog groups it under — and every item the run set out to change has a row.
 */
export const MISS_CSV: Record<MissReason, string> = {
  forbidden: 'refused (403)',
  'not-found': 'not found (404)',
  'rate-limited': 'rate limited (429)',
  'session-expired': 'session expired (401)',
  'no-answer': 'no answer',
  'okta-error': 'failed',
  'signed-out': 'not sent (signed out)',
  stopped: 'not sent',
  halted: 'not sent',
};

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_GONE = 410;
const HTTP_TOO_MANY = 429;
const NO_RESPONSE = 0;

/**
 * Why a request Okta answered with a failure did not change anything.
 *
 * @param result - A failed {@link RequestResult}.
 */
export function missReasonOfResult(result: RequestResult & { success: false }): MissReason {
  // Held by the scheduler, never sent: distinct from a 401 Okta answered.
  if (wasNotSent(result)) return 'signed-out';
  if (isSessionExpired(result)) return 'session-expired';
  switch (result.status) {
    case HTTP_FORBIDDEN:
      return 'forbidden';
    case HTTP_NOT_FOUND:
    case HTTP_GONE:
      return 'not-found';
    case HTTP_TOO_MANY:
      return 'rate-limited';
    case NO_RESPONSE:
      return 'no-answer';
    default:
      return 'okta-error';
  }
}

/**
 * The outcome a rule-write step reports, as the {@link MISS_CSV} text.
 *
 * A step Okta rejected is worded from the status it was rejected with (`okta-error`
 * when none came); one nobody confirmed is `no answer`. Never the step's `error`,
 * which can be Okta's own text.
 *
 * @param miss - The step's miss: its kind, and the rejecting status when there was one.
 */
export function stepOutcomeText(
  miss: { kind: 'failed' | 'unknown'; status?: number } | null,
): string {
  if (miss === null || miss.kind === 'unknown') return MISS_CSV['no-answer'];
  return MISS_CSV[
    miss.status === undefined
      ? 'okta-error'
      : missReasonOfResult({ success: false, status: miss.status })
  ];
}

/**
 * Why one item of a `runOperation` batch did not change, or `null` when it did.
 *
 * @param item - One per-item result from the batch, whose task returned the
 *   item's {@link RequestResult}.
 * @param cancelled - Whether the batch was stopped by the reader. A skipped item
 *   in a stopped batch is `stopped`; in a batch that halted itself, `halted`.
 */
export function missReasonOfItem<T>(
  item: BatchItemResult<T, RequestResult>,
  cancelled: boolean,
): MissReason | null {
  if (item.status === 'skipped') return cancelled ? 'stopped' : 'halted';
  // A task that threw left its request's fate unknown — and that includes an
  // `OperationCancelledError`. The scheduler raises it for a request that never
  // left the queue, but also for one woken from retry backoff after a stop,
  // whose first attempt may already have reached Okta (`apiScheduler`'s
  // `retryRequest`). The type cannot tell those apart, so it is never read as
  // "not sent". Only an item the batch never started is provably unsent.
  if (item.status === 'rejected') return 'no-answer';
  const result = item.value;
  if (!result) return 'no-answer';
  return result.success ? null : missReasonOfResult(result);
}

/**
 * The misses a retry may send again.
 *
 * @param misses - Every miss of a run.
 */
export function retryableMisses(misses: readonly VerbMiss[]): VerbMiss[] {
  return misses.filter((miss) => MISS_RETRYABLE[miss.reason]);
}
