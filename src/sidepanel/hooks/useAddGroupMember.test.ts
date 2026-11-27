/**
 * `useAddGroupMember` — the group-side Add-member modal state machine.
 *
 * Mocked at the `useOktaApi` facade for the mutation and at
 * `useDebouncedUserSearch` for the type-ahead, so these tests pin only what this
 * hook adds: the open/select/confirm state machine, the member-exclusion filter,
 * and the `addMemberDirect` escape hatch.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { GroupSummary, OktaUser } from '../../shared/types';

const api = vi.hoisted(() => ({
  addUserToGroup: vi.fn(),
}));

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => api,
}));

const debounced = vi.hoisted(() => ({
  searchQuery: '',
  setSearchQuery: vi.fn(),
  searchResults: [] as OktaUser[],
  setSearchResults: vi.fn(),
  isSearching: false,
}));

vi.mock('./useDebouncedUserSearch', () => ({
  useDebouncedUserSearch: () => debounced,
}));

import { useAddGroupMember } from './useAddGroupMember';

const group: GroupSummary = {
  id: '00gFAKEGROUP',
  name: 'Fake Engineering',
  type: 'OKTA_GROUP',
  memberCount: 1,
  hasRules: false,
  ruleCount: 0,
};

function makeUser(id: string, firstName: string, lastName: string): OktaUser {
  return {
    id,
    status: 'ACTIVE',
    profile: {
      login: `${firstName.toLowerCase()}@example.com`,
      email: `${firstName.toLowerCase()}@example.com`,
      firstName,
      lastName,
    },
  };
}

const existingMember = makeUser('00uFAKE1', 'Ada', 'Lovelace');
const candidate = makeUser('00uFAKE2', 'Grace', 'Hopper');

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  debounced.searchResults = [];
  debounced.searchQuery = '';
  debounced.isSearching = false;
});

describe('useAddGroupMember', () => {
  it('excludes the group’s current members from the search results', () => {
    debounced.searchResults = [existingMember, candidate];
    const { result } = renderHook(() =>
      useAddGroupMember({
        targetTabId: 1,
        group,
        members: [existingMember],
        onFailure: vi.fn(),
        onAdded: vi.fn(),
      }),
    );

    expect(result.current.addResults).toEqual([candidate]);
  });

  it('opens closed and resets the selection', () => {
    const { result } = renderHook(() =>
      useAddGroupMember({
        targetTabId: 1,
        group,
        members: [],
        onFailure: vi.fn(),
        onAdded: vi.fn(),
      }),
    );

    act(() => result.current.selectUser(candidate));
    expect(result.current.selectedUser).toEqual(candidate);

    act(() => result.current.openModal());
    expect(result.current.isOpen).toBe(true);
    expect(result.current.selectedUser).toBeNull();

    act(() => result.current.closeModal());
    expect(result.current.isOpen).toBe(false);
    expect(result.current.selectedUser).toBeNull();
  });

  it('selectUser sets the selection; clearSelectedUser clears it', () => {
    const { result } = renderHook(() =>
      useAddGroupMember({
        targetTabId: 1,
        group,
        members: [],
        onFailure: vi.fn(),
        onAdded: vi.fn(),
      }),
    );

    act(() => result.current.selectUser(candidate));
    expect(result.current.selectedUser).toEqual(candidate);

    act(() => result.current.clearSelectedUser());
    expect(result.current.selectedUser).toBeNull();
  });

  it('confirmAddMember no-ops with no selection', async () => {
    const { result } = renderHook(() =>
      useAddGroupMember({
        targetTabId: 1,
        group,
        members: [],
        onFailure: vi.fn(),
        onAdded: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.confirmAddMember();
    });
    expect(api.addUserToGroup).not.toHaveBeenCalled();
  });

  it('confirmAddMember adds the selected user, reports it via onAdded, and closes the modal', async () => {
    api.addUserToGroup.mockResolvedValue({ success: true });
    const onAdded = vi.fn();
    const onFailure = vi.fn();
    const { result } = renderHook(() =>
      useAddGroupMember({
        targetTabId: 1,
        group,
        members: [existingMember],
        onFailure,
        onAdded,
      }),
    );

    act(() => {
      result.current.openModal();
      result.current.selectUser(candidate);
    });

    await act(async () => {
      await result.current.confirmAddMember();
    });

    expect(api.addUserToGroup).toHaveBeenCalledWith(group.id, group.name, candidate);
    expect(onAdded).toHaveBeenCalledWith(candidate);
    expect(onFailure).not.toHaveBeenCalled();
    expect(result.current.isOpen).toBe(false);
    expect(result.current.selectedUser).toBeNull();
  });

  it('confirmAddMember reports a failed add as a reason code and keeps the modal open for the reason to be read', async () => {
    api.addUserToGroup.mockResolvedValue({
      success: false,
      status: 403,
      error: 'Add failed.',
    });
    const onAdded = vi.fn();
    const onFailure = vi.fn();
    const { result } = renderHook(() =>
      useAddGroupMember({
        targetTabId: 1,
        group,
        members: [],
        onFailure,
        onAdded,
      }),
    );

    act(() => {
      result.current.openModal();
      result.current.selectUser(candidate);
    });

    await act(async () => {
      await result.current.confirmAddMember();
    });

    expect(onFailure).toHaveBeenCalledWith({ code: 'forbidden' });
    expect(onAdded).not.toHaveBeenCalled();
    // Open, with the chosen user kept, so the reason is on screen and Add retries.
    expect(result.current.isOpen).toBe(true);
    expect(result.current.selectedUser).toEqual(candidate);

    api.addUserToGroup.mockResolvedValue({ success: true });
    await act(async () => {
      await result.current.confirmAddMember();
    });
    expect(onAdded).toHaveBeenCalledWith(candidate);
    expect(result.current.isOpen).toBe(false);
  });

  it('addMemberDirect adds a user with no selection/modal state involved', async () => {
    api.addUserToGroup.mockResolvedValue({ success: true });
    const onAdded = vi.fn();
    const { result } = renderHook(() =>
      useAddGroupMember({
        targetTabId: 1,
        group,
        members: [],
        onFailure: vi.fn(),
        onAdded,
      }),
    );

    await act(async () => {
      await result.current.addMemberDirect(candidate);
    });

    expect(api.addUserToGroup).toHaveBeenCalledWith(group.id, group.name, candidate);
    expect(onAdded).toHaveBeenCalledWith(candidate);
    expect(result.current.isOpen).toBe(false);
    expect(result.current.selectedUser).toBeNull();
  });

  it('surfaces a thrown error from the add request as a reason code, never its message', async () => {
    api.addUserToGroup.mockRejectedValue(new Error('Network down'));
    const onFailure = vi.fn();
    const { result } = renderHook(() =>
      useAddGroupMember({
        targetTabId: 1,
        group,
        members: [],
        onFailure,
        onAdded: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.addMemberDirect(candidate);
    });

    expect(onFailure).toHaveBeenCalledWith({ code: 'unreported' });
    expect(JSON.stringify(onFailure.mock.calls)).not.toContain('Network down');
  });
});
