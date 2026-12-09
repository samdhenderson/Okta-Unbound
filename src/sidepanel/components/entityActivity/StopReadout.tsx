/**
 * @module sidepanel/components/entityActivity/StopReadout
 * @description What the Activity picture has selected, read in place under the
 * plot: the stop's events drawn with the list's own row, so the two cannot
 * disagree, and the links that carry it to the list.
 *
 * @remarks
 * - Four forms. **One event** is one `ActivityEntryRow`; its header opens its facts.
 * - **A cluster** has a heading (`12 changes, Thu, Dec 3, 09:02 AM to 09:03 AM`), then its
 *   events folded by the list's own rule (`toChangeEntries`), the first eight, then *Show N
 *   more* (events already held, never a read). One opens at a time. Any stop whose events fold
 *   to more than eight rows says so the same way, so nothing it holds is left off unsaid.
 * - **Facts the list does not hold** (a check-in stretch, an app's sign-ins) show the view's
 *   own row (`describe`), or each mark's words. They carry no list links, rather than links
 *   shown disabled.
 * - **Free time** is no stop selected: it says nothing was marked at that moment and offers
 *   the nearest stop either side, each named by its lane and time. Inside the unread part of
 *   the window it states that instead, beside the pane's own *Read 3 more pages*.
 * - Escape anywhere inside returns focus to the plot with the selection kept.
 *
 * @see docs/activity.md
 */
import React, { useMemo, useState } from 'react';
import { Button, ListRow } from '../shared';
import { formatTime } from '../../../shared/utils/dateFormat';
import { toChangeEntries } from '../../activity/digest/changes';
import { entryHead, type ActivityItem } from '../../activity/activityItems';
import { instrumentWhen, type InstrumentLane } from '../../activity/instrument';
import {
  stopLabel,
  stopsAround,
  stopWhen,
  type InstrumentStop,
} from '../../activity/instrumentStops';
import ActivityEntryRow from './ActivityEntryRow';
import { useActivityFocus } from './ActivityFocus';
import ReadMorePress from './ReadMorePress';

/** Members of a cluster drawn before *Show N more*. */
const MEMBERS_SHOWN = 8;

/** Props for {@link StopReadout}. */
export interface StopReadoutProps {
  /** The selected stop, or `null` in free time. */
  stop: InstrumentStop | null;
  /** Every stop, in keyboard order, for free time's nearest offers. */
  stops: readonly InstrumentStop[];
  lanes: readonly InstrumentLane[];
  /** The playhead. */
  at: number;
  /** Before this nothing was read (epoch ms); `null` when the window was read whole. */
  unreadBefore: number | null;
  /** Select a stop (a free-time offer). */
  onSelect: (stop: InstrumentStop) => void;
  /** The view's own row for a stop the list does not hold; `null` to use the marks' words. */
  describe?: (stop: InstrumentStop) => React.ReactNode;
  /** Context the view adds under the stop: the apps a group grants today. */
  context?: (stop: InstrumentStop) => React.ReactNode;
}

/** A mark's words as a row, for a stop the list does not hold. */
const MarkRows: React.FC<{ stop: InstrumentStop }> = ({ stop }) => (
  <ul className="space-y-1">
    {[...stop.marks].reverse().map((mark) => (
      <ListRow key={mark.key} as="li" density="row">
        <div className="flex items-start gap-(--sp-inline) text-sm text-neutral-900">
          <span className="min-w-0 flex-1 break-words">{mark.label}</span>
          <span className="shrink-0 text-xs text-neutral-600 tabular-nums">
            {mark.kind === 'span'
              ? `${formatTime(mark.from)} to ${formatTime(mark.to)}`
              : formatTime(mark.at)}
          </span>
        </div>
      </ListRow>
    ))}
  </ul>
);

/** The list links: Show in list, or why it cannot, and Only this day. */
const ListLinks: React.FC<{ stop: InstrumentStop }> = ({ stop }) => {
  const focus = useActivityFocus();
  if (!focus) return null;
  const place = focus.listPlace(stop.itemIds);
  if (place === 'absent') return null;
  return (
    <div className="flex flex-wrap items-center gap-x-(--sp-field) gap-y-1 text-xs">
      {place === 'shown' ? (
        <Button variant="link" size="sm" onClick={() => focus.showInList(stop.itemIds)}>
          Show in list
        </Button>
      ) : (
        <>
          <span className="text-neutral-600">Hidden by the filters</span>
          <Button variant="link" size="sm" onClick={focus.clearFilters}>
            Clear filters
          </Button>
        </>
      )}
      <Button variant="link" size="sm" onClick={() => focus.onlyDay(stop.at)}>
        Only this day in the list
      </Button>
    </div>
  );
};

