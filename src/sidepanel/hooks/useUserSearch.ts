/**
 * @module sidepanel/hooks/useUserSearch
 * @description Debounced Okta user search bound to a specific tab. A thin wrapper over the
 * shared {@link useDebouncedUserSearch} engine that surfaces failures as local state.
 *
 * @remarks
 * - Searches route through the rate-limited scheduler at `interactive` priority as the query
 *   changes.
 */

import { useState, useCallback } from 'react';
import type { OktaUser } from '../../shared/types';
import { createLogger } from '../../shared/utils/logger';
import { useDebouncedUserSearch } from './useDebouncedUserSearch';

const log = createLogger('useUserSearch');

/** Options for {@link useUserSearch}. */
interface UseUserSearchOptions {
  /** Tab whose content script performs the search; searches error out when undefined. */
  targetTabId: number | undefined;
  /** Debounce delay before searching. Defaults to 600ms. */
  debounceMs?: number;
  /** Minimum query length before searching. Defaults to 2. */
  minQueryLength?: number;
  /**
   * When `false`, the debounce never commits a search. Consumers that stay mounted while
   * hidden pass their visibility here so a standing query cannot re-fire against a new
   * `targetTabId` with no reader. Defaults to `true`.
   */
  enabled?: boolean;
}

/** Return shape of {@link useUserSearch}. */
interface UseUserSearchReturn {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  searchResults: OktaUser[];
  isSearching: boolean;
  /**
   * Whether Okta held matches back from `searchResults`, read from the search
   * response's `Link` header. Passed down so the results list can say the page is
   * a page rather than publishing it as a total.
   */
  resultsTruncated: boolean;
  error: string | null;
  clearSearch: () => void;
}

/**
 * Hook for searching Okta users with debouncing, a minimum query length, and an
 * `enabled` gate for hosts that stay mounted while hidden.
 */
export function useUserSearch({
  targetTabId,
  debounceMs = 600,
  minQueryLength = 2,
  enabled = true,
}: UseUserSearchOptions): UseUserSearchReturn {
  const [error, setError] = useState<string | null>(null);

  const {
    searchQuery,
    setSearchQuery,
    searchResults,
    setSearchResults,
    isSearching,
    resultsTruncated,
  } = useDebouncedUserSearch({
    targetTabId,
    onError: setError,
    debounceMs,
    minQueryLength,
    log,
    enabled,
  });

  const clearSearch = useCallback(() => {
    setSearchQuery('');
    setSearchResults([]);
    setError(null);
  }, [setSearchQuery, setSearchResults]);

  return {
    searchQuery,
    setSearchQuery,
    searchResults,
    isSearching,
    resultsTruncated,
    error,
    clearSearch,
  };
}
