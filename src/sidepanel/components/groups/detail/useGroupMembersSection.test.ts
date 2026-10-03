/**
 * `useGroupMembersSection`'s roster read: a complete cache entry is the analyzed
 * roster at any age, so one that passes its TTL while the page is open must not
 * collapse to `[]` ("no members") on the next re-read.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { GroupSummary, OktaUser } from '../../../../shared/types';
import { resetEntityCache, setEntry } from '../../../cache/entityCache';
import { cacheKeys } from '../../../cache/keys';
import { useGroupMembersSection } from './useGroupMembersSection';

const group: GroupSummary = {
  id: '00gFAKEROSTER',
  name: 'Fake Roster',
  type: 'OKTA_GROUP',
  memberCount: 1,
  hasRules: false,
  ruleCount: 0,
};

const member: OktaUser = {
  id: '00uFAKE1',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Fake',
  },
};

const api = { removeUserFromGroup: vi.fn() };

describe('useGroupMembersSection roster read', () => {
  beforeEach(() => {
    resetEntityCache();
  });

  it('reads a complete roster that has passed its TTL rather than collapsing to none', () => {
    setEntry(cacheKeys.groupMembers(group.id), [member], { ttl: -1 });
    const { result } = renderHook(() => useGroupMembersSection(group, api, 'done'));
    expect(result.current.members).toEqual([member]);
  });

  it('withholds the roster until the analysis is done', () => {
    setEntry(cacheKeys.groupMembers(group.id), [member]);
    const { result } = renderHook(() => useGroupMembersSection(group, api, 'loading'));
    expect(result.current.members).toBeNull();
  });
});
