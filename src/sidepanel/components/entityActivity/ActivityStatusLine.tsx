/**
 * @module sidepanel/components/entityActivity/ActivityStatusLine
 * @description The one line above an Activity list that says what was read: how many events,
 * how far back the read reaches, and the press that reads further.
 *
 * @remarks
 * - Complete: `1,204 events since Dec 2`. Reading: `1,000 events · reading page 2 of 3`.
 *   Stopped short: `3,000 events read · back to Dec 6, 09:02`, then *Read 3 more pages*. While
 *   older events remain it states how far back, and no count is a total (`docs/claims.md`).
 * - Filters turn the count into `12 of 3,000 events`; the reach is kept.
 * - The line is what the eye reads. A separate screen-reader line speaks the read's own count
 *   after each page and ignores a filter, so typing in the search field announces nothing.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { formatDateShort } from '../../../shared/utils/dateFormat';
import { instrumentWhen } from '../../activity/instrument';
import type { OlderEvents } from './ActivityFocus';
import type { EntityActivityState } from './useEntityActivity';
import { eventsText } from './activityCopy';
import ReadMorePress from './ReadMorePress';

/** Props for {@link ActivityStatusLine}. */
export interface ActivityStatusLineProps {
  /** The read. */
  state: Extract<EntityActivityState, { kind: 'ready' }>;
  /** How many events the filters let through. */
  shown: number;
  /** The read past where the last one stopped. */
  older: OlderEvents;
  /** A fact about what the view leaves out (`Excludes sign-ins.`), after the count. */
  note?: string;
}

/** The line for a count: complete, reading, or stopped short of the window's start. */
function lineFor(state: ActivityStatusLineProps['state'], count: string): string {
  const { reading } = state;
  if (state.next === null) return `${count} since ${formatDateShort(state.window.since)}`;
  if (reading) {
    const page = Math.min(reading.pages + 1, reading.maxPages);
    return `${count} · reading page ${page} of ${reading.maxPages}`;
  }
  return `${count} read · back to ${instrumentWhen(Date.parse(state.readFrom))}`;
}

/** The line. */
const ActivityStatusLine: React.FC<ActivityStatusLineProps> = ({ state, shown, older, note }) => {
  const total = state.items.length;
  const counted =
    shown === total ? eventsText(total) : `${shown.toLocaleString()} of ${eventsText(total)}`;
  return (
    <div className="flex flex-wrap items-center gap-x-(--sp-inline) text-xs text-neutral-700">
      <p data-testid="activity-status-line" className="font-medium">
        {lineFor(state, counted)}
      </p>
      {state.next !== null && state.reading === null && (
        <ReadMorePress older={older} variant="link" />
      )}
      {note && <p>{note}</p>}
      <p role="status" className="sr-only">
        {lineFor(state, eventsText(total))}
      </p>
    </div>
  );
};

export default ActivityStatusLine;