/** A stop's events with the list's own rows, one open at a time. */
const EventRows: React.FC<{ itemIds: readonly string[] }> = ({ itemIds }) => {
  const focus = useActivityFocus();
  const itemsById = focus?.itemsById;
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(MEMBERS_SHOWN);
  // Memoised on the stop's ids: the fold runs once per stop, not on every render.
  const entries = useMemo(
    () =>
      toChangeEntries(
        itemIds
          .map((id) => itemsById?.get(id))
          .filter((item): item is ActivityItem => item !== undefined)
          .sort((a, b) => b.published.localeCompare(a.published)),
      ),
    [itemIds, itemsById],
  );
  return (
    <ul className="space-y-1">
      {entries.slice(0, shown).map((entry) => {
        const id = entry.type === 'story' ? entry.id : entryHead(entry).id;
        return (
          <ActivityEntryRow
            key={id}
            entry={entry}
            viewpoint={focus?.viewpoint ?? 'user'}
            hideActor={focus?.hideActor}
            onPivot={focus?.onPivot}
            currentPivot={focus?.currentPivot}
            isExpanded={open === id}
            onToggle={(next) => setOpen((was) => (was === next ? null : next))}
          />
        );
      })}
      {entries.length > shown && (
        <li>
          <Button variant="ghost" size="sm" onClick={() => setShown(entries.length)}>
            {`Show ${(entries.length - shown).toLocaleString()} more`}
          </Button>
        </li>
      )}
    </ul>
  );
};

/** Free time: nothing selected. States what is under the playhead and offers both neighbours. */
const FreeTime: React.FC<Omit<StopReadoutProps, 'stop' | 'describe' | 'context'>> = ({
  stops,
  lanes,
  at,
  unreadBefore,
  onSelect,
}) => {
  const focus = useActivityFocus();
  if (unreadBefore !== null && at < unreadBefore) {
    const older = focus?.older;
    return (
      <div className="space-y-1">
        <p className="text-sm text-neutral-800">
          {`Events before ${instrumentWhen(unreadBefore)} were not read.`}
        </p>
        {older && <ReadMorePress older={older} />}
      </div>
    );
  }
  const holding = stops.filter(
    (stop) => stop.marks[0].kind === 'span' && stop.from <= at && at <= stop.to,
  );
  const { before, after } = stopsAround(stops, at);
  return (
    <div className="space-y-1">
      {holding.length > 0 ? (
        <ul className="text-sm text-neutral-800">
          {holding.map((stop) => (
            <li key={stop.key}>{`At ${instrumentWhen(at)}, ${stopLabel(stop, lanes)}`}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-800">{`Nothing is marked at ${instrumentWhen(at)}.`}</p>
      )}
      {(before || after) && (
        <div className="flex flex-wrap gap-(--sp-inline)">
          {before && (
            <Button variant="secondary" size="sm" onClick={() => onSelect(before)}>
              {`← ${before.laneLabel}, ${stopWhen(before)}`}
            </Button>
          )}
          {after && (
            <Button variant="secondary" size="sm" onClick={() => onSelect(after)}>
              {`${after.laneLabel}, ${stopWhen(after)} →`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

/** The readout. */
const StopReadout: React.FC<StopReadoutProps> = ({ stop, describe, context, ...rest }) => {
  const focus = useActivityFocus();
  if (!stop) return <FreeTime {...rest} />;
  const items = stop.itemIds
    .map((id) => focus?.itemsById.get(id))
    .filter((item): item is ActivityItem => item !== undefined)
    .sort((a, b) => b.published.localeCompare(a.published));
  const cluster = stop.marks.length > 1;
  const [one, many] = rest.lanes[stop.laneIndex]?.noun ?? ['change', 'changes'];
  const n = items.length > 0 ? items.length : stop.marks.length;
  return (
    <div className="space-y-(--sp-inline)">
      {cluster && (
        <div>
          <p className="text-sm font-semibold text-neutral-900">
            {`${n.toLocaleString()} ${n === 1 ? one : many}, ${stopWhen(stop)}`}
          </p>
          <p className="text-xs text-neutral-600">{stop.laneLabel}</p>
        </div>
      )}
      {items.length > 0 ? (
        <EventRows key={stop.key} itemIds={stop.itemIds} />
      ) : (
        (describe?.(stop) ?? <MarkRows stop={stop} />)
      )}
      {context?.(stop)}
      <ListLinks stop={stop} />
    </div>
  );
};

export default StopReadout;
