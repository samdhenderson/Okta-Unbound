/**
 * @module sidepanel/hooks/useGroupMembersCache
 * @description Shared, lazily-populated cache of group members for the Groups tab.
 *
 * @remarks
 * - One member cache (`groupId → OktaUser[]`) that the export and compare features both
 *   read from and fill in, plus the helper that fetches members into it.
 * - Fetches are backed by the module-level entity cache under the same
 *   `['groupMembers', groupId]` key `GroupOverview` uses. Members loaded in one place
 *   (overview navigation, export, compare) are served from memory everywhere else, so
 *   switching tabs does not refetch data already in memory.
 */

import { useState, useRef, useCallback } from 'react';
import { useOktaApi } from './useOktaApi';
import { getOrFetch, type FetchFlight } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import type { OktaUser } from '../../shared/types';

type OktaApi = ReturnType<typeof useOktaApi>;

/**
 * Owns the shared `groupMembersCache` that export and compare build up.
 *
 * @remarks
 * - `apiRef` is assigned during render, not in an effect: `useOktaApi` returns fresh method
 *   identities every render, so a ref updated in an effect would lag by one commit and the
 *   first fetch after a `targetTabId` change would call a stale closure. Do not move it into
 *   a `useEffect`.
 */
export function useGroupMembersCache(api: OktaApi) {
  const [groupMembersCache, setGroupMembersCache] = useState<Map<string, OktaUser[]>>(new Map());

  const apiRef = useRef(api);
  // Assigned during render (see the hook doc): an effect would lag api by one
  // commit and break the "always uses the current targetTabId" guarantee.
  // eslint-disable-next-line react-hooks/refs
  apiRef.current = api;

  const fetchMembers = useCallback(async (groupId: string) => {
    // Shared entity-cache key with GroupOverview (`['groupMembers', groupId]`):
    // a fresh entry is served with no network call, and concurrent fetches for
    // the same group coalesce onto one request. Each page is published as a
    // partial entry, so a roster open on this group paints while the walk runs.
    //
    // Never stale: export and compare build records from this map, and a record is
    // never built from a roster past its TTL — a stale entry waits for the walk.
    const members = await getOrFetch<OktaUser[]>(
      cacheKeys.groupMembers(groupId),
      ({ setPartial }: FetchFlight<OktaUser[]>) =>
        apiRef.current.getAllGroupMembers(groupId, { onPage: setPartial }),
    );
    setGroupMembersCache((prev) => {
      const next = new Map(prev);
      next.set(groupId, members);
      return next;
    });
    return members;
  }, []);

  return { groupMembersCache, fetchMembers };
}
