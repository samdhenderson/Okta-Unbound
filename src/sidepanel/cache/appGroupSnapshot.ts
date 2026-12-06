/**
 * @module sidepanel/cache/appGroupSnapshot
 * @description Reads app→group assignments the org snapshot has already walked, so a caller
 * does not re-ask Okta for an answer sitting on disk.
 *
 * @remarks
 * - Rows are keyed by app id and group id joined by `SHARD_KEY_SEPARATOR`, because Okta
 *   returns the group's id as the assignment's id and two apps assigning the same group would
 *   otherwise collide. `splitShardedId` is the only thing that takes that key apart.
 * - The snapshot walks this collection only for apps Okta flags `GROUP_PUSH`, so an app with
 *   no rows is an app nobody asked about, not an app with no assignments.
 * - The returned map carries only apps that have rows. Present means these are the
 *   assignments, absent means unknown: ask Okta. There is no third state and no inference.
 */

import { orgSnapshotStore } from '../../shared/snapshot/orgSnapshotStore';
import { splitShardedId } from '../../shared/snapshot/types';

/**
 * The app→group assignments the snapshot currently holds for one org.
 *
 * @param origin - Org origin. A null/empty origin returns an empty map rather
 * than reading across orgs: snapshot rows are origin-scoped, and an unscoped
 * read would file one org's assignments under another's question.
 * @returns App id → assigned group ids, for apps with stored rows only. Never
 * throws; a failed read is an empty map, which degrades to asking Okta.
 */
export async function readAppGroupsFromSnapshot(
  origin: string | null | undefined,
): Promise<Map<string, string[]>> {
  const byApp = new Map<string, string[]>();
  if (!origin) return byApp;

  const records = await orgSnapshotStore.getRecords('appGroups', origin);
  for (const record of records) {
    const split = splitShardedId(record.id);
    // A row whose id does not split is not attributable to an app, so it is
    // dropped rather than filed under a guessed key.
    if (!split) continue;
    const existing = byApp.get(split.shardKey);
    if (existing) existing.push(split.entityId);
    else byApp.set(split.shardKey, [split.entityId]);
  }

  return byApp;
}
