/**
 * @module sidepanel/components/entityActivity/ActivityStatusLine
 * @description The one line above an Activity list that says what was read: how many events,
 * how far back the read reaches, and the press that reads further.
 *
 * @remarks
 * - Complete: `1,204 events since Dec 2`. Reading: `1,000 events · reading page 2`; with
 *   nothing landed yet, only `Reading page 1` (zero is an answer, not a placeholder).
 *   Stopped short: `3,000 events read · back to Dec 6, 09:02`, then *Read 3 more pages*. While
 *   older events remain it states how far back, and no count is a total (`docs/claims.md`).
 * - Filters turn the count into `12 of 3,000 events`; the reach is kept.
 * - The line is what the eye reads (hidden from assistive tech). One screen-reader status,
 *   always mounted, speaks the read's own count after each page and ignores a filter, so typing
 *   in the search field announces nothing.
 * - The press that reads further is here only when the list's foot is far off (`offersRead`:
 *   rows still hidden behind *Show N more*); otherwise the foot offers it, never both.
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
  /** Offer *Read 3 more pages* here, when the list's foot is not in view. Defaults to `false`. */
  offersRead?: boolean;
}

/** The page being read, or `null` when no walk is running. */
function readingPage(state: ActivityStatusLineProps['state']): number | null {
  const { reading } = state;
  return reading ? Math.min(reading.pages + 1, reading.maxPages) : null;
}

/** The line for a count: complete, reading, or stopped short of the window's start. */
function lineFor(state: ActivityStatusLineProps['state'], count: string): string {
  const page = readingPage(state);
  if (state.next === null) return `${count} since ${formatDateShort(state.window.since)}`;
  if (page !== null) return `${count} · reading page ${page}`;
  return `${count} read · back to ${instrumentWhen(Date.parse(state.readFrom))}`;
}

/** The line. */
const ActivityStatusLine: React.FC<ActivityStatusLineProps> = ({
  state,
  shown,
  older,
  note,
  offersRead = false,
}) => {
  const total = state.items.length;
  const page = readingPage(state);
  // Nothing landed and nothing is reading: the pane's empty state speaks, not this line.
  const quiet = total === 0 && page === null;
  const unlanded = total === 0 && page !== null;
  const counted =
    shown === total ? eventsText(total) : `${shown.toLocaleString()} of ${eventsText(total)}`;
  const visible = unlanded ? `Reading page ${page}` : lineFor(state, counted);
  const announced = unlanded ? `Reading page ${page}` : lineFor(state, eventsText(total));
  return (
    <div className="flex flex-wrap items-center gap-x-(--sp-inline) text-xs text-neutral-700">
      {!quiet && (
        <p data-testid="activity-status-line" aria-hidden="true" className="font-medium">
          {visible}
        </p>
      )}
      {!quiet && offersRead && state.next !== null && state.reading === null && (
        <ReadMorePress older={older} variant="link" />
      )}
      {!quiet && note && <p>{note}</p>}
      <p role="status" className="sr-only">
        {quiet ? '' : announced}
      </p>
    </div>
  );
};

export default ActivityStatusLine;
