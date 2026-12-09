/**
 * @module sidepanel/components/entityActivity/ActivityDayList
 * @description An Activity list: one block per local day, newest first, under sticky day
 * headings, each holding its events and folds as rows.
 *
 * @remarks
 * - Owns which folds are open, how many members each shows (ten at a time, refused first), and
 *   which event is opened, by id, so revealing more rows or reading an older page never closes one.
 * - The rows are one tab stop with roving focus (`useRovingList`). A day heading is a plain
 *   heading, not a landmark. *Show N more* moves focus to the first row it adds and says how many
 *   events now show.
 * - Opening an event calls the pane's selection and, until the detail sheet takes over, shows the
 *   event's facts under its row.
 * - Inside a pane with a picture (`ActivityFocus`), a row holding the picture's selection is
 *   current, and a row under the pointer or focus rings its stop. The readout under the
 *   picture (`headings` off) follows none of that.
 *
 * @see docs/activity.md
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../shared';
import { formatDay } from '../../../shared/utils/dateFormat';
import { localDayKey, type ActivityDay, type ActivityEntry } from '../../activity/activityItems';
import { foldSummary, type FoldSummary } from '../../activity/digest/foldHeadline';
import { sentenceText, type ActivityViewpoint } from '../../activity/activitySentences';
import type { ActivityPivot } from '../../activity/activityScope';
import ActivityEntryRow from './ActivityEntryRow';
import ActivityEventFacts from './ActivityEventFacts';
import { useActivityFocus } from './ActivityFocus';
import { useRovingList, type RovingRow } from './useRovingList';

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
  onPivot?: (pivot: ActivityPivot) => void;
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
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
  onPivot,
  currentPivot,
  onHover,
  headings = true,
}) => {
  const paneFocus = useActivityFocus();
  const focus = headings ? paneFocus : null;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [shown, setShown] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [openId, setOpenId] = useState<string | null>(null);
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
  const { container, cursorId, onKeyDown, onFocus, focusRow, setCursor } = useRovingList({
    rows,
    onExpand,
    onCollapse,
  });

  const onOpen = useCallback(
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
      setOpenId((was) => (was === itemId ? null : itemId));
    },
    [memberPlace, setFold],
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
        onOpen={onOpen}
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

  const factsFor = (entry: ActivityEntry) => {
    if (entry.type !== 'event' || openId !== entry.item.id) return null;
    const ids = [entry.item.id];
    const drawn = focus !== null && ids.some((itemId) => focus.drawnIds.has(itemId));
    return (
      <li key={`${entry.item.id}-facts`} className="border-t border-neutral-200 bg-neutral-50">
        {focus !== null && drawn && (
          <div className="px-(--sp-row-x) pt-(--sp-row-y)">
            <Button
              variant="link"
              size="sm"
              onClick={() => {
                focus.requestSelect(ids);
                focus.showOnPicture();
              }}
            >
              Show on picture
            </Button>
          </div>
        )}
        <ActivityEventFacts item={entry.item} onPivot={onPivot} currentPivot={currentPivot} />
      </li>
    );
  };

  return (
    <div
      ref={container}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className="space-y-(--sp-rung)"
      data-testid={headings ? 'activity-days' : undefined}
    >
      {days.map((day) => (
        <div key={day.key}>
          {headings && (
            <div
              className={`sticky ${DAY_TOP} z-20 flex h-6 items-center border-b border-neutral-200 bg-neutral-100 px-(--sp-row-x)`}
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
                  {factsFor(entry)}
                  {entry.type === 'story' &&
                    open.has(id) &&
                    summary?.members.slice(0, have).map((item) => {
                      const memberEntry: ActivityEntry = { type: 'event', item };
                      return (
                        <React.Fragment key={item.id}>
                          {rowFor(memberEntry, { fold: id })}
                          {factsFor(memberEntry)}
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
