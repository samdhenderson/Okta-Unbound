/**
 * @module sidepanel/components/selection/run/OutcomeMisses
 * @description What a run did **not** change, grouped by why — on screen, not
 * only in the CSV.
 *
 * Each group is one {@link MissReason}, in {@link MISS_ORDER}: what Okta
 * answered first, then what was never sent. The heading and the note under it
 * are looked up from the code, so the copy can be rewritten without moving which
 * items a retry may send again (`docs/claims.md`). Items are listed by name, or
 * by id in mono when the run had no name for them — never an id dressed as a
 * name.
 *
 * A long group lists its first {@link MAX_LISTED} and says how many more the CSV
 * holds, rather than growing the dialog past reading.
 */
import React from 'react';
import { Eyebrow, ListRow } from '../../shared';
import { MISS_CSV, MISS_ORDER } from '../../../selection/verbs/misses';
import type { MissReason, MissRef, VerbMiss } from '../../../selection/verbs/types';

/** How many items one group lists before it counts the rest. */
const MAX_LISTED = 20;

/** Each group's heading: who said no, and the code they said it with. */
const MISS_HEADING: Record<MissReason, string> = {
  forbidden: 'Okta refused · 403 Forbidden',
  'not-found': 'Not found · Okta answered 404',
  'session-expired': 'Not done · Okta session expired',
  'rate-limited': 'Not done · Okta rate limit (429)',
  'okta-error': 'Okta returned an error',
  'no-answer': 'No answer from Okta',
  'signed-out': 'Not sent · your Okta session ended',
  halted: 'Not sent · stopped at the first 403',
  stopped: 'Not sent · you stopped the run',
};

/** The one sentence under a group: what a retry would or would not do. */
const MISS_NOTE: Record<MissReason, string> = {
  forbidden: 'A retry gets the same answer: your admin role is not allowed to make this change.',
  'not-found': 'Okta no longer has one side of these.',
  'session-expired': 'Okta refused these before acting on them. Sign in to Okta again first.',
  'rate-limited': 'Okta refused these before acting on them.',
  'okta-error': `Okta answered with an error other than a refusal, a missing item or a rate limit. The CSV marks each one “${MISS_CSV['okta-error']}”.`,
  'no-answer':
    'Whether these landed is not known, so they are not offered again. Check them in Okta.',
  'signed-out':
    'Held back when the session ended, so nothing was sent for these. Sign in to Okta again, then retry them.',
  halted: 'Everything after a 403 is the same permissions wall, so the run stopped sending.',
  stopped: 'Nothing was sent for these, so nothing changed.',
};

/** Props for {@link OutcomeMisses}. */
export interface OutcomeMissesProps {
  /** Every miss of the run, in run order. Renders nothing when empty. */
  misses: readonly VerbMiss[];
  /**
   * Whether a CSV holding every item is on offer beside the list. `false` where
   * none is (History), so the overflow line does not point at a file that is not
   * there. Defaults to `true`.
   */
  withCsv?: boolean;
}

/** One side of a miss: its name, or its id in mono when there is no name. */
const RefText: React.FC<{ value: MissRef }> = ({ value }) =>
  value.label ? (
    <span className="truncate">{value.label}</span>
  ) : (
    <span className="truncate font-mono text-xs">{value.id}</span>
  );

/**
 * The run's misses, one titled group per reason.
 *
 * @param props - See {@link OutcomeMissesProps}.
 */
const OutcomeMisses: React.FC<OutcomeMissesProps> = ({ misses, withCsv = true }) => {
  if (misses.length === 0) return null;
  const groups = MISS_ORDER.map((reason) => ({
    reason,
    items: misses.filter((miss) => miss.reason === reason),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="space-y-(--sp-field)" data-testid="outcome-misses">
      {groups.map(({ reason, items }) => {
        const listed = items.slice(0, MAX_LISTED);
        const more = items.length - listed.length;
        return (
          <section key={reason} aria-label={MISS_HEADING[reason]} className="space-y-(--sp-inline)">
            <div className="flex items-baseline justify-between gap-(--sp-field)">
              <Eyebrow>{MISS_HEADING[reason]}</Eyebrow>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-neutral-900">
                {items.length.toLocaleString()}
              </span>
            </div>
            <p className="text-xs text-neutral-600">{MISS_NOTE[reason]}</p>
            <ul className="space-y-px">
              {listed.map((miss) => (
                <ListRow
                  as="li"
                  density="compact"
                  key={`${miss.subject.id}:${miss.target?.id ?? ''}`}
                >
                  <span className="flex min-w-0 items-center gap-(--sp-inline) text-sm text-neutral-800">
                    <RefText value={miss.subject} />
                    {miss.target && (
                      <>
                        <span aria-hidden="true" className="shrink-0 text-neutral-500">
                          →
                        </span>
                        <span className="sr-only">in</span>
                        <RefText value={miss.target} />
                      </>
                    )}
                  </span>
                </ListRow>
              ))}
            </ul>
            {more > 0 && (
              <p className="text-xs text-neutral-600">
                and {more.toLocaleString()} more{withCsv ? ', listed in the CSV' : ''}.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
};

export default OutcomeMisses;
