/**
 * @module sidepanel/hooks/useOktaApi/groupAnalysis
 * @description Group comparison and cross-group user search.
 *
 * @remarks
 * - `compareGroups` is all-or-nothing: it throws rather than return overlap figures computed
 *   from some of the groups.
 * - `searchUserAcrossGroups` is a pure in-memory search over an already-loaded member cache.
 *
 * @see docs/architecture.md
 */

import type { OktaUser, GroupComparisonResult } from '../../../shared/types';
import type { CoreApi } from './core';

/** Paginated group-member fetch injected into the analysis operations. */
type GetAllGroupMembers = (groupId: string, options?: { planId?: string }) => Promise<OktaUser[]>;

/**
 * Build group-analysis operations (comparison, cross-group search).
 *
 * @param coreApi - The transport; only its `runOperation` is used, to run the
 * comparison's member walks as one tracked batch.
 * @param getAllGroupMembers - Paginated member fetch (from
 * `createGroupMemberOperations`); the only operation here that hits the API.
 * @returns `{ compareGroups, searchUserAcrossGroups }`.
 */
export function createGroupAnalysisOperations(
  coreApi: Pick<CoreApi, 'runOperation'>,
  getAllGroupMembers: GetAllGroupMembers,
) {
  /**
   * Compare 2-5 groups to find overlapping and unique members.
   *
   * Every uncached group's member walk runs as one item of a
   * {@link CoreApi.runOperation} batch, so the fan-out is tracked, cancellable and
   * paced like any other multi-call operation. A comparison is all-or-nothing: if
   * any group's members could not be read, it throws rather than return overlap
   * figures computed from some of the groups.
   *
   * @param groups - The 2-5 `{ id, name }` groups to compare (throws outside that range).
   * @param onProgress - Called as each group's members land, with `(loaded, total, message)`.
   * @param memberCache - Optional id → members cache; hits skip the fetch and misses populate it.
   * @returns A {@link GroupComparisonResult} with the full intersection, per-group
   * uniques, each pair's overlap, and the total distinct user count.
   * @throws {Error} When `groups` holds fewer than 2 or more than 5 entries, or when the
   * member walks were cancelled, failed or skipped (`Group comparison incomplete`).
   * @remarks The only API cost is one paginated member fetch per uncached group.
   */
  const compareGroups = async (
    groups: Array<{ id: string; name: string }>,
    onProgress?: (current: number, total: number, message?: string) => void,
    memberCache?: Map<string, OktaUser[]>,
  ): Promise<GroupComparisonResult> => {
    if (groups.length < 2 || groups.length > 5) {
      throw new Error('Select 2-5 groups to compare');
    }

    const membersById = new Map<string, OktaUser[]>();
    const toRead: Array<{ id: string; name: string }> = [];
    for (const group of groups) {
      const cached = memberCache?.get(group.id);
      if (cached) membersById.set(group.id, cached);
      else toRead.push(group);
    }
    let loaded = membersById.size;
    if (loaded > 0) onProgress?.(loaded, groups.length);

    if (toRead.length > 0) {
      const outcome = await coreApi.runOperation(
        'Compare group members',
        toRead,
        async ({ id, name }, _index, planId) => {
          // The member walks share this operation's plan rather than opening one
          // each, so a comparison is one row in the activity bar (as ruleImpact does).
          const members = await getAllGroupMembers(id, { planId });
          membersById.set(id, members);
          memberCache?.set(id, members);
          loaded += 1;
          onProgress?.(loaded, groups.length, `Loaded members for ${name}`);
          return members.length;
        },
        { stopOnError: () => true, plan: { endpoint: '/api/v1/groups', method: 'GET' } },
      );
      if (outcome.cancelled || outcome.failed > 0 || outcome.skipped > 0) {
        throw new Error('Group comparison incomplete');
      }
    }

    const groupMembers = new Map<string, Set<string>>();
    const groupInfo: GroupComparisonResult['groups'] = [];
    for (const { id, name } of groups) {
      const userIds = new Set((membersById.get(id) ?? []).map((m) => m.id));
      groupMembers.set(id, userIds);
      groupInfo.push({ id, name, memberCount: userIds.size });
    }

    // Users in ALL groups.
    const allSets = Array.from(groupMembers.values());
    const intersection = [...allSets[0]].filter((userId) => allSets.every((s) => s.has(userId)));

    // Users in exactly one group.
    const uniqueMembers: Record<string, string[]> = {};
    for (const [groupId, members] of groupMembers) {
      const otherSets = Array.from(groupMembers.entries())
        .filter(([id]) => id !== groupId)
        .map(([, s]) => s);

      uniqueMembers[groupId] = [...members].filter(
        (userId) => !otherSets.some((s) => s.has(userId)),
      );
    }

    const allUsers = new Set<string>();
    for (const members of groupMembers.values()) {
      for (const userId of members) {
        allUsers.add(userId);
      }
    }

    // Members each pair shares, from complete member lists only.
    const pairwiseOverlap: Record<string, Record<string, number>> = {};
    for (const [a, setA] of groupMembers) {
      pairwiseOverlap[a] = {};
      for (const [b, setB] of groupMembers) {
        if (a === b) continue;
        let shared = 0;
        for (const userId of setA) if (setB.has(userId)) shared += 1;
        pairwiseOverlap[a][b] = shared;
      }
    }

    return {
      groups: groupInfo,
      intersection,
      uniqueMembers,
      pairwiseOverlap,
      totalUniqueUsers: allUsers.size,
    };
  };

  /**
   * Find users matching a query across an already-loaded group-members cache.
   *
   * @param query - Case-insensitive substring matched against email/login/first/last/full name.
   * @param groupMembersCache - Map of groupId → members to search.
   * @param groupNames - Map of groupId → display name for labeling results.
   * @returns One `{ groupId, groupName, user }` per user-in-group match, de-duplicated per pair.
   * @remarks Pure in-memory operation, with no API calls.
   */
  const searchUserAcrossGroups = (
    query: string,
    groupMembersCache: Map<string, OktaUser[]>,
    groupNames: Map<string, string>,
  ): Array<{ groupId: string; groupName: string; user: OktaUser }> => {
    const q = query.toLowerCase();
    const results: Array<{ groupId: string; groupName: string; user: OktaUser }> = [];
    const seenUserGroups = new Set<string>();

    for (const [groupId, members] of groupMembersCache) {
      for (const user of members) {
        const matches =
          user.profile.email?.toLowerCase().includes(q) ||
          user.profile.login?.toLowerCase().includes(q) ||
          user.profile.firstName?.toLowerCase().includes(q) ||
          user.profile.lastName?.toLowerCase().includes(q) ||
          `${user.profile.firstName} ${user.profile.lastName}`.toLowerCase().includes(q);

        if (matches) {
          const key = `${user.id}_${groupId}`;
          if (!seenUserGroups.has(key)) {
            seenUserGroups.add(key);
            results.push({
              groupId,
              groupName: groupNames.get(groupId) || groupId,
              user,
            });
          }
        }
      }
    }

    return results;
  };

  return {
    compareGroups,
    searchUserAcrossGroups,
  };
}
