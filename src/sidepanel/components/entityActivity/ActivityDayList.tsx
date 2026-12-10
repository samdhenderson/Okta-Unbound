/**
 * @module sidepanel/components/entityActivity/ActivityDayList
 * @description An Activity list: one block per local day, newest first, under sticky day
 * headings, each holding its events and folds as rows.
 *
 * @remarks
 * - Owns which folds are open and how many members each shows (ten at a time, refused first), so
 *   revealing more rows or reading an older page never closes one. Which event is opened is the
 *   pane's (`openId`): a press calls `onOpen`, and its sheet shows the event.
 * - The rows are one tab stop with roving focus (`useRovingList`). A day heading is a plain
 *   heading, not a landmark. *Show N more* moves focus to the first row it adds and says how many
 *   events now show.
 * - While an event is open, the arrow keys step through the rows and `onFollow` carries the sheet
 *   with them. `onOrder` reports the event each row opens, in order, for the sheet's own steps; the
 *   opened row is kept in view above the docked sheet.
 * - Inside a pane with a picture (`ActivityFocus`), a row holding the picture's selection is
 *   current, and a row under the pointer or focus rings its stop. The readout under the
 *   picture (`headings` off) follows none of that.
 *
 * @see docs/activity.md
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../shared';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { formatDay } from '../../../shared/utils/dateFormat';
import { localDayKey, type ActivityDay, type ActivityEntry } from '../../activity/activityItems';
import { foldSummary, type FoldSummary } from '../../activity/digest/foldHeadline';
import { sentenceText, type ActivityViewpoint } from '../../activity/activitySentences';
import ActivityEntryRow from './ActivityEntryRow';
import { DOCKED_ROW_SCROLL_MARGIN } from './ActivityDetailSheet';
import { useActivityFocus } from './ActivityFocus';
import { rowOf, useRovingList, type RovingRow } from './useRovingList';

/** Members a fold shows at first, and how many each *Show N more* adds. */
export const FOLD_STEP = 10;

const BANDS = 'var(--header-h,0px)+var(--strip-h,0px)+var(--filter-bar-h,0px)';
/** Sticky day heading: under the page header, the docked strip and the filter bar. */
const DAY_TOP = 'top-[calc(var(--header-h,0px)+var(--strip-h,0px)+var(--filter-bar-h,0px))]';
/** A row's scroll margin: the bands, the day heading (24px) and the rung gap. */
const ROW_MARGIN = `scroll-mt-[calc(${BANDS}+1.5rem+var(--sp-rung))]`;

/** Props for {@link ActivityDayList}. */
export interface ActivityDayListProps {
  days: ActivityDay[];
  viewpoint: ActivityViewpoint;
  hideActor?: boolean;
  /** The event the sheet shows: its row is marked. */
  openId?: string | null;
  /** A press on a row: open this event (a fold opens its lead). The caller toggles. */
  onOpen?: (itemId: string) => void;
  /** An arrow key moved to a row while an event is open: show that row's event. */
  onFollow?: (itemId: string) => void;
  /** The event each drawn row opens, in order, when it changes. */
  onOrder?: (order: readonly string[]) => void;
  /** A sheet is docked under the list: rows keep clear of it when scrolled to. */
  docked?: boolean;
  onHover?: (published: string | null) => void;
  /**
   * The pane's own list: day headings, and rows that follow the picture's selection. A cluster's
   * readout under the picture draws one block with neither.
   */
  headings?: boolean;
}

/** `Today`, `Yesterday`, else `Thu, Dec 3`. */
function dayLabel(published: string): string {
  const key = localDayKey(published);
  const now = new Date();
  if (key === localDayKey(now.toISOString())) return 'Today';
  now.setDate(now.getDate() - 1);
  return key === localDayKey(now.toISOString()) ? 'Yesterday' : formatDay(published);
}

const entryId = (entry: ActivityEntry) => (entry.type === 'story' ? entry.id : entry.item.id);

