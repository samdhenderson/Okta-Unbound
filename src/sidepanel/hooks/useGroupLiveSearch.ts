/**
 * @module sidepanel/hooks/useGroupLiveSearch
 * @description Server-side, per-keystroke group search with a 300ms debounce.
 *
 * @remarks
 * - Owns the live search query, its results, and the searching spinner for the Groups tab.
 * - When `searchMode` is `live`, each query change is debounced and sent straight to the
 *   content script's `searchGroups` action.
 */

import { useState, useEffect, useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { GroupSummary } from '../../shared/types';
import { liveSearchToGroupSummary, type RawOktaGroup } from '../components/groups/groupSummary';
import { useDebouncedValue } from './useDebouncedValue';
import { useOktaApi } from './useOktaApi';
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';
import { oktaGroupListItemSchema, parseOktaList } from '../../shared/schemas/okta';

/** Inputs to {@link useGroupLiveSearch}. */
interface UseGroupLiveSearchOptions {
  /** Tab id of the Okta session to search against, or `null` when disconnected. */
  targetTabId: number | null;
  /** Only debounces/fires while this is `live`. */
  searchMode: 'live' | 'cached';
  /** The shell's single error setter: three producers write it, so it stays there. */
  setError: Dispatch<SetStateAction<string | null>>;
  /**
   * Optional, and what a surface renders: `null` on start, the reason code on a
   * failed search. `setError`'s message can be Okta's own text. Must be stable.
   */
  onFailure?: (failure: ReadFailure | null) => void;
  /**
   * When `false`, the debounced search never fires. The Groups tab stays mounted
   * while another top-level tab is selected, and the debounce effect re-runs on a
   * `targetTabId` change, which would otherwise re-issue the last typed query
   * from a tab the user cannot see. Defaults to `true`.
   */
  enabled?: boolean;
}

/**
 * Owns the live (per-keystroke) group search: the query, its results, the spinner
 * flag, and the 300ms debounce.
 *
 * Sends one `GET /api/v1/groups?q=…&limit=20&expand=stats` per settle, routed through the
 * scheduler at `interactive` priority so a typed search jumps the soft cooldown.
 *
 * @remarks
 * - `handleLiveSearch` is memoized on `[targetTabId, setError]` (both stable: the error setter is
 *   the shell's raw useState setter), so the search effect keyed on its identity only re-fires
 *   when `targetTabId` changes. Do NOT widen these deps or pass an inline `onError`: an unstable
 *   handler makes the effect re-fire the search on every render.
 * - CHARACTERIZED: no stale-response guard, so the last-resolving request wins.
 *
 * @returns `liveSearchQuery` + `setLiveSearchQuery` (drives the debounce),
 * `liveSearchResults`, the `isLiveSearching` flag, `resetLiveSearch`, and `retryLiveSearch`.
 */
export function useGroupLiveSearch({
  targetTabId,
  searchMode,
  setError,
  onFailure,
  enabled = true,
}: UseGroupLiveSearchOptions) {
  const [liveSearchQuery, setLiveSearchQuery] = useState('');
  const [liveSearchResults, setLiveSearchResults] = useState<GroupSummary[]>([]);
  const [isLiveSearching, setIsLiveSearching] = useState(false);
  const debouncedQuery = useDebouncedValue(liveSearchQuery, 300);

  // Own a useOktaApi slice for the scheduler path. `makeApiRequest` is stable per
  // `targetTabId`, so it does not widen the debounce effect's re-fire surface.
  const { makeApiRequest } = useOktaApi({ targetTabId });

  const handleLiveSearch = useCallback(
    async (query: string) => {
      if (!targetTabId) {
        setError('No Okta tab connected');
        onFailure?.({ code: 'no-tab' });
        return;
      }

      if (!query.trim()) {
        setLiveSearchResults([]);
        return;
      }

      setIsLiveSearching(true);
      setError(null);
      onFailure?.(null);

      try {
        const q = encodeURIComponent(query.trim());
        const response = await makeApiRequest(`/api/v1/groups?q=${q}&limit=20&expand=stats`, {
          method: 'GET',
          priority: 'interactive',
          reason: 'Live group search',
        });

        if (response.success) {
          // Validated rows; the mapper guards every field the list schema leaves optional.
          const groups = parseOktaList(
            oktaGroupListItemSchema,
            response.data ?? [],
            'GET /groups?q (live search)',
          ) as RawOktaGroup[];
          const results = groups.map(liveSearchToGroupSummary);
          setLiveSearchResults(results);
        } else {
          setError(response.error || 'Failed to search groups');
          onFailure?.(readFailureOf(response));
          setLiveSearchResults([]);
        }
      } catch (err) {
        setError((err as Error).message || 'Failed to communicate with Okta tab');
        onFailure?.(readFailureOf(err));
        setLiveSearchResults([]);
      } finally {
        setIsLiveSearching(false);
      }
    },
    [targetTabId, setError, onFailure, makeApiRequest],
  );

  // Fires once the query has been stable for 300ms, and re-fires with the settled
  // query when the handler identity changes (a new `targetTabId`) or the mode flips
  // back to live. Suppressed while the tab is hidden, so a mounted-but-invisible tab
  // never calls Okta; coming back runs it once for the query still in the box.
  useEffect(() => {
    if (enabled && searchMode === 'live') {
      handleLiveSearch(debouncedQuery);
    }
  }, [debouncedQuery, searchMode, handleLiveSearch, enabled]);

  const resetLiveSearch = useCallback(() => {
    setLiveSearchQuery('');
    setLiveSearchResults([]);
  }, []);

  /** Run the settled query again now (a failed search's Retry). */
  const retryLiveSearch = useCallback(() => {
    void handleLiveSearch(debouncedQuery);
  }, [handleLiveSearch, debouncedQuery]);

  return {
    liveSearchQuery,
    setLiveSearchQuery,
    liveSearchResults,
    isLiveSearching,
    resetLiveSearch,
    retryLiveSearch,
  };
}
