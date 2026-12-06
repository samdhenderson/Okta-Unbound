/**
 * @module sidepanel/hooks/useDebouncedUserSearch
 * @description Shared debounced Okta user-search engine. It is the single parameterized
 * implementation behind {@link useUserSearch} (local error state) and {@link useUsersTabSearch}
 * (orchestrator error channel plus search-start reset).
 *
 * @remarks
 * - Searches route through the rate-limited scheduler at `interactive` priority via
 *   {@link searchUsersRequest}, behind a debounce and a minimum-length gate.
 * - The wrapping hooks own how errors surface.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import type { OktaUser } from '../../shared/types';
import type { Logger } from '../../shared/utils/logger';
import { useOktaApi } from './useOktaApi';
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';
import { searchUsersRequest } from './searchUsersRequest';

/** Options for {@link useDebouncedUserSearch}. */
export interface UseDebouncedUserSearchOptions {
  /** Tab whose content script performs the search; searches error out when undefined. */
  targetTabId: number | undefined;
  /**
   * Receives `null` on search start/success and the message on failure. Must be
   * stable (a `useState` setter or `useCallback`) so the debounce effect keeps a
   * fixed identity.
   */
  onError: (message: string | null) => void;
  /**
   * Optional, and what a surface renders: receives `null` on search start/success
   * and the failure's reason code (`shared/readFailure`) on failure. `onError`'s
   * message can be Okta's own text. Must be stable.
   */
  onFailure?: (failure: ReadFailure | null) => void;
  /**
   * Optional: fired at the start of each committed search (after the error channel
   * is cleared, before the request). Must be stable (`useCallback`).
   */
  onSearchStart?: () => void;
  /** Debounce delay before searching. */
  debounceMs: number;
  /** Minimum query length before searching. */
  minQueryLength: number;
  /** The wrapping hook's scoped logger. */
  log: Logger;
  /**
   * When `false`, the debounce never commits a search. The Users tab stays mounted
   * (hidden) once visited, and the effect re-fires whenever `targetTabId`
   * changes, which would otherwise re-run the query still sitting in the box from
   * a tab the user cannot see. Defaults to `true`.
   */
  enabled?: boolean;
}

/** Return shape of {@link useDebouncedUserSearch}. */
export interface UseDebouncedUserSearchReturn {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  searchResults: OktaUser[];
  /**
   * Replace the results from outside a search. Clears
   * {@link UseDebouncedUserSearchReturn.resultsTruncated}, because a truncation
   * flag describes the rows it arrived with and nothing else.
   */
  setSearchResults: (users: OktaUser[]) => void;
  isSearching: boolean;
  /**
   * Whether Okta held matches back from `searchResults`: its own answer, from the
   * `Link` header, not a guess from the row count. Every path that is not a
   * successful search sets this `false`, so it can never outlive its rows.
   */
  resultsTruncated: boolean;
  /** Run the query in the box again now (a failed search's Retry). */
  retrySearch: () => void;
}

/**
 * Debounced, tab-scoped Okta user search. Wrap this rather than duplicating the
 * debounce effect; the wrappers own how errors surface.
 *
 * @remarks
 * CHARACTERIZED: backspacing below the minimum length early-returns without clearing the
 * on-screen results; only reaching zero characters clears them.
 *
 * @param options - See {@link UseDebouncedUserSearchOptions}.
 * @returns `searchQuery` / `setSearchQuery` (drives the debounced search),
 *   `searchResults` / `setSearchResults`, `isSearching`, and `resultsTruncated`.
 */
export function useDebouncedUserSearch({
  targetTabId,
  onError,
  onFailure,
  onSearchStart,
  debounceMs,
  minQueryLength,
  log,
  enabled = true,
}: UseDebouncedUserSearchOptions): UseDebouncedUserSearchReturn {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResultsState] = useState<OktaUser[]>([]);
  const [resultsTruncated, setResultsTruncated] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  /*
    The only setter anything outside a search may call. The two pieces of state
    move together by construction: a caller cannot drop new rows in and leave a
    stale `resultsTruncated: true` describing rows that are gone.
  */
  const setSearchResults = useCallback((users: OktaUser[]) => {
    setSearchResultsState(users);
    setResultsTruncated(false);
  }, []);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Own a useOktaApi slice for the scheduler path. `makeApiRequest` is stable per
  // `targetTabId`, so it does not widen the debounce effect's re-fire surface.
  const { makeApiRequest } = useOktaApi({ targetTabId: targetTabId ?? null });

  const performSearch = useCallback(
    async (query: string) => {
      if (!targetTabId) {
        onError('No Okta tab connected');
        onFailure?.({ code: 'no-tab' });
        return;
      }

      if (!query.trim()) {
        onError('Please enter a search query');
        return;
      }

      setIsSearching(true);
      onError(null);
      onFailure?.(null);
      onSearchStart?.();

      try {
        log.debug('Searching for users', { queryLength: query.trim().length });

        const response = await searchUsersRequest(makeApiRequest, query.trim());

        if (response.success) {
          setSearchResultsState(response.data || []);
          setResultsTruncated(response.truncated);
          log.debug('Found users:', response.data?.length);
        } else {
          onError(response.error || 'Failed to search users');
          onFailure?.(readFailureOf(response));
          setSearchResults([]);
        }
      } catch (err: unknown) {
        const error = err as Error;
        onError(error.message || 'Failed to communicate with Okta tab');
        onFailure?.(readFailureOf(err));
        setSearchResults([]);
        // Throws: a chrome.tabs.sendMessage round trip; the message can be Okta's errorSummary (the onError line above still shows it). Fixed string only.
        log.error('Search error');
      } finally {
        setIsSearching(false);
      }
    },
    [targetTabId, onError, onFailure, onSearchStart, makeApiRequest, log, setSearchResults],
  );

  // Debounced search effect — trigger the search as the user types.
  useEffect(() => {
    // Clear any existing timer.
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // While the host is hidden the only thing this effect could do is re-issue the
    // standing query against a new `targetTabId` — an Okta call with no reader.
    if (!enabled) return;

    // Empty query: clear results and the error channel.
    if (searchQuery.trim().length === 0) {
      setSearchResults([]);
      onError(null);
      onFailure?.(null);
      return;
    }

    // CHARACTERIZED: too short early-returns without clearing results, so
    // backspacing below the minimum leaves the last results on screen.
    if (searchQuery.trim().length < minQueryLength) {
      return;
    }

    // Debounce the search — wait `debounceMs` after the user stops typing.
    debounceTimerRef.current = setTimeout(() => {
      performSearch(searchQuery);
    }, debounceMs);

    // Cleanup
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [
    enabled,
    searchQuery,
    debounceMs,
    minQueryLength,
    performSearch,
    onError,
    onFailure,
    setSearchResults,
  ]);

  const retrySearch = useCallback(() => {
    if (searchQuery.trim().length >= minQueryLength) void performSearch(searchQuery);
  }, [searchQuery, minQueryLength, performSearch]);

  return {
    searchQuery,
    setSearchQuery,
    searchResults,
    setSearchResults,
    isSearching,
    resultsTruncated,
    retrySearch,
  };
}
