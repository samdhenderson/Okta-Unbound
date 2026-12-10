/**
 * @module sidepanel/components/entityActivity/useActivityPaneView
 * @description What an Activity pane draws from a finished read: the filters over it, the
 * entries they leave folded and grouped by day, the event the sheet shows, the pane's shared
 * focus, and the keys the pane owns (`/` for search, Escape for the sheet).
 *
 * @remarks
 * - The pane is presentational over this. Only the kind is asked of Okta (`onCategoryChange`);
 *   every other filter narrows the events already read.
 * - Everything the filters let through is folded, then revealed by entry, so a fold's members
 *   never depend on how far the reader has scrolled.
 * - The histogram is fed every filter but its own window, so its bars and kind toggles agree
 *   with the list and the range it sets does not erase the bars it is set on.
 * - `/` is heard on the pane, never the document, and only outside a text field.
 * - A kind pressed on the histogram narrows what is already read (`pressedKind`); it starts no
 *   read, and the other pills stay. The filter bar's kind control still reads Okta.
 * - *Show N more* moves focus to the first row it drew and announces the count, so the press
 *   going away loses no focus.
 * - An open event the filters then hide closes its sheet, focus back on the list.
 *
 * @see docs/activity.md
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { groupByDay } from '../../activity/activityItems';
import { revealEntries, toChangeEntries } from '../../activity/digest/changes';
import { applyFilters, dayWindow } from '../../activity/activityFilterModel';
import type { ActivityKind, ActivityViewpoint } from '../../activity/activitySentences';
import type { ActivityPivot } from '../../activity/activityScope';
import type { ActivityRangePreset } from '../../activity/activityWindow';
import type { ViewSurface } from '../../activity/savedViewStore';
import type { ActivityFocusValue, OlderEvents } from './ActivityFocus';
import type { EntityActivityState } from './useEntityActivity';
import { ACTIVITY_REVEAL_ROWS, useActivityFilters } from './useActivityFilters';
import { useActivityFocusValue } from './useActivityFocusValue';
import { useActivityOpenEvent } from './useActivityOpenEvent';

/** What {@link useActivityPaneView} needs from the pane. */
export interface ActivityPaneViewOptions {
  state: EntityActivityState;
  viewpoint: ActivityViewpoint;
  hideActor: boolean;
  surface: ViewSurface;
  oktaOrigin: string | null;
  isActive: boolean;
  preset?: ActivityRangePreset;
  onPresetChange?: (preset: ActivityRangePreset) => void;
  onCategoryChange: (category: ActivityKind | null) => void;
  onReadMore: () => void;
  /** Told when last-used filters have been restored, so the read can wait for them. */
  onFiltersReady?: (ready: boolean) => void;
  onPivot?: (pivot: ActivityPivot) => void;
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
  /** The histogram is drawn: its items and the pointed row's time are kept. */
  histogram: boolean;
  /** The list's container: where the focus value finds the current row. */
  list: RefObject<HTMLDivElement | null>;
}

