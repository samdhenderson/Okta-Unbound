/**
 * @module shared/snapshot/types
 * @description Shapes for the background-owned org snapshot.
 *
 * Kept separate from the store so the sync engine, the panel read path and the
 * store's own tests share one vocabulary without importing IndexedDB code.
 */

/**
 * The collections the snapshot holds. Group membership is **not** among them:
 * it is the largest and most personal collection in an org, and the snapshot's
 * questions are served by counts (`expand=stats`) instead.
 */
export type SnapshotCollection = 'groups' | 'apps' | 'rules' | 'appGroups';

/** Every collection name, for iteration (e.g. clearing an origin). */
export const SNAPSHOT_COLLECTIONS: readonly SnapshotCollection[] = [
  'groups',
  'apps',
  'rules',
  'appGroups',
] as const;

/**
 * One stored entity. The Okta payload is nested under `entity` rather than
 * spread, so an Okta field named `id` or `origin` can never collide with the
 * compound key. `entity` holds the zod-parsed row, never a raw response body.
 */
export interface SnapshotRecord<T = unknown> {
  /** Org origin this row belongs to, e.g. `https://example.okta.com`. */
  origin: string;
  /** Okta entity id; unique within the origin, and globally in practice. */
  id: string;
  /** The validated entity. */
  entity: T;
  /** Epoch millis this row was last written by a sync. */
  syncedAt: number;
}

/**
 * Per-`(origin, collection)` sync bookkeeping — the record that decides which
 * sync mode may run next.
 */
export interface SyncMeta {
  /** Org origin. */
  origin: string;
  /** Which collection this describes. */
  collection: SnapshotCollection;
  /**
   * Epoch millis the last **complete** full walk finished, or `null` if none ever
   * has. A walk that was interrupted does not set this — see {@link complete}.
   */
  lastFullWalkAt: number | null;
  /** Epoch millis of the last delta sync, or `null`. */
  lastDeltaAt: number | null;
  /**
   * The highest `lastUpdated` observed across stored rows, as the ISO string Okta
   * returned it. This is the operand of the delta's `search=lastUpdated gt "…"`.
   *
   * Held as a string, not a `Date`: it is re-sent to Okta verbatim, and a
   * round-trip through `Date` risks changing the precision Okta echoed.
   */
  watermark: string | null;
  /**
   * The row count Okta last reported via `x-total-count`, or `null` when it has
   * never been observed. `null` is **unknown**, never zero.
   */
  itemCount: number | null;
  /**
   * Resume point for an interrupted walk (the next page URL), or `null` when no
   * walk is in progress. Persisted because an MV3 worker can suspend mid-walk.
   */
  cursor: string | null;
  /**
   * Epoch millis the in-progress full walk began, or `null` when none is. The
   * **mark** half of mark-and-sweep: every row the walk writes is stamped with
   * it, and on completion every older row is swept. A resumed walk reuses the
   * same value, so resuming needs no memory of which ids earlier pages returned.
   */
  walkStartedAt: number | null;
  /**
   * Whether this org honours `search=lastUpdated gt`. `null` means not yet
   * probed; `false` means the org full-walks from here on.
   */
  deltaSupported: boolean | null;
  /**
   * Whether the last walk finished. A partial snapshot must never be served as
   * the whole org, so readers check this rather than assuming.
   */
  complete: boolean;
  /**
   * The failing page's HTTP status from this collection's most recent sync
   * attempt (`WalkOutcome.status`), or `null` when that attempt succeeded or
   * reported no status.
   *
   * Overwritten on **every** sync attempt, success or failure — never merged or
   * left stale, because `components/home/orgFigures.ts` reads it to name a
   * 401/403 to an admin.
   */
  status: number | null;
  /**
   * The `CollectionSpec.parseVersion` the stored rows were last **completely**
   * walked at, or absent when that is not knowable. It records what the walk
   * asked Okta for and what it did with the answer — never the database layout
   * (`DB_VERSION`) and never what a reader does with a row it has. A mismatch
   * makes the next sync attempt a full walk, once; rows stay readable meanwhile.
   *
   * **`undefined` means the same as `null`: not knowable, treated as a
   * mismatch.** Read it through `readParseVersion`, so the two spellings of "no
   * version" collapse in one place.
   *
   * Written **only when a walk completes**: half a collection at the new version
   * would be indistinguishable from a whole one.
   */
  parseVersion?: number | null;
  /**
   * For a **sharded** collection, the shard keys already walked under the
   * current {@link walkStartedAt} mark. A sharded walk is N independent walks
   * with no single next-page URL, so the shard is the resume unit instead of
   * `cursor`. Empty for every single-URL collection.
   */
  completedShards: string[];
}

/**
 * The verdict of a drift check. `unknown` is distinct from `in-sync` because a
 * missing `x-total-count` is an absence of evidence, not evidence of agreement.
 */
export type DriftVerdict = 'in-sync' | 'drifted' | 'unknown';

/**
 * Separator between a shard key and an entity id in a sharded collection's
 * storage key, shared by the sync engine that composes it and the read path
 * that takes it apart. `::` cannot occur inside an Okta id, so the split is
 * unambiguous.
 */
export const SHARD_KEY_SEPARATOR = '::';

/**
 * Recover the shard and entity halves of a sharded collection's storage key.
 *
 * @returns The two halves, or `null` when the id is not a sharded key.
 */
export function splitShardedId(id: string): { shardKey: string; entityId: string } | null {
  const at = id.indexOf(SHARD_KEY_SEPARATOR);
  if (at <= 0) return null;
  const entityId = id.slice(at + SHARD_KEY_SEPARATOR.length);
  if (entityId === '') return null;
  return { shardKey: id.slice(0, at), entityId };
}