/** The days, newest first. */
const ActivityDayList: React.FC<ActivityDayListProps> = ({
  days,
  viewpoint,
  hideActor,
  openId = null,
  onOpen,
  onFollow,
  onOrder,
  docked = false,
  onHover,
  headings = true,
}) => {
  const paneFocus = useActivityFocus();
  const focus = headings ? paneFocus : null;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [shown, setShown] = useState<ReadonlyMap<string, number>>(() => new Map());
  const reduced = useReducedMotion();
  const [announcement, setAnnouncement] = useState('');
  const pendingFocus = useRef<string | null>(null);

  const summaries = useMemo(() => {
    const map = new Map<string, FoldSummary>();
    for (const day of days) {
      for (const entry of day.entries) {
        if (entry.type === 'story') map.set(entry.id, foldSummary(entry, viewpoint));
      }
    }
    return map;
  }, [days, viewpoint]);

  /** Each member event's fold and place, so opening it can open the fold around it. */
  const memberPlace = useMemo(() => {
    const map = new Map<string, { fold: string; index: number }>();
    for (const [fold, summary] of summaries) {
      summary.members.forEach((item, index) => map.set(item.id, { fold, index }));
    }
    return map;
  }, [summaries]);

  const rows = useMemo<RovingRow[]>(() => {
    const out: RovingRow[] = [];
    for (const day of days) {
      for (const entry of day.entries) {
        const id = entryId(entry);
        if (entry.type === 'event') {
          out.push({ id, kind: 'event' });
          continue;
        }
        const isOpen = open.has(id);
        out.push({ id, kind: 'fold', open: isOpen });
        if (!isOpen) continue;
        const members = summaries.get(id)?.members ?? [];
        for (const item of members.slice(0, shown.get(id) ?? FOLD_STEP)) {
          out.push({ id: `${id}/${item.id}`, kind: 'member', parent: id });
        }
      }
    }
    return out;
  }, [days, open, shown, summaries]);

  const setFold = useCallback((id: string, on: boolean) => {
    setOpen((prev) => {
      if (prev.has(id) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const toggle = useCallback(
    (id: string) =>
      setOpen((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );
  const onExpand = useCallback((id: string) => setFold(id, true), [setFold]);
  const onCollapse = useCallback((id: string) => setFold(id, false), [setFold]);
  /** The event each row opens: a fold's lead event, an event or member its own. */
  const targetOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of rows) {
      const id = row.kind === 'member' ? row.id.slice((row.parent?.length ?? 0) + 1) : row.id;
      map.set(
        row.id,
        row.kind === 'fold' ? (summaries.get(row.id)?.headline.leadItem.id ?? id) : id,
      );
    }
    return map;
  }, [rows, summaries]);

  /** Rows in order, as the events they open: an event shows once, at its first row. */
  const order = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const row of rows) {
      const target = targetOf.get(row.id);
      if (target !== undefined && !seen.has(target)) {
        seen.add(target);
        out.push(target);
      }
    }
    return out;
  }, [rows, targetOf]);
  useEffect(() => {
    onOrder?.(order);
  }, [order, onOrder]);

  const onMove = useCallback(
    (rowId: string) => {
      const target = targetOf.get(rowId);
      if (openId !== null && target !== undefined && target !== openId) onFollow?.(target);
    },
    [openId, targetOf, onFollow],
  );
  const { container, cursorId, onKeyDown, onFocus, focusRow, setCursor } = useRovingList({
    rows,
    onExpand,
    onCollapse,
    onMove,
  });

  // The opened event's row becomes the cursor and stays in view above the docked sheet.
  useEffect(() => {
    if (openId === null) return;
    const rowId = rows.find((row) => row.kind !== 'fold' && targetOf.get(row.id) === openId)?.id;
    if (!rowId) return;
    setCursor(rowId);
    rowOf(container.current, rowId)?.scrollIntoView?.({
      block: 'nearest',
      behavior: reduced ? 'auto' : 'smooth',
    });
    // Only a new event moves the cursor; the rows around it changing must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  const press = useCallback(
    (itemId: string) => {
      const place = memberPlace.get(itemId);
      if (place) {
        // An event inside a fold: open the fold, with enough members to include it.
        setFold(place.fold, true);
        setShown((prev) => {
          const have = prev.get(place.fold) ?? FOLD_STEP;
          if (place.index < have) return prev;
          return new Map(prev).set(
            place.fold,
            Math.ceil((place.index + 1) / FOLD_STEP) * FOLD_STEP,
          );
        });
      }
      onOpen?.(itemId);
    },
    [memberPlace, setFold, onOpen],
  );

  const showMore = (foldId: string) => {
    const summary = summaries.get(foldId);
    if (!summary) return;
    const have = shown.get(foldId) ?? FOLD_STEP;
    const next = Math.min(summary.members.length, have + FOLD_STEP);
    pendingFocus.current = `${foldId}/${summary.members[have].id}`;
    setShown((prev) => new Map(prev).set(foldId, next));
    setAnnouncement(
      `Showing ${next.toLocaleString()} of ${summary.members.length.toLocaleString()} events in ${sentenceText(summary.headline.sentence)}`,
    );
  };
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = null;
    setCursor(id);
    focusRow(id);
  }, [shown, focusRow, setCursor]);

  const rowFor = (entry: ActivityEntry, member?: { fold: string }) => {
    const id = entryId(entry);
    const rowId = member ? `${member.fold}/${id}` : id;
    const ids = entry.type === 'story' ? entry.items.map((item) => item.id) : [id];
    const drawn = focus !== null && ids.some((itemId) => focus.drawnIds.has(itemId));
    return (
      <ActivityEntryRow
        key={rowId}
        entry={entry}
        rowId={rowId}
        member={member !== undefined}
        viewpoint={viewpoint}
        summary={summaries.get(id) ?? null}
        hideActor={hideActor || (member ? summaries.get(member.fold)?.sharedActor : false)}
        isExpanded={open.has(id)}
        onToggle={toggle}
        onOpen={press}
        openId={entry.type === 'event' && openId === id ? openId : null}
        tabbable={cursorId === rowId}
        onHover={onHover}
        current={focus !== null && ids.some((itemId) => focus.selectedIds.has(itemId))}
        onPoint={drawn ? focus.point : undefined}
        onSelect={drawn ? focus.requestSelect : undefined}
        className={ROW_MARGIN}
      />
    );
  };

  return (
    <div
      ref={container}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className={`space-y-(--sp-rung) ${docked ? DOCKED_ROW_SCROLL_MARGIN : ''}`}
      data-testid={headings ? 'activity-days' : undefined}
    >
      {days.map((day) => (
        <div key={day.key}>
          {headings && (
            <div
              className={`sticky ${DAY_TOP} z-15 flex h-6 items-center border-b border-neutral-200 bg-neutral-100 px-(--sp-row-x)`}
            >
              <h3 className="text-xs font-semibold text-neutral-700">{dayLabel(day.published)}</h3>
            </div>
          )}
          <ul
            className={`border border-neutral-200 bg-white ${headings ? 'rounded-b-md border-t-0' : 'rounded-md'}`}
          >
            {day.entries.map((entry) => {
              const id = entryId(entry);
              const summary = summaries.get(id);
              const have = shown.get(id) ?? FOLD_STEP;
              return (
                <React.Fragment key={id}>
                  {rowFor(entry)}
                  {entry.type === 'story' &&
                    open.has(id) &&
                    summary?.members.slice(0, have).map((item) => {
                      const memberEntry: ActivityEntry = { type: 'event', item };
                      return (
                        <React.Fragment key={item.id}>
                          {rowFor(memberEntry, { fold: id })}
                        </React.Fragment>
                      );
                    })}
                  {summary && open.has(id) && summary.members.length > have && (
                    <li className="bg-neutral-50 py-1 pl-9">
                      <Button variant="ghost" size="sm" onClick={() => showMore(id)}>
                        {`Show ${Math.min(FOLD_STEP, summary.members.length - have).toLocaleString()} more`}
                      </Button>
                    </li>
                  )}
                </React.Fragment>
              );
            })}
          </ul>
        </div>
      ))}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
};

export default ActivityDayList;
