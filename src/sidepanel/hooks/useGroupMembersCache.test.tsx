/**
 * Tests for `useGroupMembersCache`: the fetch path is backed by the shared
 * entity cache (same `['groupMembers', groupId]` key GroupOverview uses), so a
 * second fetch for the same group is served from memory with no network call.
 *
 * The bulk-removal cases that used to sit here went with their subject: the hook's
 * `removeUserFromGroups` wrapper was deleted along with the Cross-search panel,
 * its only caller. The serial-DELETE contract itself is still pinned, one layer
 * down, by `useOktaApi/groupMembers.test.ts`.
 *
 * Fixtures use only fake placeholders (`00uFAKE…`, `00gFAKE…`, `example.com`)
 * per CLAUDE.md.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGroupMembersCache } from './useGroupMembersCache';
import type { useOktaApi } from './useOktaApi';
import { peek } from '../cache/entityCache';
import type { OktaUser } from '../../shared/types';

type OktaApi = ReturnType<typeof useOktaApi>;

/** A schema-valid member fixture. */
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

/** Build a fake useOktaApi surface with just the operations this hook touches. */
function makeApi(overrides: Partial<Record<keyof OktaApi, unknown>> = {}): OktaApi {
  return {
    getAllGroupMembers: vi.fn().mockResolvedValue([member]),
    ...overrides,
  } as unknown as OktaApi;
}

describe('useGroupMembersCache', () => {
  it('serves a second fetch for the same group from the entity cache (one network call)', async () => {
    const getAllGroupMembers = vi.fn().mockResolvedValue([member]);
    const api = makeApi({ getAllGroupMembers });
    const { result } = renderHook(() => useGroupMembersCache(api));

    await act(async () => {
      await result.current.fetchMembers('00gFAKE1');
    });
    await act(async () => {
      await result.current.fetchMembers('00gFAKE1');
    });

    expect(getAllGroupMembers).toHaveBeenCalledTimes(1);
    expect(result.current.groupMembersCache.get('00gFAKE1')).toEqual([member]);
  });

  it('writes under the same key GroupOverview reads (["groupMembers", groupId])', async () => {
    const api = makeApi();
    const { result } = renderHook(() => useGroupMembersCache(api));

    await act(async () => {
      await result.current.fetchMembers('00gFAKE1');
    });

    expect(peek<OktaUser[]>(['groupMembers', '00gFAKE1'])).toEqual([member]);
  });
});
