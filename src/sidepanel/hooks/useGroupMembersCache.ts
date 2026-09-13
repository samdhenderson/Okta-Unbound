/**
 * @module sidepanel/hooks/useGroupMembersCache
 * @description Shared, lazily-populated cache of group members for the Groups tab.
 *
 * A single member cache (`groupId → OktaUser[]`) that the export and compare
 * features both read from and fill in, plus the helper that fetches members into
 * it.
 *
 * Fetches are backed by the module-level entity cache under the same
 * `['groupMembers', groupId]` key `GroupOverview` uses, so members loaded in one
 * place (overview navigation, export, compare) are served from memory everywhere
 * else — switching tabs no longer refetches data already in memory.
 */

import { useState, useRef, useCallback } from 'react';
import { useOktaApi } from './useOktaApi';
import { getOrFetch } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import type { OktaUser } from '../../shared/types';

type OktaApi = ReturnType<typeof useOktaApi>;

/**
 * Owns the shared `groupMembersCache` that export and compare build up.
 *
 * @param api - The Okta API surface from {@link useOktaApi} (captured in a render-time ref; see below).
 * @returns `groupMembersCache` and `fetchMembers`.
 *
 * `apiRef` is assigned during render (NOT in an effect): `useOktaApi` returns a
 * fresh object with fresh method identities every render, so a ref updated in an
 * effect would lag by one commit and the first fetch after a targetTabId change
 * would call a stale closure. Assigning during render is what lets `fetchMembers`
 * stay `useCallback([])` yet always hit the current api. Do not move this into a
 * useEffect.
 */
export function useGroupMembersCache(api: OktaApi) {
  const [groupMembersCache, setGroupMembersCache] = useState<Map<string, OktaUser[]>>(new Map());

  const apiRef = useRef(api);
  // Intentionally assigned during render (see the hook doc): an effect would lag
  // api by one commit and break the "always uses the current targetTabId" guarantee.
  // eslint-disable-next-line react-hooks/refs
  apiRef.current = api;

  const fetchMembers = useCallback(async (groupId: string) => {
    // Shared entity-cache key with GroupOverview (`['groupMembers', groupId]`):
    // a fresh entry is served with no network call, and concurrent fetches for
    // the same group coalesce onto one request.
    const members = await getOrFetch<OktaUser[]>(cacheKeys.groupMembers(groupId), () =>
      apiRef.current.getAllGroupMembers(groupId),
    );
    // Populate the local Map state (what compare renders from).
    setGroupMembersCache((prev) => {
      const next = new Map(prev);
      next.set(groupId, members);
      return next;
    });
    return members;
  }, []);

  return { groupMembersCache, fetchMembers };
}