/** Whether a key came from somewhere the reader is typing. */
function isTyping(target: unknown): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Hold an Activity pane's view of its read. */
export function useActivityPaneView(options: ActivityPaneViewOptions) {
  const {
    state,
    viewpoint,
    hideActor,
    surface,
    oktaOrigin,
    isActive,
    preset,
    onPresetChange,
    onCategoryChange,
    onReadMore,
    onFiltersReady,
    onPivot,
    currentPivot,
    histogram,
    list,
  } = options;
  const ready = state.kind === 'ready' ? state : null;
  const items = ready?.items ?? null;
  const complete = ready !== null && ready.next === null;

  const filters = useActivityFilters({
    items,
    fullyRead: complete,
    surface,
    oktaOrigin,
    // A pane whose range is set elsewhere (an exact window) files its filters under 90 days.
    preset: preset ?? '90d',
    onPresetChange,
    onCategoryChange,
    isActive,
  });
  const { visible, setVisible, setWindow } = filters;
  const [pressedKind, setPressedKind] = useState<ActivityKind | null>(null);
  const filtered = useMemo(
    () =>
      pressedKind === null
        ? filters.filtered
        : filters.filtered.filter((item) => item.kind === pressedKind),
    [filters.filtered, pressedKind],
  );
  const { clear: clearFilters, setSearchText } = filters;
  const clear = useCallback(() => {
    setPressedKind(null);
    clearFilters();
    setSearchText('');
  }, [clearFilters, setSearchText]);

  const entries = useMemo(() => toChangeEntries(filtered), [filtered]);
  const days = useMemo(() => groupByDay(revealEntries(entries, visible)), [entries, visible]);
  const older: OlderEvents = {
    available: ready !== null && ready.next !== null,
    reading: (ready?.reading ?? null) !== null,
    failed: ready?.stopped === 'failed',
    onReadMore,
  };

  const open = useActivityOpenEvent(list);

  // *Show N more*: focus the first row drawn (the press may be gone once everything shows) and say so.
  const firstRevealed = useRef<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const revealMore = useCallback(
    (by: number) => {
      const next = entries[visible];
      firstRevealed.current = next ? (next.type === 'story' ? next.id : next.item.id) : null;
      const shown = Math.min(entries.length, visible + by);
      setAnnouncement(`Showing ${shown.toLocaleString()} of ${entries.length.toLocaleString()}`);
      setVisible(visible + by);
    },
    [entries, visible, setVisible],
  );
  useEffect(() => {
    const id = firstRevealed.current;
    if (!id) return;
    firstRevealed.current = null;
    // Matched by comparison, not a selector: ids are Okta-supplied text.
    const row = Array.from(
      list.current?.querySelectorAll<HTMLElement>('li[data-row-id]') ?? [],
    ).find((el) => el.dataset.rowId === id);
    row?.querySelector<HTMLElement>('button')?.focus();
  }, [visible, list]);

  // An open event the filters now hide closes its sheet, as long as it was once in the list.
  const { openId, close } = open;
  const wasListed = useRef(false);
  useEffect(() => {
    if (openId === null) {
      wasListed.current = false;
      return;
    }
    if (filtered.some((item) => item.id === openId)) wasListed.current = true;
    else if (wasListed.current) {
      wasListed.current = false;
      close();
    }
  }, [openId, filtered, close]);
  const focus: ActivityFocusValue = useActivityFocusValue({
    items: items ?? [],
    filtered,
    entries,
    visible,
    reveal: (count) =>
      setVisible(Math.max(visible, Math.ceil(count / ACTIVITY_REVEAL_ROWS) * ACTIVITY_REVEAL_ROWS)),
    onClear: clear,
    onOnlyDay: (at) => setWindow(dayWindow(at)),
    openId: open.openId,
    onOpen: open.onOpen,
    viewpoint,
    hideActor,
    onPivot,
    currentPivot,
    older,
    list,
  });

  const histogramItems = useMemo(
    () => (histogram && items ? applyFilters(items, filters.filters, 'window') : []),
    [histogram, items, filters.filters],
  );
  const [pointedAt, setPointedAt] = useState<number | null>(null);
  const onHover = useCallback(
    (published: string | null) => setPointedAt(published ? Date.parse(published) : null),
    [],
  );

  const searchRef = useRef<HTMLInputElement>(null);
  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape' && openId !== null) {
        event.preventDefault();
        close();
      } else if (
        event.key === '/' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !isTyping(event.target)
      ) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    },
    [openId, close],
  );

  const filtersReady = filters.ready;
  useEffect(() => {
    onFiltersReady?.(filtersReady);
  }, [filtersReady, onFiltersReady]);

  const onKind = useCallback(
    (kind: ActivityKind) => {
      if (filters.filters.kinds.include.includes(kind)) filters.toggle('kind', kind, 'include');
      else setPressedKind((was) => (was === kind ? null : kind));
    },
    [filters],
  );
  const histogramKinds = useMemo(
    () =>
      pressedKind === null
        ? filters.filters.kinds
        : { ...filters.filters.kinds, include: [...filters.filters.kinds.include, pressedKind] },
    [filters.filters.kinds, pressedKind],
  );

  return {
    ready,
    items,
    complete,
    filters,
    filtered,
    clear,
    revealMore,
    announcement,
    onKind,
    histogramKinds,
    entries,
    days,
    older,
    open,
    openItem: openId === null ? null : (focus.itemsById.get(openId) ?? null),
    focus,
    histogramItems,
    pointedAt,
    onHover,
    searchRef,
    onKeyDown,
  };
}
