/**
 * @module sidepanel/hooks/useUserPicker
 * @description Open/close state and a debounced user type-ahead for a modal that picks one
 * user and hands them back. It is the read-only half of {@link useAddGroupMember}, with no
 * mutation and no roster exclusion.
 *
 * @remarks
 * - Picking a user only reports their id. The search row is unparsed and never becomes a
 *   qualification subject, so the caller loads the whole user through
 *   `useQualificationSubject`.
 *
 * @see docs/claims.md
 */

import { useCallback, useState } from 'react';
import type { OktaUser } from '../../shared/types';
import { createLogger } from '../../shared/utils/logger';
import { useDebouncedUserSearch } from './useDebouncedUserSearch';
import type { ReadFailure } from '../../shared/readFailure';

const log = createLogger('useUserPicker');

/** Options for {@link useUserPicker}. */
export interface UseUserPickerOptions {
  /** Tab whose scheduler runs the search; `null` when none. */
  targetTabId: number | null;
  /** Called with the picked user; the modal closes and its query clears. */
  onPick: (user: OktaUser) => void;
  /**
   * Whether the owning view is the visible one. The debounced search is
   * suspended while hidden. Defaults to `true`.
   */
  enabled?: boolean;
}

/** Return shape of {@link useUserPicker}. */
export interface UseUserPickerReturn {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  query: string;
  setQuery: (query: string) => void;
  results: OktaUser[];
  isSearching: boolean;
  searchError: string | null;
  /** Why the last search failed, as a reason code; what the picker renders. */
  searchFailure: ReadFailure | null;
  /** Run the query again (the failed search's Retry). */
  retrySearch: () => void;
  /** Pick a user: closes the modal, clears the query, fires `onPick`. */
  pick: (user: OktaUser) => void;
}

/** Hook behind `UserPickerModal`. */
export function useUserPicker({
  targetTabId,
  onPick,
  enabled = true,
}: UseUserPickerOptions): UseUserPickerReturn {
  const [isOpen, setIsOpen] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchFailure, setSearchFailure] = useState<ReadFailure | null>(null);
  const {
    searchQuery: query,
    setSearchQuery: setQuery,
    searchResults: results,
    setSearchResults,
    isSearching,
    retrySearch,
  } = useDebouncedUserSearch({
    targetTabId: targetTabId ?? undefined,
    onError: setSearchError,
    onFailure: setSearchFailure,
    debounceMs: 400,
    minQueryLength: 2,
    log,
    // Only search while the modal is open: a query left behind never re-runs.
    enabled: enabled && isOpen,
  });

  const reset = useCallback(() => {
    setQuery('');
    setSearchResults([]);
    setSearchError(null);
    setSearchFailure(null);
  }, [setQuery, setSearchResults]);

  const open = useCallback(() => {
    reset();
    setIsOpen(true);
  }, [reset]);

  const close = useCallback(() => {
    setIsOpen(false);
    reset();
  }, [reset]);

  const pick = useCallback(
    (user: OktaUser) => {
      log.debug('User picked', { userId: user.id });
      setIsOpen(false);
      reset();
      onPick(user);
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
