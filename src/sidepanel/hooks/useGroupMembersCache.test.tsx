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
import { peek, peekEntry, setEntry } from '../cache/entityCache';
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

  /*
    RETARGETED. This case used to pin the opposite: a stale roster served at once
    (stale-while-revalidate). Export and compare build records from this map, and a record must not
    be built from a roster past its TTL, so the hook went back to waiting. The
    serve-stale-then-revalidate mechanism stays pinned in `entityCache.test.ts`.
  */
  it('never hands export or compare a stale roster: it waits for the fresh walk', async () => {
    vi.useFakeTimers();
    try {
      const fresher: OktaUser = { ...member, id: '00uFAKE2' };
      setEntry(['groupMembers', '00gFAKE9'], [member], { ttl: 1000 });
      vi.advanceTimersByTime(1500);

      let release!: (members: OktaUser[]) => void;
      const getAllGroupMembers = vi.fn(
        () =>
          new Promise<OktaUser[]>((resolve) => {
            release = resolve;
          }),
      );
      const { result } = renderHook(() => useGroupMembersCache(makeApi({ getAllGroupMembers })));

      let served: OktaUser[] | null = null;
      let pending: Promise<OktaUser[]> = Promise.resolve([]);
      act(() => {
        pending = result.current.fetchMembers('00gFAKE9').then((m) => (served = m));
      });
      await vi.waitFor(() => expect(getAllGroupMembers).toHaveBeenCalledTimes(1));
      // The stale entry was not handed over while the walk is still running.
      expect(served).toBeNull();
      expect(result.current.groupMembersCache.has('00gFAKE9')).toBe(false);

      await act(async () => {
        release([member, fresher]);
        await pending;
      });
      expect(served).toEqual([member, fresher]);
      expect(result.current.groupMembersCache.get('00gFAKE9')).toEqual([member, fresher]);
      expect(getAllGroupMembers).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('publishes each page as a partial entry while the caller waits for the whole set', async () => {
    let publish!: (soFar: OktaUser[]) => void;
    let finish!: (members: OktaUser[]) => void;
    const getAllGroupMembers = vi.fn(
      (_groupId: string, options: { onPage?: (soFar: OktaUser[]) => void } = {}) =>
        new Promise<OktaUser[]>((resolve) => {
          publish = (soFar) => options.onPage?.(soFar);
          finish = resolve;
        }),
    );
    const { result } = renderHook(() => useGroupMembersCache(makeApi({ getAllGroupMembers })));

    let pending: Promise<OktaUser[]> = Promise.resolve([]);
    act(() => {
      pending = result.current.fetchMembers('00gFAKE8');
    });
    await vi.waitFor(() => expect(getAllGroupMembers).toHaveBeenCalled());
    publish([member]);

    expect(peekEntry(['groupMembers', '00gFAKE8'])).toMatchObject({
      data: [member],
      complete: false,
    });
    expect(result.current.groupMembersCache.has('00gFAKE8')).toBe(false);

    await act(async () => {
      finish([member]);
      await pending;
    });
    expect(result.current.groupMembersCache.get('00gFAKE8')).toEqual([member]);
  });
});
