/**
 * @module sidepanel/hooks/useUserComparison.contextGroups.test
 * @description The baseline user's group list is evidence, and an unread one blocks.
 *
 * Every claim the comparison makes — the buckets, the similarity figure, the
 * cause worklist, the rule-read chips — is answered from the two users' group
 * lists. The rule evaluator answers `isMemberOf*` two-valued over the list it is
 * handed, so an unread list forwarded as `[]` does not weaken those claims, it
 * inverts them: every clause resolves a confident `false`, and the worklist goes
 * on to recommend adding the user to groups they may already hold.
 *
 * Under test is the wiring, not the evaluator: `accessCause` has always accepted
 * an absent context and withheld on it. What it never received was the absence.
 * Every hook this one composes is stubbed, because none of them is the subject.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { GroupMembership, OktaUser } from '../../shared/types';

vi.mock('./useUserSearch', () => ({
  useUserSearch: () => ({
    searchQuery: '',
    setSearchQuery: vi.fn(),
    searchResults: [],
    isSearching: false,
    clearSearch: vi.fn(),
  }),
}));

// The COMPARED side. It stays unread here because no compared user is picked —
// which is the search phase, and must not be mistaken for the failure below.
vi.mock('./useUserMemberships', () => ({
  useUserMemberships: () => ({
    memberships: undefined,
    isLoading: false,
    error: null,
    rules: { status: 'unresolved' },
    loadMemberships: vi.fn(),
    clearMemberships: vi.fn(),
  }),
}));

vi.mock('./useComparisonApps', () => ({
  useComparisonApps: () => ({
    contextApps: [],
    comparedApps: [],
    isLoadingApps: false,
    appsLoaded: false,
    appsIncomplete: true,
    resetApps: vi.fn(),
  }),
}));

vi.mock('./useGroupCopy', () => ({
  useGroupCopy: () => ({
    addedToContextIds: new Set<string>(),
    addedToComparedIds: new Set<string>(),
    addingGroupId: null,
    addError: null,
    setAddError: vi.fn(),
    addToContext: vi.fn(),
    addToCompared: vi.fn(),
    resetCopyState: vi.fn(),
    resetForChangeUser: vi.fn(),
  }),
}));

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => ({ getUserProfileSchema: vi.fn(async () => null) }),
}));

vi.mock('./useProfileDisplayConfig', () => ({
  useProfileDisplayConfig: () => ({ config: { hidden: [], order: [] }, update: vi.fn() }),
}));

vi.mock('../cache/useEntityQuery', () => ({
  useEntityQuery: () => ({ data: null, isLoading: false, error: null, refetch: vi.fn() }),
}));

vi.mock('./useGroupNameResolver', () => ({
  useGroupNameResolver: () => ({ resolveGroupName: () => undefined, request: vi.fn() }),
}));

vi.mock('./useComparisonProfileEdit', () => ({
  useComparisonProfileEdit: () => ({ context: null, compared: null, pending: null }),
}));

import { useUserComparison } from './useUserComparison';

const contextUser: OktaUser = {
  id: '00uFAKE0001',
  status: 'ACTIVE',
  profile: {
    login: 'alice@example.com',
    email: 'alice@example.com',
    firstName: 'Alice',
    lastName: 'Baseline',
  },
};

const options = (contextGroups: GroupMembership[] | undefined) => ({
  isActive: true,
  contextUser,
  contextGroups,
  targetTabId: 1,
  oktaOrigin: 'https://example.okta.com',
  onGroupsChanged: vi.fn(),
});

describe("the baseline user's groups are evidence, not a default", () => {
  it('blocks the comparison when they were never read', () => {
    const { result } = renderHook(() => useUserComparison(options(undefined)));

    // Blocking, and it names whose list is missing — the view replaces its whole
    // body with this rather than diffing against nothing.
    expect(result.current.loadError).toBe(
      'Alice Baseline’s groups could not be read, so there is nothing to compare against.',
    );
  });

  it('runs on a list that was read and came back empty', () => {
    // Non-vacuity: `[]` is a real answer — this user is in no groups — and must
    // not block. If it did, the case above would be proving nothing but that
    // falsy-empty blocks.
    const { result } = renderHook(() => useUserComparison(options([])));

    expect(result.current.loadError).toBeNull();
  });
});
