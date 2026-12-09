/**
 * @module sidepanel/components/entityActivity/useActivityFilters
 * @description An Activity pane's filter state over the filter model: the filters in force, the
 * debounced search, the facets and the events that pass, the view pills, and the last filters
 * used (restored on open, written on change), per org.
 *
 * @remarks
 * - Only {@link categoryOf} is asked of Okta: when it changes, `onCategoryChange` is called and
 *   the pane reads again. Every other filter narrows the events already read.
 * - The search field's text is held here and committed to the model {@link SEARCH_DEBOUNCE_MS}
 *   after the last keystroke. It is never stored.
 * - Last used holds enums and the range only (`savedViewStore`). It is restored once per org and
 *   surface, and nothing is written until then, so opening a pane never overwrites it.
 *
 * @see docs/activity.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  NO_FILTERS,
  activeFilterCount,
  applyFilters,
  categoryOf,
  type ActivityFilters,
  type FacetKey,
  type TimeWindowFilter,
} from '../../activity/activityFilterModel';
import { deriveFacets, type Facet } from '../../activity/activityFacets';
import type { ActivityItem } from '../../activity/activityItems';
import type { ActivityKind } from '../../activity/activitySentences';
import type { ActivityRangePreset } from '../../activity/activityWindow';
import {
  toStoredFilters,
  type SaveRefusal,
  type SavedView,
  type ViewSurface,
} from '../../activity/savedViewStore';
import {
  BUILT_IN_FILTERS,
  BUILT_IN_VIEWS,
  hasStorable,
  makeLabelOf,
  onlyFacet,
  sameStored,
  toggleFacet,
  viewNameOf,
  filtersOfStored,
  type BuiltInViewId,
  type LabelOf,
} from './activityFilterEdits';
import { useSavedViews } from './useSavedViews';
import type { ViewPillsProps } from './ViewPills';

/** How many more entries one press of *Show N more* draws. */
export const ACTIVITY_REVEAL_ROWS = 50;

/** How long after the last keystroke the search reaches the filters. */
export const SEARCH_DEBOUNCE_MS = 150;

/** Options for {@link useActivityFilters}. */
export interface UseActivityFiltersOptions {
  /** Every event read, newest first; `null` before a read. */
  items: readonly ActivityItem[] | null;
  /** The window was read to its start: facet counts are stated only then. */
  fullyRead: boolean;
  surface: ViewSurface;
  /** The org's origin: views and last used are filed under it. `null` stores nothing. */
  oktaOrigin: string | null;
  /** The range in force. */
  preset: ActivityRangePreset;
  /** Set the range: a restored or applied view carries one. */
  onPresetChange?: (preset: ActivityRangePreset) => void;
  /** The kind Okta is asked for changed (`null`: every kind). Read again. */
  onCategoryChange: (category: ActivityKind | null) => void;
  /** The pane is on screen. Hidden, nothing is read from or written to storage. Defaults to `true`. */
  isActive?: boolean;
}

/** What {@link useActivityFilters} exposes. */
export interface UseActivityFiltersResult {
  filters: ActivityFilters;
  /** The events that pass every filter. */
  filtered: ActivityItem[];
  facets: Facet[];
  labelOf: LabelOf;
  /** The filter toggle's count. */
  activeCount: number;
  /** What the search field shows; `filters.search` follows after the debounce. */
  searchText: string;
  setSearchText: (text: string) => void;
  /** Replace the filters (chips, panel). The search is kept; a changed kind reads again. */
  setFilters: (next: ActivityFilters) => void;
  /** Press a value: add it on that side, or take it off if already there. */
  toggle: (key: FacetKey, value: string, side: 'include' | 'exclude') => void;
  /** *Only this* and *Exclude*: set it, never toggle it off. For the row and the sheet. */
  only: (key: FacetKey, value: string, side: 'include' | 'exclude') => void;
  /** Drop every filter but the search. */
  clear: () => void;
  setWindow: (window: TimeWindowFilter | null) => void;
  /** How many entries the list draws. Back to a page whenever the filters change. */
  visible: number;
  setVisible: (n: number) => void;
  /** Ready for `ViewPills`. */
  views: ViewPillsProps;
  /** Last used has been read (or there is no org): a pane may start its first read. */
  ready: boolean;
}

