/**
 * @module sidepanel/hooks/useAddToGroup
 * @description Add-to-Group modal state machine for the Users tab.
 *
 * @remarks
 * - Owns the modal's open state, a 300ms-debounced group type-ahead (via `useOktaApi` and the
 *   rate-limited scheduler), the chosen group, and the add-in-flight flag.
 * - A successful add closes the modal and asks the caller to refresh memberships so the new
 *   group appears immediately.
 * - A failure surfaces as a `danger` result message built from a reason code
 *   (`shared/readFailure`), never Okta's own error text.
 * - The caller owns the selected user and the result banner.
 */

import { useState, useEffect, useCallback } from 'react';
import type { OktaUser } from '../../shared/types';
import { useDebouncedValue } from './useDebouncedValue';
import { readFailureOf } from '../../shared/readFailure';
import { readFailureText } from '../components/shared/readFailureText';
import { useOktaApi } from './useOktaApi';

/**
 * The sentence for an add that did not land, from the failure's reason code.
 * Never `result.error` or a thrown message: either can carry Okta's own text.
 */
function addFailureText(failure: unknown): string {
  return `The user was not added to the group. ${readFailureText(readFailureOf(failure))}`;
}

/** Shape returned by `searchGroups` in `groupDiscovery.ts` for the Add-to-Group flow. */
export interface GroupSearchResult {
  id: string;
  name: string;
  description: string;
  type: string;
}

/** Options for {@link useAddToGroup}. */
interface UseAddToGroupOptions {
  /** Tab whose scheduler runs the group search + membership add. */
  targetTabId: number | undefined;
  /** The user being added to a group; confirm no-ops when null. */
  selectedUser: OktaUser | null;
  /** Reports an add failure as a `danger` result message. */
  onResult: (result: { text: string; type: 'danger' }) => void;
  /** Called with the user after a successful add so the caller can reload memberships. */
  onAdded: (user: OktaUser) => Promise<void> | void;
  /**
   * Whether the Users tab is the visible one. The tab and this modal's state stay
   * mounted while hidden, so the type-ahead is suspended rather than re-running a
   * standing query when `targetTabId` changes. Defaults to `true`.
   */
  enabled?: boolean;
}

/** Return shape of {@link useAddToGroup}. */
interface UseAddToGroupReturn {
  isOpen: boolean;
  groupSearchQuery: string;
  setGroupSearchQuery: (query: string) => void;
  groupSearchResults: GroupSearchResult[];
  isSearchingGroups: boolean;
  showGroupDropdown: boolean;
  selectedGroup: GroupSearchResult | null;
  /** Choose a group from the dropdown: selects it, hides the dropdown, clears the query. */
  selectGroup: (group: GroupSearchResult) => void;
  /** Clear the chosen group and query (the selected-group "Clear" button). */
  clearSelectedGroup: () => void;
  isAddingToGroup: boolean;
  openModal: () => void;
  closeModal: () => void;
  confirmAddToGroup: () => Promise<void>;
}

/** Hook backing the Users tab's Add-to-Group modal. */
export function useAddToGroup({
  targetTabId,
  selectedUser,
  onResult,
  onAdded,
  enabled = true,
}: UseAddToGroupOptions): UseAddToGroupReturn {
  const [isOpen, setIsOpen] = useState(false);
  const [groupSearchQuery, setGroupSearchQuery] = useState('');
  const [groupSearchResults, setGroupSearchResults] = useState<GroupSearchResult[]>([]);
  const [isSearchingGroups, setIsSearchingGroups] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<GroupSearchResult | null>(null);
  const [isAddingToGroup, setIsAddingToGroup] = useState(false);
  const [showGroupDropdown, setShowGroupDropdown] = useState(false);
  const debouncedGroupQuery = useDebouncedValue(groupSearchQuery, 300);

  const { searchGroups, addUserToGroup } = useOktaApi({
    targetTabId: targetTabId ?? null,
  });

  // Below the minimum length the dropdown clears immediately (no debounce), so
  // clearing/selecting doesn't leave stale results on screen for 300ms.
  useEffect(() => {
    if (groupSearchQuery.trim().length < 2) {
      setGroupSearchResults([]);
      setShowGroupDropdown(false);
    }
  }, [groupSearchQuery]);

  // Debounced group search for the Add to Group modal. CHARACTERIZED (preserved):
  // no stale-response guard — the last-resolving search wins.
  // Gated on tab visibility: a modal left open behind a hidden tab keeps its
  // query, and this effect re-fires on a new `targetTabId`.
  useEffect(() => {
    const query = debouncedGroupQuery.trim();
    if (!enabled || query.length < 2) return;

    void (async () => {
      setIsSearchingGroups(true);
      try {
        const results = await searchGroups(query);
        setGroupSearchResults(results);
        setShowGroupDropdown(results.length > 0);
      } catch {
        setGroupSearchResults([]);
        setShowGroupDropdown(false);
      } finally {
        setIsSearchingGroups(false);
      }
    })();
  }, [enabled, debouncedGroupQuery, searchGroups]);

  const openModal = useCallback(() => {
    setGroupSearchQuery('');
    setGroupSearchResults([]);
    setSelectedGroup(null);
    setShowGroupDropdown(false);
    setIsOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setIsOpen(false);
    setGroupSearchQuery('');
    setGroupSearchResults([]);
    setSelectedGroup(null);
    setShowGroupDropdown(false);
  }, []);

  const selectGroup = useCallback((group: GroupSearchResult) => {
    setSelectedGroup(group);
    setShowGroupDropdown(false);
    setGroupSearchQuery('');
  }, []);

  const clearSelectedGroup = useCallback(() => {
    setSelectedGroup(null);
    setGroupSearchQuery('');
  }, []);

  const confirmAddToGroup = useCallback(async () => {
    if (!selectedUser || !selectedGroup) return;

    setIsAddingToGroup(true);
    try {
      const result = await addUserToGroup(selectedGroup.id, selectedGroup.name, {
        id: selectedUser.id,
        profile: {
          login: selectedUser.profile.login,
          firstName: selectedUser.profile.firstName,
          lastName: selectedUser.profile.lastName,
          email: selectedUser.profile.email,
        },
      });

      if (result.success) {
        closeModal();
        // Refresh memberships so the new group appears immediately.
        await onAdded(selectedUser);
      } else {
        onResult({ text: addFailureText(result), type: 'danger' });
        closeModal();
      }
    } catch (err: unknown) {
      onResult({ text: addFailureText(err), type: 'danger' });
      closeModal();
    } finally {
      setIsAddingToGroup(false);
    }
  }, [selectedUser, selectedGroup, addUserToGroup, closeModal, onAdded, onResult]);

  return {
    isOpen,
    groupSearchQuery,
    setGroupSearchQuery,
    groupSearchResults,
    isSearchingGroups,
    showGroupDropdown,
    selectedGroup,
    selectGroup,
    clearSelectedGroup,
    isAddingToGroup,
    openModal,
    closeModal,
    confirmAddToGroup,
  };
}
