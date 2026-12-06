/**
 * @module sidepanel/components/entityActivity/doneBy/groupCounts
 * @description Group member counts for the Done-by picture, read from the org snapshot the
 * background already holds. It makes zero requests.
 *
 * @remarks
 * - A group the snapshot does not hold, or holds without stats, has no count. It is absent,
 *   never zero.
 *
 * @see docs/activity.md
 */
import { useMemo } from 'react';
import { useOrgSnapshot } from '../../../cache/useOrgSnapshot';
import type { RawOktaGroup } from '../../groups/groupSummary';

/** Member counts by group id, and when the snapshot last read every group. */
export interface SnapshotGroupCounts {
  /** The count Okta reported, for groups the snapshot holds with stats. */
  counts: ReadonlyMap<string, number>;
  /** Epoch ms of the last full walk of groups, or `null` when never. */
  walkedAt: number | null;
}

/**
 * Read member counts from the snapshot. Never syncs.
 *
 * @param origin - The connected org's origin; `null` reads nothing.
 */
export function useSnapshotGroupCounts(origin: string | null): SnapshotGroupCounts {
  const { rows, lastFullWalkAt } = useOrgSnapshot<RawOktaGroup>('groups', origin, null, {
    enabled: false,
  });
  return useMemo(() => {
    const counts = new Map<string, number>();
    for (const group of rows) {
      const count = group._embedded?.stats?.usersCount;
      if (group.id && typeof count === 'number') counts.set(group.id, count);
    }
    return { counts, walkedAt: lastFullWalkAt };
  }, [rows, lastFullWalkAt]);
}
