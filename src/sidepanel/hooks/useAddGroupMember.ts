/**
 * @module sidepanel/hooks/useAddGroupMember
 * @description Add-member modal state machine for the Group Detail view's Members section.
 *
 * The group-side mirror of {@link useAddToGroup}: the group is fixed and the user
 * is searched for. Owns the modal's open state, the chosen user, and the
 * add-in-flight flag on top of {@link useDebouncedUserSearch}, filtered to exclude
 * the group's current roster. A successful add clears the search and calls
 * `onAdded`; a failed add or search surfaces as a {@link ReadFailure} reason code
 * (`shared/readFailure`), never as Okta's own error text — the caller renders the
 * code's fixed sentence. The caller owns the failure banner and the roster.
 *
 * {@link UseAddGroupMemberReturn.addMemberDirect} runs the same mutation for an
 * explicit user with no modal or selection state, so the inline add-on-select flow
 * in `useGroupMembersSection` shares this one Okta write.
 */

import { useCallback, useMemo, useState } from 'react';
import type { GroupSummary, OktaUser } from '../../shared/types';
import { useOktaApi } from './useOktaApi';
import { useDebouncedUserSearch } from './useDebouncedUserSearch';
import { createLogger } from '../../shared/utils/logger';
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';

const log = createLogger('useAddGroupMember');

/** The search's message channel, unread here: the reason code is what renders. */
const IGNORE_MESSAGE = (): void => undefined;

/** Options for {@link useAddGroupMember}. */
export interface UseAddGroupMemberOptions {
  /** Tab whose scheduler runs the user search + membership add. */
  targetTabId: number | null;
  /** The fixed group members are added to. */
  group: GroupSummary;
  /**
   * The group's current roster, used to exclude existing members from search
   * results. `null` before the roster has loaded — search still runs, just
   * without an exclusion set yet.
   */
  members: OktaUser[] | null;
  /** Reports why an add failed, as a reason code. Never Okta's error text. */
  onFailure: (failure: ReadFailure) => void;
  /** Called with the added user after a successful add, so the caller can fold them into its roster. */
  onAdded: (user: OktaUser) => Promise<void> | void;
  /**
   * Whether the owning view is the visible one. The debounced search is
   * suspended rather than re-running a standing query while hidden. Defaults
   * to `true`.
   */
  enabled?: boolean;
}

/** Return shape of {@link useAddGroupMember}. */
export interface UseAddGroupMemberReturn {
  isOpen: boolean;
  addQuery: string;
  setAddQuery: (query: string) => void;
  /** Debounced search results with the group's current members already excluded. */
  addResults: OktaUser[];
  isSearchingToAdd: boolean;
  /** Why the type-ahead failed, as a reason code; `null` while it has not. */
  addSearchFailure: ReadFailure | null;
  /** Run the query in the box again now (a failed search's Retry). */
  retrySearch: () => void;
  /** The chosen user, or `null` when none is selected yet. */
  selectedUser: OktaUser | null;
  /** Choose a user from the dropdown: selects it, clears the query. */
  selectUser: (user: OktaUser) => void;
  /** Clear the chosen user and query (the selected-user "Clear" button). */
  clearSelectedUser: () => void;
  isAddingMember: boolean;
  openModal: () => void;
  closeModal: () => void;
  /** Add the currently selected user; closes the modal only when the add succeeded. No-ops with no selection. */
  confirmAddMember: () => Promise<void>;
  /**
   * Runs the same add mutation as `confirmAddMember` for an explicit user, with
   * no modal or selection state involved — see the module doc.
   */
  addMemberDirect: (user: OktaUser) => Promise<boolean>;
}

/**
 * Hook backing the Group Detail view's Add-member modal.
 *
 * @param options - See {@link UseAddGroupMemberOptions}.
 * @returns The modal's open state, the debounced user type-ahead state and
 *   selection controls, `isAddingMember`, and `openModal` / `closeModal` /
 *   `confirmAddMember` / `addMemberDirect`.
 */
export function useAddGroupMember({
  targetTabId,
  group,
  members,
  onFailure,
  onAdded,
  enabled = true,
}: UseAddGroupMemberOptions): UseAddGroupMemberReturn {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<OktaUser | null>(null);
  const [isAddingMember, setIsAddingMember] = useState(false);

  const { addUserToGroup } = useOktaApi({ targetTabId });

  const [addSearchFailure, setAddSearchFailure] = useState<ReadFailure | null>(null);
  const {
    searchQuery: addQuery,
    setSearchQuery: setAddQuery,
    searchResults,
    setSearchResults,
    isSearching: isSearchingToAdd,
    retrySearch,
  } = useDebouncedUserSearch({
    targetTabId: targetTabId ?? undefined,
    // The message channel can carry Okta's text; this surface renders the code.
    onError: IGNORE_MESSAGE,
    onFailure: setAddSearchFailure,
    debounceMs: 400,
    minQueryLength: 2,
    log,
    enabled,
  });

  // A member already in the group is never a valid "add" result.
  const memberIds = useMemo(() => new Set((members ?? []).map((m) => m.id)), [members]);
  const addResults = useMemo(
    () => searchResults.filter((u) => !memberIds.has(u.id)),
    [searchResults, memberIds],
  );

  const addMemberDirect = useCallback(
    async (user: OktaUser): Promise<boolean> => {
      setIsAddingMember(true);
      try {
        const result = await addUserToGroup(group.id, group.name, user);
        if (!result.success) {
          onFailure(readFailureOf(result));
          return false;
        }
        setAddQuery('');
        setSearchResults([]);
        await onAdded(user);
        return true;
      } catch (err: unknown) {
        // Throws: addUserToGroup's scheduler path; its message can be Okta's
        // errorSummary, so only the error's type reaches the reason code.
        log.error('Failed to add member');
        onFailure(readFailureOf(err));
        return false;
      } finally {
        setIsAddingMember(false);
      }
    },
    [addUserToGroup, group.id, group.name, onAdded, onFailure, setAddQuery, setSearchResults],
  );

  const openModal = useCallback(() => {
    setAddQuery('');
    setSearchResults([]);
    setSelectedUser(null);
    setIsOpen(true);
  }, [setAddQuery, setSearchResults]);

  const closeModal = useCallback(() => {
    setIsOpen(false);
    setAddQuery('');
    setSearchResults([]);
    setSelectedUser(null);
  }, [setAddQuery, setSearchResults]);

  const selectUser = useCallback(
    (user: OktaUser) => {
      setSelectedUser(user);
      setAddQuery('');
      setSearchResults([]);
    },
    [setAddQuery, setSearchResults],
  );

  const clearSelectedUser = useCallback(() => {
    setSelectedUser(null);
    setAddQuery('');
  }, [setAddQuery]);

  const confirmAddMember = useCallback(async () => {
    if (!selectedUser) return;
    // Only an add that landed closes the dialog: a failed one stays open so the
    // reason it reports is on screen, with the chosen user kept for a retry.
    if (await addMemberDirect(selectedUser)) closeModal();
  }, [selectedUser, addMemberDirect, closeModal]);

  return {
    isOpen,
    addQuery,
    setAddQuery,
    addResults,
    isSearchingToAdd,
    addSearchFailure,
    retrySearch,
    selectedUser,
    selectUser,
    clearSelectedUser,
    isAddingMember,
    openModal,
    closeModal,
    confirmAddMember,
    addMemberDirect,
  };
}
