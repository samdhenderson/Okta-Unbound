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
  const { filtered, visible, setVisible, clear, setWindow } = filters;

  const entries = useMemo(() => toChangeEntries(filtered), [filtered]);
  const days = useMemo(() => groupByDay(revealEntries(entries, visible)), [entries, visible]);
  const older: OlderEvents = {
    available: ready !== null && ready.next !== null,
    reading: (ready?.reading ?? null) !== null,
    failed: ready?.stopped === 'failed',
    onReadMore,
  };

  const open = useActivityOpenEvent(list);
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
  const { openId, close } = open;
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

  return {
    ready,
    items,
    complete,
    filters,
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
