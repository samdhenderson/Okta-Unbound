/**
 * @module sidepanel/hooks/useGroupPicker
 * @description Open/close state and a debounced group type-ahead for a modal that picks one group
 * and hands it back. It is the search half of {@link useAddToGroup}, with no mutation.
 *
 * @remarks
 * - Nothing is filtered out of the results: a group the user already holds is a real answer to
 *   "why isn't this user a member?", not a row to hide.
 */

import { useCallback, useEffect, useState } from 'react';
import { createLogger } from '../../shared/utils/logger';
import { useDebouncedValue } from './useDebouncedValue';
import { useOktaApi } from './useOktaApi';
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';
import type { GroupSearchResult } from './useAddToGroup';

const log = createLogger('useGroupPicker');

/** Options for {@link useGroupPicker}. */
export interface UseGroupPickerOptions {
  /** Tab whose scheduler runs the search; `null` when none. */
  targetTabId: number | null;
  /** Called with the picked group; the modal closes and its query clears. */
  onPick: (group: GroupSearchResult) => void;
  /** Whether the owning view is the visible one. Defaults to `true`. */
  enabled?: boolean;
}

/** Return shape of {@link useGroupPicker}. */
export interface UseGroupPickerReturn {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  query: string;
  setQuery: (query: string) => void;
  results: GroupSearchResult[];
  isSearching: boolean;
  searchError: string | null;
  /** Why the last search failed, as a reason code; what the picker renders. */
  searchFailure: ReadFailure | null;
  /** Run the query again (the failed search's Retry). */
  retrySearch: () => void;
  /** Pick a group: closes the modal, clears the query, fires `onPick`. */
  pick: (group: GroupSearchResult) => void;
}

const MIN_QUERY_LENGTH = 2;

/** Hook behind `GroupPickerModal`. */
export function useGroupPicker({
  targetTabId,
  onPick,
  enabled = true,
}: UseGroupPickerOptions): UseGroupPickerReturn {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GroupSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchFailure, setSearchFailure] = useState<ReadFailure | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const retrySearch = useCallback(() => setRetryTick((tick) => tick + 1), []);
  const debouncedQuery = useDebouncedValue(query, 300);
  const { searchGroups } = useOktaApi({ targetTabId });

  // Below the minimum length the results clear at once, so a cleared box
  // never shows stale rows for the debounce window.
  useEffect(() => {
    if (query.trim().length < MIN_QUERY_LENGTH) setResults([]);
  }, [query]);

  useEffect(() => {
    const trimmed = debouncedQuery.trim();
    if (!enabled || !isOpen || trimmed.length < MIN_QUERY_LENGTH) return;
    let cancelled = false;
    void (async () => {
      setIsSearching(true);
      setSearchError(null);
      setSearchFailure(null);
      try {
        const found = await searchGroups(trimmed);
        if (!cancelled) setResults(found);
      } catch (error) {
        log.warn('Group search failed', { error: error instanceof Error ? error.name : 'unknown' });
        if (!cancelled) {
          setResults([]);
          setSearchError('Group search failed.');
          setSearchFailure(readFailureOf(error));
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // `retryTick` re-runs the settled query on Retry, and only then.
  }, [enabled, isOpen, debouncedQuery, searchGroups, retryTick]);

  const reset = useCallback(() => {
    setQuery('');
    setResults([]);
    setSearchError(null);
    setSearchFailure(null);
  }, []);

  const open = useCallback(() => {
    reset();
    setIsOpen(true);
  }, [reset]);

  const close = useCallback(() => {
    setIsOpen(false);
    reset();
  }, [reset]);

  const pick = useCallback(
    (group: GroupSearchResult) => {
      log.debug('Group picked', { groupId: group.id });
      setIsOpen(false);
      reset();
      onPick(group);
    },
    [onPick, reset],
  );

  return {
    isOpen,
    open,
    close,
    query,
    setQuery,
    results,
    isSearching,
    searchError,
    searchFailure,
    retrySearch,
    pick,
  };
}
