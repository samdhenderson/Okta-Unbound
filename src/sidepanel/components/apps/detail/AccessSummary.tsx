/**
 * @module sidepanel/components/apps/detail/AccessSummary
 * @description The sentence above the Access tree (how many groups, and what fills them) and
 * the people total that sentence cannot give.
 *
 * @remarks
 * - The number of people is not the sum of the group sizes, because memberships overlap, so it
 *   is withheld until asked for.
 * - The quiet *Count people* action states its cost before it runs: as a page count when the
 *   assigned-user total is already known, per 200 people otherwise, and never as a duration.
 */
import React from 'react';
import { LoadingSpinner, TextLink } from '../../shared';
import { countCostText } from './appAccessText';
import type { PeopleCountState } from './usePeopleCount';

/** Props for {@link AccessSummary}. */
export interface AccessSummaryProps {
  /** The summary sentence, from `summaryText`. */
  summary: string;
  /** The app's display label. */
  appLabel: string;
  /** Where *Count people* stands. */
  count: PeopleCountState;
  /** The assigned-user total when already known, for an exact cost. */
  knownTotal: number | null;
  /** Start the count; omitted (no tab connected) omits the action. */
  onCount?: () => void;
}

/** "1 person" / "1,204 people". */
function people(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? 'person' : 'people'}`;
}

/** The people line under the summary, in each state of the count. */
export const PeopleLine: React.FC<Omit<AccessSummaryProps, 'summary'>> = ({
  appLabel,
  count,
  knownTotal,
  onCount,
}) => {
  switch (count.kind) {
    case 'done':
      return (
        // The individual count is the header's; this line adds the total only.
        <p className="text-sm text-neutral-700" data-testid="access-people-count">
          <span className="font-semibold text-neutral-900">{people(count.counts.people)}</span>{' '}
          {count.counts.people === 1 ? 'has' : 'have'} {appLabel}.
        </p>
      );
    case 'running':
      return (
        <p
          className="flex items-center gap-(--sp-inline) text-xs text-neutral-600"
          aria-live="polite"
        >
          <LoadingSpinner size="sm" />
          <span>Counting the people assigned {appLabel}…</span>
        </p>
      );
    case 'forbidden':
      return (
        <p className="text-xs text-neutral-600">
          Your admin role can&apos;t read who is assigned {appLabel}, so the people total is not
          shown.
        </p>
      );
    default:
      return (
        <div className="space-y-1 text-xs text-neutral-600">
          <p>
            {count.kind === 'failed'
              ? 'Counting stopped before it finished, so no total is shown.'
              : 'The number of people is not shown: one person can be in several of these groups.'}
          </p>
          {onCount && (
            <p className="flex flex-wrap items-baseline gap-x-(--sp-inline)">
              <TextLink onClick={onCount} size="sm">
                {count.kind === 'failed' ? 'Count again' : 'Count people'}
              </TextLink>
              <span>{countCostText(knownTotal)}</span>
            </p>
          )}
        </div>
      );
  }
};

/** The summary sentence, then the people total or the way to count it. */
const AccessSummary: React.FC<AccessSummaryProps> = ({ summary, ...people }) => (
  <div className="space-y-1.5" data-testid="access-summary">
    {summary && <p className="text-sm text-neutral-900">{summary}</p>}
    <PeopleLine {...people} />
  </div>
);

export default AccessSummary;
