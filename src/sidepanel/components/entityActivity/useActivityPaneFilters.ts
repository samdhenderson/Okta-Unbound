/**
 * @module sidepanel/components/entityActivity/useActivityPaneFilters
 * @description An Activity pane's filters, split by what they do: the
 * **category** (kind) is part of the read — choosing one reads again, asking
 * Okta for that kind alone — and who acted, *Failed only* and the brushed
 * window narrow what was read, with no read.
 *
 * Holds the narrowing filters and how many rows the list draws, and works out
 * what the controls offer: the kinds seen in a read of every kind (latched, so
 * choosing one still offers the others), and pill counts only once the window
 * is read to its start (`docs/claims.md`, a page is not a total).
 */
import { useMemo, useState } from 'react';
import { countBy, type ActivityItem } from '../../activity/activityItems';
import { actorGroupOf } from '../../activity/actorAttribution';
import { applyFilters, NO_FILTERS, type ActivityFilterState } from '../../activity/activityFilters';
import type { ActivityKind } from '../../activity/activitySentences';

/** How many more events one press of *Show N more* draws. */
export const ACTIVITY_REVEAL_STEP = 50;

/** Options for {@link useActivityPaneFilters}. */
export interface ActivityPaneFiltersOptions {
  /** Every event read (already in the category), newest first; `null` before a read. */
  items: readonly ActivityItem[] | null;
  /** The window was read to its start. */
  complete: boolean;
  /** The kind read; `null` for every kind. */
  category: ActivityKind | null;
  /** Read a kind instead (a new read). */
  onCategoryChange: (category: ActivityKind | null) => void;
}

/**
 * Hold a pane's filters.
 *
 * @param options - See {@link ActivityPaneFiltersOptions}.
 */
export function useActivityPaneFilters({
  items,
  complete,
  category,
  onCategoryChange,
}: ActivityPaneFiltersOptions) {
  const [narrowing, setNarrowing] = useState<ActivityFilterState>(NO_FILTERS);
  const [visible, setVisible] = useState(ACTIVITY_REVEAL_STEP);
  const [seen, setSeen] = useState<ReadonlySet<ActivityKind>>(() => new Set());

  const filters = useMemo(() => ({ ...narrowing, kind: category }), [narrowing, category]);
  const filtered = useMemo(() => (items ? applyFilters(items, filters) : []), [items, filters]);
  const present = useMemo(() => new Set((items ?? []).map((item) => item.kind)), [items]);
  // A read of every kind shows which kinds exist; a category read keeps offering them.
  if (category === null && [...present].some((kind) => !seen.has(kind)))
    setSeen(new Set([...seen, ...present]));
  const presentKinds = useMemo(
    () => (category === null ? present : new Set([...seen, category])),
    [category, present, seen],
  );
  const kindCounts = useMemo(
    () => (items && complete && category === null ? countBy(items, (item) => item.kind) : null),
    [items, complete, category],
  );
  const actorCounts = useMemo(
    () =>
      items && complete
        ? countBy(items, (item) => actorGroupOf(item.attribution.actorClass))
        : null,
    [items, complete],
  );

  /** Apply filters from a control: a new kind reads again, the rest narrow. */
  const changeFilters = (next: ActivityFilterState) => {
    if (next.kind !== category) onCategoryChange(next.kind);
    setNarrowing({ ...next, kind: null });
    setVisible(ACTIVITY_REVEAL_STEP);
  };
  /** Narrow only: the category stays as read (the readout's *Clear filters*, *Only this day*). */
  const narrow = (next: ActivityFilterState) => changeFilters({ ...next, kind: category });

  return {
    filters,
    filtered,
    presentKinds,
    kindCounts,
    actorCounts,
    changeFilters,
    narrow,
    /** Drop the narrowing filters, keeping the category (a new range). */
    resetNarrowing: () => setNarrowing(NO_FILTERS),
    visible,
    setVisible,
  };
}
