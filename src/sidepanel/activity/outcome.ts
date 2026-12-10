/**
 * @module sidepanel/activity/outcome
 * @description What an event's `outcome.result` says about whether it landed.
 *
 * @see docs/activity.md
 */

/** `refused` is FAILURE or DENY, `landed` is SUCCESS or ALLOW, anything else is `other`. */
export type OutcomeClass = 'refused' | 'landed' | 'other';

/**
 * Class Okta's result. Absent (`null`) when the event carries none.
 *
 * @param result - `outcome.result`.
 */
export function outcomeClassOf(result: string | null | undefined): OutcomeClass | null {
  if (!result) return null;
  if (result === 'FAILURE' || result === 'DENY') return 'refused';
  return result === 'SUCCESS' || result === 'ALLOW' ? 'landed' : 'other';
}

/** Not landed: refused or other. Absent counts as landed, as it always has. */
export const didNotLand = (outcomeClass: OutcomeClass | null): boolean =>
  outcomeClass === 'refused' || outcomeClass === 'other';

/** One word per class. `other` prints Okta's own value. */
export const OUTCOME_WORD = { refused: 'Refused', landed: 'Succeeded' } as const;
