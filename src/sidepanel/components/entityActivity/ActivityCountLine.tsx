/**
 * @module sidepanel/components/entityActivity/ActivityCountLine
 * @description The line above an Activity list that says what was read: a count, and how
 * far back it reaches.
 *
 * @remarks
 * - While a walk reads, the line says which page of how many. Otherwise it says how far
 *   back the read reaches: the window's start, or the oldest event read, with a note that
 *   older events were not read.
 * - Under the count, the line says why a category was picked out of the read rather than
 *   asked of Okta. Then come the view's own note and the retention line.
 * - A count is a total only once the window is read to its start (`docs/claims.md`). A
 *   page is not a total.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { formatDateShort } from '../../../shared/utils/dateFormat';
import { instrumentWhen } from '../../activity/instrument';
import { ACTIVITY_KIND_LABELS } from '../../activity/activitySentences';
import type { CategoryRead } from '../../activity/activityReadState';
import type { EntityActivityState } from './useEntityActivity';
import { eventsText, RETENTION_LINE } from './activityCopy';

/** Props for {@link ActivityCountLine}. */
export interface ActivityCountLineProps {
  /** The read. */
  state: Extract<EntityActivityState, { kind: 'ready' }>;
  /** How many events the narrowing filters let through. */
  shown: number;
  /** One line saying what this view includes. */
  scopeNote?: string;
}

/** Why a category was picked out of the read, by its typed reason. */
const PICKED: Record<Extract<CategoryRead, { at: 'panel' }>['reason'], (label: string) => string> =
  {
    'no-clause': (label) =>
      `Okta's filter cannot ask for ${label} alone, so those events were picked out of every event read.`,
    refused: (label) =>
      `Okta refused the ${label} filter, so those events were picked out of every event read.`,
  };

/** The line. */
const ActivityCountLine: React.FC<ActivityCountLineProps> = ({ state, shown, scopeNote }) => {
  const total = state.items.length;
  const counted =
    shown !== total ? `${shown.toLocaleString()} of ${eventsText(total)}` : eventsText(total);
  const { reading, category } = state;
  const line =
    state.next === null
      ? `${counted} since ${formatDateShort(state.window.since)}`
      : reading
        ? `${counted} read so far, newest first. Reading page ${Math.min(reading.pages + 1, reading.maxPages)} of up to ${reading.maxPages}.`
        : `${counted} read, newest first, back to ${instrumentWhen(Date.parse(state.readFrom))}. Older events were not read.`;
  return (
    <div>
      <p
        className="text-xs font-medium text-neutral-700"
        data-testid="activity-count-line"
        aria-live="polite"
      >
        {line}
      </p>
      {category?.at === 'panel' && (
        <p className="text-xs text-neutral-600">
          {PICKED[category.reason](ACTIVITY_KIND_LABELS[category.kind])}
        </p>
      )}
      {scopeNote && <p className="text-xs text-neutral-600">{scopeNote}</p>}
      <p className="text-xs text-neutral-600">{RETENTION_LINE}</p>
    </div>
  );
};

export default ActivityCountLine;
