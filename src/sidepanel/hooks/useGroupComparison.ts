/**
 * @module sidepanel/hooks/useGroupComparison
 * @description The Group Detail rung's "compare with another group" state machine. It names the
 * second operand; the comparison rung and `api.compareGroups` do the overlap analysis.
 *
 * @remarks
 * - Owns the picker's open state, its type-ahead and the chosen group, and hands the confirmed
 *   pick to `onConfirm`, which pushes the comparison rung (`groups/compare/GroupComparisonView`).
 * - The picker uses {@link useGroupLiveSearch}, not `searchGroups`: only the `expand=stats` live
 *   search returns a `memberCount` for each hit.
 * - The search is gated on the picker being open and the tab being visible, since this rung
 *   stays mounted.
 */
import { useCallback, useState } from 'react';
import { useGroupLiveSearch } from './useGroupLiveSearch';
import type { ReadFailure } from '../../shared/readFailure';
import type { GroupSummary } from '../../shared/types';

/** Options for {@link useGroupComparison}. */
export interface UseGroupComparisonOptions {
  /** The group on screen: the first operand, and never a search hit. */
  group: GroupSummary;
  /** Tab whose scheduler runs the group search and the comparison's member reads. */
  targetTabId: number | null;
  /** `false` while the Groups tab is hidden; suspends the type-ahead. */
  enabled?: boolean;
  /** Called with the confirmed second operand; the caller opens the comparison. */
  onConfirm: (other: GroupSummary) => void;
}

/** Return shape of {@link useGroupComparison}. */
export interface UseGroupComparisonReturn {
  /** Whether the second-operand picker is open. */
  isPicking: boolean;
  /** Open the picker on a clean slate. */
  openPicker: () => void;
  /** Dismiss the picker without comparing. */
  closePicker: () => void;

  /** Controlled type-ahead query. */
  query: string;
  /** Called with the new query on each keystroke. */
  setQuery: (value: string) => void;
  /** Hits, with the group being viewed already removed. */
  results: GroupSummary[];
  /** True while a debounced search is in flight. */
  isSearching: boolean;
  /** Why the last search failed, as a reason code, or `null`. */
  searchFailure: ReadFailure | null;
  /** Run the settled query again (the failed search's Retry). */
  retrySearch: () => void;

  /** The chosen second operand, before confirming. */
  selected: GroupSummary | null;
  /** Choose a hit from the dropdown. */
  select: (hit: GroupSummary) => void;
  /** Clear the chosen group and the query. */
  clearSelected: () => void;
  /** Confirm the pick: closes the picker and hands the pick to `onConfirm`. */
  confirm: () => void;
}

/**
 * Owns the Group Detail rung's group-comparison flow: the picker, its
 * type-ahead, and the chosen operand.
 */
export function useGroupComparison({
  group,
  targetTabId,
  enabled = true,
  onConfirm,
}: UseGroupComparisonOptions): UseGroupComparisonReturn {
  const [isPicking, setIsPicking] = useState(false);
  const [selected, setSelected] = useState<GroupSummary | null>(null);
  // The live search's message channel. Kept, never returned: it can hold Okta's
  // own text, so the picker renders `searchFailure` instead.
  const [, setSearchError] = useState<string | null>(null);
  const [searchFailure, setSearchFailure] = useState<ReadFailure | null>(null);

  const {
    liveSearchQuery,
    setLiveSearchQuery,
    liveSearchResults,
    isLiveSearching,
    retryLiveSearch,
  } = useGroupLiveSearch({
    targetTabId,
    searchMode: 'live',
    setError: setSearchError,
    onFailure: setSearchFailure,
    enabled: enabled && isPicking,
  });

  const reset = useCallback(() => {
    setSelected(null);
    setSearchError(null);
    setSearchFailure(null);
    setLiveSearchQuery('');
  }, [setLiveSearchQuery]);

  const openPicker = useCallback(() => {
    reset();
    setIsPicking(true);
  }, [reset]);

  const closePicker = useCallback(() => {
    setIsPicking(false);
    reset();
  }, [reset]);

  const select = useCallback(
    (hit: GroupSummary) => {
      setSelected(hit);
      setLiveSearchQuery('');
    },
    [setLiveSearchQuery],
  );

  const clearSelected = useCallback(() => {
    setSelected(null);
    setLiveSearchQuery('');
  }, [setLiveSearchQuery]);

  const confirm = useCallback(() => {
    if (!selected) return;
    setIsPicking(false);
    onConfirm(selected);
  }, [selected, onConfirm]);

  // A group compared with itself is a tautology, not a result.
  const results = liveSearchResults.filter((hit) => hit.id !== group.id);

  return {
    isPicking,
    openPicker,
    closePicker,
    query: liveSearchQuery,
    setQuery: setLiveSearchQuery,
    results,
    isSearching: isLiveSearching,
    searchFailure,
    retrySearch: retryLiveSearch,
    selected,
    select,
    clearSelected,
    confirm,
  };
}