/** Hold an Activity pane's filters. */
export function useActivityFilters({
  items,
  fullyRead,
  surface,
  oktaOrigin,
  preset,
  onPresetChange,
  onCategoryChange,
  isActive = true,
}: UseActivityFiltersOptions): UseActivityFiltersResult {
  const [base, setBase] = useState<ActivityFilters>(NO_FILTERS);
  const [search, setSearch] = useState('');
  const [searchText, setSearchTextState] = useState('');
  const [visible, setVisible] = useState(ACTIVITY_REVEAL_ROWS);
  const [refusal, setRefusal] = useState<SaveRefusal | null>(null);
  const [restoredFor, setRestoredFor] = useState<string | null>(null);

  const baseRef = useRef(base);
  const callbacks = useRef({ onCategoryChange, onPresetChange });
  useEffect(() => {
    callbacks.current = { onCategoryChange, onPresetChange };
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const saved = useSavedViews({ origin: oktaOrigin, surface, isActive });

  /** Every change of the filters goes through here. */
  const commit = useCallback((next: ActivityFilters) => {
    const prev = baseRef.current;
    const clean = { ...next, search: '' };
    baseRef.current = clean;
    setBase(clean);
    setVisible(ACTIVITY_REVEAL_ROWS);
    setRefusal(null);
    const kind = categoryOf(clean);
    if (kind !== categoryOf(prev)) callbacks.current.onCategoryChange(kind);
  }, []);

  const filters = useMemo(() => ({ ...base, search }), [base, search]);
  const filtered = useMemo(() => (items ? applyFilters(items, filters) : []), [items, filters]);
  const facets = useMemo(
    () => deriveFacets(items ?? [], fullyRead, filters),
    [items, fullyRead, filters],
  );
  const labelOf = useMemo(() => makeLabelOf(facets), [facets]);

  const setSearchText = useCallback((text: string) => {
    setSearchTextState(text);
    if (timer.current !== null) clearTimeout(timer.current);
    if (text === '') {
      timer.current = null;
      setSearch('');
      setVisible(ACTIVITY_REVEAL_ROWS);
      return;
    }
    timer.current = setTimeout(() => {
      setSearch(text);
      setVisible(ACTIVITY_REVEAL_ROWS);
    }, SEARCH_DEBOUNCE_MS);
  }, []);

  const toggle = useCallback(
    (key: FacetKey, value: string, side: 'include' | 'exclude') =>
      commit(toggleFacet(baseRef.current, key, value, side)),
    [commit],
  );
  const only = useCallback(
    (key: FacetKey, value: string, side: 'include' | 'exclude') =>
      commit(onlyFacet(baseRef.current, key, value, side)),
    [commit],
  );
  const clear = useCallback(() => commit(NO_FILTERS), [commit]);
  const setWindow = useCallback(
    (window: TimeWindowFilter | null) => commit({ ...baseRef.current, window }),
    [commit],
  );

  // Last used. The write effect is declared first: in the pass where the read lands it still
  // sees "not restored" and skips, so the empty filters of a fresh pane never overwrite it.
  const restoreKey = oktaOrigin ? `${oktaOrigin}\u0000${surface}` : null;
  const lastWritten = useRef<string | null>(null);
  const restoredRef = useRef<string | null>(null);
  const { setLastUsed } = saved;
  useEffect(() => {
    if (restoredRef.current === null || restoredRef.current !== restoreKey) return;
    const { lens, kinds, outcome, actorClasses } = toStoredFilters(base);
    const key = JSON.stringify([preset, lens, kinds, outcome, actorClasses]);
    if (key === lastWritten.current) return;
    lastWritten.current = key;
    setLastUsed(base, preset);
  }, [base, preset, restoreKey, setLastUsed]);

  const { ready: savedReady, lastUsed } = saved;
  useEffect(() => {
    if (!isActive || !restoreKey || !savedReady || restoredRef.current === restoreKey) return;
    restoredRef.current = restoreKey;
    if (lastUsed) {
      const next = filtersOfStored(lastUsed.filters);
      const { lens, kinds, outcome, actorClasses } = toStoredFilters(next);
      lastWritten.current = JSON.stringify([lastUsed.preset, lens, kinds, outcome, actorClasses]);
      // Restoring what an external store held, once it has been read.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      commit(next);
      if (lastUsed.preset !== preset) callbacks.current.onPresetChange?.(lastUsed.preset);
    } else {
      const { lens, kinds, outcome, actorClasses } = toStoredFilters(baseRef.current);
      lastWritten.current = JSON.stringify([preset, lens, kinds, outcome, actorClasses]);
    }
    setRestoredFor(restoreKey);
  }, [isActive, restoreKey, savedReady, lastUsed, preset, commit]);

  // The pills.
  const activeId = useMemo(() => {
    const builtIn = BUILT_IN_VIEWS.find((v) => sameStored(base, BUILT_IN_FILTERS[v.id]));
    if (builtIn) return builtIn.id;
    return saved.saved.find((v) => v.preset === preset && sameStored(base, v.filters))?.id ?? null;
  }, [base, preset, saved.saved]);

  const onApply = useCallback(
    (view: SavedView | BuiltInViewId) => {
      const id = typeof view === 'string' ? view : view.id;
      if (id === activeId) {
        commit(NO_FILTERS);
        return;
      }
      commit(filtersOfStored(typeof view === 'string' ? BUILT_IN_FILTERS[view] : view.filters));
      if (typeof view !== 'string' && view.preset !== preset) onPresetChange?.(view.preset);
    },
    [activeId, commit, onPresetChange, preset],
  );

  const { save } = saved;
  const onSave = useCallback(() => {
    void save(baseRef.current, preset).then(setRefusal);
  }, [save, preset]);

  const canSave = !!oktaOrigin && activeId === null && hasStorable(base);
  const views = useMemo<ViewPillsProps>(
    () => ({
      builtIns: BUILT_IN_VIEWS,
      saved: saved.saved,
      active: activeId,
      nameOf: (v) => viewNameOf(v, labelOf),
      onApply,
      onSave: canSave ? onSave : undefined,
      onRemove: saved.remove,
      refusal,
    }),
    [saved.saved, saved.remove, activeId, labelOf, onApply, canSave, onSave, refusal],
  );

  return {
    filters,
    filtered,
    facets,
    labelOf,
    activeCount: activeFilterCount(filters),
    searchText,
    setSearchText,
    setFilters: commit,
    toggle,
    only,
    clear,
    setWindow,
    visible,
    setVisible,
    views,
    ready: !restoreKey || restoredFor === restoreKey,
  };
}
