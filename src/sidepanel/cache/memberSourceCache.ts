/**
 * @module sidepanel/cache/memberSourceCache
 * @description Session-scoped storage for computed member-source breakdowns, keyed by
 * group id. Read-only consumers, such as each row's compact meter, show the split
 * without recomputing it.
 *
 * @remarks
 * - The analysis costs `ceil(N/200)` requests, so it runs only on an explicit user action.
 * - The split is one-way. {@link writeMemberSource} is called only by
 *   `sidepanel/hooks/useGroupSource`. The read helpers have no API access at all, so no
 *   consumer here can trigger a fetch.
 *
 * @see docs/state-management.md
 */

import { peek, registerDerived, setEntry, subscribe, type EntityKey } from './entityCache';
import { cacheKeys, TTL_LONG } from './keys';
import type { MemberSourceBreakdown } from '../../shared/membership/groupSource';

/**
 * A breakdown is summarised from the group's member list, so it must not outlive
 * it: any path invalidating `groupMembers` for a group also drops that group's
 * breakdown. Declared beside the derived cache rather than at whichever call site
 * happens to invalidate first.
 */
registerDerived('memberSource', 'groupMembers');

/**
 * How long a computed breakdown stays presentable. Longer than the cache default
 * because the analysis is expensive and a split does not churn minute to minute.
 */
export const MEMBER_SOURCE_TTL = TTL_LONG;

/**
 * The entity-cache key a group's breakdown is stored under.
 *
 * @returns A composite key, so `invalidate(['memberSource'])` drops them all.
 */
export function memberSourceKey(groupId: string): EntityKey {
  return cacheKeys.memberSource(groupId);
}

/**
 * Read a group's already-computed member-source breakdown. Never fetches.
 *
 * @returns The breakdown, or `null` on a miss or past {@link MEMBER_SOURCE_TTL}.
 */
export function readMemberSource(groupId: string): MemberSourceBreakdown | null {
  return peek<MemberSourceBreakdown>(memberSourceKey(groupId));
}

/** Bank a freshly computed breakdown for a group and notify every reader. */
export function writeMemberSource(groupId: string, breakdown: MemberSourceBreakdown): void {
  setEntry(memberSourceKey(groupId), breakdown, { ttl: MEMBER_SOURCE_TTL });
}

/**
 * Subscribe to writes and invalidations of one group's breakdown.
 *
 * @returns An unsubscribe function.
 */
export function subscribeMemberSource(groupId: string, callback: () => void): () => void {
  return subscribe(memberSourceKey(groupId), callback);
}
