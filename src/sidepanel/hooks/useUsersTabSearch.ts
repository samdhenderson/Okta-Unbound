/**
 * @module sidepanel/hooks/useUsersTabSearch
 * @description Debounced Okta user search for the Users tab's search box. A thin wrapper over
 * the shared {@link useDebouncedUserSearch} engine, searching through the rate-limited
 * scheduler.
 *
 * @remarks
 * - Unlike the generic {@link useUserSearch}, it reports failures through the tab's single
 *   merged error channel and clears the selected user and memberships when a fresh search
 *   begins.
 */

import type { OktaUser } from '../../shared/types';
import { createLogger } from '../../shared/utils/logger';
import { useDebouncedUserSearch } from './useDebouncedUserSearch';
import type { ReadFailure } from '../../shared/readFailure';

const log = createLogger('useUsersTabSearch');

/** Options for {@link useUsersTabSearch}. */
interface UseUsersTabSearchOptions {
  /** Tab whose content script performs the search; searches error out when undefined. */
  targetTabId: number | undefined;
  /**
   * Reports the search error into the orchestrator's single merged error channel:
   * `null` on start/success, the message on failure. Must be stable (a `useState`
   * setter or `useCallback`) so the debounce effect keeps a fixed identity.
   */
  onError: (message: string | null) => void;
  /** The failure's reason code, `null` on start/success; what the tab renders. Stable. */
  onFailure?: (failure: ReadFailure | null) => void;
  /**
   * Fired at the start of each committed search so the orchestrator can clear the
   * selected user and its memberships. Must be stable (`useCallback`).
   */
  onSearchStart: () => void;
  /** Debounce delay before searching. Defaults to 600ms. */
  debounceMs?: number;
  /** Minimum query length before searching. Defaults to 2. */
  minQueryLength?: number;
  /**
   * Whether the Users tab is the visible one. The tab stays mounted while hidden,
   * so the debounce is suspended rather than re-issuing the standing query when
   * `targetTabId` changes. Defaults to `true`.
   */
  enabled?: boolean;
}

/**
 * Return shape of {@link useUsersTabSearch}. `setSearchResults` lets the orchestrator
 * clear or seed the list on auto-load.
 */
interface UseUsersTabSearchReturn {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  searchResults: OktaUser[];
  setSearchResults: (users: OktaUser[]) => void;
  isSearching: boolean;
  /**
   * Whether Okta held matches back from `searchResults`, read from the search
   * response's `Link` header. Passed down so the results list can say the page is
   * a page rather than publishing it as a total.
   */
  resultsTruncated: boolean;
  /** Run the query in the box again now (a failed search's Retry). */
  retrySearch: () => void;
}

/**
 * Hook backing the Users tab search box: debounced, tab-scoped user search wired into the
 * orchestrator's merged error channel and selection reset.
 *
 * @remarks
 * CHARACTERIZED: backspacing to a single character early-returns WITHOUT clearing the
 * on-screen results; only reaching zero characters clears them.
 */
export function useUsersTabSearch({
  targetTabId,
  onError,
  onFailure,
  onSearchStart,
  debounceMs = 600,
  minQueryLength = 2,
  enabled = true,
}: UseUsersTabSearchOptions): UseUsersTabSearchReturn {
  return useDebouncedUserSearch({
    targetTabId,
    onError,
    onFailure,
    onSearchStart,
    debounceMs,
    minQueryLength,
    log,
    enabled,
  });
}
