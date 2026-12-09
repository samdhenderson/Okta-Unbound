/**
 * @module sidepanel/components/entityActivity/useActivityFocusValue
 * @description The pane's half of {@link module:sidepanel/components/entityActivity/ActivityFocus}:
 * it holds what the picture selected and drew, what a row points at or asks
 * for, and answers the readout's *Show in list*, *Clear filters*, *Only this
 * day in the list* and *Show on picture*.
 *
 * @remarks
 * - Nothing here scrolls on its own: the list moves only when the reader presses *Show in
 *   list*, and the picture only on *Show on picture*.
 * - Both scrolls honour reduced motion and land below the sticky bands
 *   (`STICKY_SCROLL_MARGIN`).
 *
 * @see docs/activity.md
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { ActivityEntry, ActivityItem } from '../../activity/activityItems';
import type { ActivityViewpoint } from '../../activity/activitySentences';
import type { ActivityPivot } from '../../activity/activityScope';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { ActivityFocusValue, FocusRequest, ListPlace, OlderEvents } from './ActivityFocus';

/** What the hook needs from the pane. */
export interface ActivityFocusOptions {
  /** Every event read. */
  items: readonly ActivityItem[];
  /** What the filters let through, newest first. */
  filtered: readonly ActivityItem[];
  /** The filtered events folded, newest first. */
  entries: readonly ActivityEntry[];
  /** How many entries the list draws. */
  visible: number;
  /** Draw at least this many entries. */
  reveal: (count: number) => void;
  /** Lift every filter. */
  onClear: () => void;
  /** Narrow the list to the local day holding a moment. */
  onOnlyDay: (at: number) => void;
  /** The event the detail sheet shows. */
  openId: string | null;
  /** Show an event in the detail sheet. */
  onOpen: (itemId: string) => void;
  viewpoint: ActivityViewpoint;
  hideActor: boolean;
  onPivot?: (pivot: ActivityPivot) => void;
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
  older: OlderEvents;
  /** The list's container, searched for the current row. */
  list: RefObject<HTMLElement | null>;
}

const NO_IDS: ReadonlySet<string> = new Set();

/** Stable key for a list of ids, so an unchanged selection publishes nothing. */
const same = (a: ReadonlySet<string>, ids: readonly string[]) =>
  a.size === ids.length && ids.every((id) => a.has(id));

/** Build the pane's focus value. */
export function useActivityFocusValue({
  items,
  filtered,
  entries,
  visible,
  reveal,
  onClear,
  onOnlyDay,
  openId,
  onOpen,
  viewpoint,
  hideActor,
  onPivot,
  currentPivot,
  older,
  list,
}: ActivityFocusOptions): ActivityFocusValue {
  const reduced = useReducedMotion();
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(NO_IDS);
  const [drawnIds, setDrawnIds] = useState<ReadonlySet<string>>(NO_IDS);
  const [pointed, setPointed] = useState<readonly string[] | null>(null);
  const [request, setRequest] = useState<FocusRequest | null>(null);
  const [scrollTo, setScrollTo] = useState(0);
  const plot = useRef<HTMLElement | null>(null);

  const publishSelected = useCallback(
    (ids: readonly string[]) => setSelectedIds((was) => (same(was, ids) ? was : new Set(ids))),
    [],
  );
  const publishDrawn = useCallback(
    (ids: readonly string[]) => setDrawnIds((was) => (same(was, ids) ? was : new Set(ids))),
    [],
  );
  const requestSelect = useCallback(
    (itemIds: readonly string[]) => setRequest((was) => ({ itemIds, seq: (was?.seq ?? 0) + 1 })),
    [],
  );
  const registerPlot = useCallback((element: HTMLElement | null) => {
    plot.current = element;
  }, []);

  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  // After a *Show in list* has revealed the row: bring the current row into view.
  useEffect(() => {
    if (scrollTo === 0) return;
    const row = list.current?.querySelector<HTMLElement>('li[aria-current="true"]');
    if (!row) return;
    row.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    row.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [scrollTo, list, reduced]);

  return {
    selectedIds,
    publishSelected,
    drawnIds,
    publishDrawn,
    pointed,
    point: setPointed,
    request,
    requestSelect,
    itemsById,
    viewpoint,
    hideActor,
    onPivot,
    currentPivot,
    listPlace: (itemIds): ListPlace => {
      if (!itemIds.some((id) => itemsById.has(id))) return 'absent';
      const wanted = new Set(itemIds);
      return filtered.some((item) => wanted.has(item.id)) ? 'shown' : 'filtered-out';
    },
    showInList: (itemIds) => {
      const wanted = new Set(itemIds);
      const index = entries.findIndex((entry) =>
        entry.type === 'event'
          ? wanted.has(entry.item.id)
          : entry.items.some((i) => wanted.has(i.id)),
      );
      if (index < 0) return;
      if (index >= visible) reveal(index + 1);
      setScrollTo((n) => n + 1);
    },
    clearFilters: onClear,
    onlyDay: onOnlyDay,
    openId,
    open: onOpen,
    registerPlot,
    showOnPicture: () => {
      const element = plot.current;
      if (!element) return;
      // The picture's section carries the scroll margin, so it lands below the bands.
      (element.closest('section') ?? element).scrollIntoView?.({
        block: 'start',
        behavior: reduced ? 'auto' : 'smooth',
      });
      element.focus({ preventScroll: true });
    },
    older,
  };
}
