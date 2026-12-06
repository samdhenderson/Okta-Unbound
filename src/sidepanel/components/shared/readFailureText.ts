/**
 * @module sidepanel/components/shared/readFailureText
 * @description The second line of a failed read's alert: the sentence each
 * {@link ReadFailure} code renders as, saying why the read failed.
 *
 * @remarks
 * - Copy only. Nothing decides anything from these strings. The code beside each one
 *   is the evidence, and `isRetryable` in `shared/readFailure` is the gate.
 * - A line here can be rewritten freely, as long as no test that pins behaviour moves.
 *
 * @see docs/claims.md
 */

import type { ReadFailure, ReadFailureCode } from '../../../shared/readFailure';

/** Fixed sentences, keyed by the codes whose sentence carries no status. */
const FIXED_TEXT: Readonly<Record<Exclude<ReadFailureCode, 'server' | 'refused'>, string>> = {
  'rate-limited': 'Okta’s rate limit was reached.',
  transport: 'The request did not reach Okta.',
  'not-found': 'Okta has no record with this id.',
  forbidden: 'Your admin role does not allow this.',
  unreadable: 'Okta’s answer was not in the shape the panel reads.',
  'session-expired': 'Your Okta session ended.',
  'no-tab': 'No Okta admin tab is open in this window.',
  cancelled: 'It was cancelled.',
  unreported: 'No reason was reported.',
};

/**
 * Why a read failed, as one sentence.
 *
 * @param failure - The reason code, with its status where the code carries one.
 * @returns The sentence for the alert's second line.
 */
export function readFailureText(failure: ReadFailure): string {
  switch (failure.code) {
    case 'server':
      return `Okta returned a server error (${failure.status}).`;
    case 'refused':
      return `Okta refused the request (${failure.status}).`;
    default:
      return FIXED_TEXT[failure.code];
  }
}

/** What a pane shows in place of an alert while its read waits on the admin signing in. */
export const WAITS_FOR_SIGN_IN_TEXT = 'Waits for sign-in.';
