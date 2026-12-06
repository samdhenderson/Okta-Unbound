/**
 * @module shared/snapshot/orgSnapshotStore
 * @description IndexedDB-backed org inventory, owned by the background worker. Reach for
 * `orgSnapshotStore` to read or write the stored groups, apps, rules and app-group assignments.
 *
 * @remarks
 * - Rows are scoped by org origin, with a {@link SyncMeta} record per `(origin, collection)`.
 * - Follows the `shared/storage/auditStore` pattern: lazy connection, exported singleton, and
 *   every failure logged and swallowed. A snapshot is an optimisation, so a broken database
 *   degrades the panel to a live fetch rather than breaking it. Reads degrade to `[]` or
 *   `null`, writes to a no-op.
 * - `shared/snapshot/syncMeta` holds the pure freshness decisions.
 * - The store persists `SyncMeta.parseVersion` (see `shared/snapshot/parseVersion`) like any
 *   other meta field. `DB_VERSION` does not move for it, because a mismatch is resolved by
 *   re-walking, not by a migration.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { createLogger } from '../utils/logger';
import { emptySyncMeta } from './syncMeta';
import {
  SNAPSHOT_COLLECTIONS,
  type SnapshotCollection,
  type SnapshotRecord,
  type SyncMeta,
} from './types';

const log = createLogger('OrgSnapshotStore');

const DB_NAME = 'okta-unbound-snapshot';
const DB_VERSION = 1;
const META_STORE = 'syncMeta';

/** Compound primary key for an entity row: `[origin, id]`. */
type EntityKey = [string, string];
/** Compound primary key for a meta row: `[origin, collection]`. */
type MetaKey = [string, string];

interface EntityStore {
  key: EntityKey;
  value: SnapshotRecord;
  indexes: { origin: string };
}

interface SnapshotDB extends DBSchema {
  groups: EntityStore;
  apps: EntityStore;
  rules: EntityStore;
  appGroups: EntityStore;
  syncMeta: { key: MetaKey; value: SyncMeta };
}

/**
 * A caught value reduced to a loggable reason, so no raw caught value (and no
 * payload riding along in one) reaches a log line.
 *
 * @returns Its message, or a fixed label for a non-`Error` throw.
 */
function errorReason(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown';
}

/**
 * The org snapshot. Prefer the exported {@link orgSnapshotStore} singleton over
 * constructing instances: the connection is per-instance and there is no reason
 * to hold two.
 */
class OrgSnapshotStore {
  private dbPromise: Promise<IDBPDatabase<SnapshotDB>> | null = null;

  private async getDB(): Promise<IDBPDatabase<SnapshotDB>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<SnapshotDB>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          for (const collection of SNAPSHOT_COLLECTIONS) {
            if (!db.objectStoreNames.contains(collection)) {
              const store = db.createObjectStore(collection, { keyPath: ['origin', 'id'] });
              // Every read is "this origin's rows"; the compound primary key
              // alone cannot serve that without a key range, and a key range
              // would drag IDBKeyRange into environments that lack it.
              store.createIndex('origin', 'origin');
            }
          }
          if (!db.objectStoreNames.contains(META_STORE)) {
            db.createObjectStore(META_STORE, { keyPath: ['origin', 'collection'] });
          }
        },
      });
    }
    return this.dbPromise;
  }

  /**
   * Every stored entity of one collection for one org, unwrapped from its
   * {@link SnapshotRecord} envelope. Use {@link countCollection} when only the
   * size matters.
   *
   * @returns The stored entities in no guaranteed order; `[]` on any failure
   * (logged, never thrown).
   */
  async getCollection<T>(collection: SnapshotCollection, origin: string): Promise<T[]> {
    try {
      const db = await this.getDB();
      const rows = await db.getAllFromIndex(collection, 'origin', origin);
      return rows.map((row) => row.entity as T);
    } catch (error) {
      log.error('Failed to read collection', { code: 'snapshot_read_failed', collection });
      log.debug('Snapshot read error detail', { reason: errorReason(error) });
      return [];
    }
  }

  /**
   * Every stored **record** of one collection for one org, envelope included,
   * for a collection whose key is composed rather than copied from `row.id`.
   * `appGroups` keys rows `${appId}::${groupId}`, so the app an assignment
   * belongs to exists in the key and nowhere in the entity. Prefer
   * {@link getCollection} everywhere else.
   *
   * @returns The stored records; `[]` on any failure (logged, never thrown).
   */
  async getRecords<T>(
    collection: SnapshotCollection,
    origin: string,
  ): Promise<SnapshotRecord<T>[]> {
    try {
      const db = await this.getDB();
      const rows = await db.getAllFromIndex(collection, 'origin', origin);
      return rows as SnapshotRecord<T>[];
    } catch (error) {
      log.error('Failed to read collection records', {
        code: 'snapshot_read_failed',
        collection,
      });
      log.debug('Snapshot read error detail', { reason: errorReason(error) });
      return [];
    }
  }

  /**
   * How many rows one org has stored for a collection. The left-hand side of
   * the drift check, so it counts what is stored rather than trusting
   * {@link SyncMeta.itemCount}.
   *
   * @returns The row count; `0` on failure.
   */
  async countCollection(collection: SnapshotCollection, origin: string): Promise<number> {
    try {
      const db = await this.getDB();
      return (await db.getAllKeysFromIndex(collection, 'origin', origin)).length;
    } catch (error) {
      log.error('Failed to count collection', { code: 'snapshot_count_failed', collection });
      log.debug('Snapshot count error detail', { reason: errorReason(error) });
      return 0;
    }
  }

  /**
   * Insert or update rows for one org, in a single transaction.
   *
   * @param collection - Target collection.
   * @param origin - Org origin.
   * @param entities - Validated entities keyed by their Okta id.
   * @param now - Epoch millis stamped onto each row; injected so a page's rows
   * share one timestamp and tests stay deterministic.
   * @remarks One transaction per page, not per row, so the write keeps up with
   * the walk.
   */
  async upsertMany<T>(
    collection: SnapshotCollection,
    origin: string,
    entities: ReadonlyArray<{ id: string; entity: T }>,
    now: number,
  ): Promise<void> {
    if (entities.length === 0) return;
    try {
      const db = await this.getDB();
      const tx = db.transaction(collection, 'readwrite');
      await Promise.all(
        entities.map(({ id, entity }) =>
          tx.store.put({ origin, id, entity, syncedAt: now } as SnapshotRecord),
        ),
      );
      await tx.done;
    } catch (error) {
      log.error('Failed to upsert rows', {
        code: 'snapshot_upsert_failed',
        collection,
        count: entities.length,
      });
      log.debug('Snapshot upsert error detail', { reason: errorReason(error) });
    }
  }

  /**
   * Write one walk page: its rows and a patch to the collection's sync
   * bookkeeping, together in **one** readwrite transaction.
   *
   * @param collection - Target collection.
   * @param origin - Org origin.
   * @param entities - The page's validated entities keyed by their Okta id; may
   * be empty, when the page carried no usable row but its cursor still moves.
   * @param now - Epoch millis stamped onto each row (the walk's mark).
   * @param patch - Meta fields to change, merged as {@link patchMeta} merges.
   * @remarks The rows and the resume point land or fail together, so a cursor
   * can never point past rows that were not stored, and a page costs one
   * transaction instead of a row write plus a separate meta read and write.
   */
  async writePage<T>(
    collection: SnapshotCollection,
    origin: string,
    entities: ReadonlyArray<{ id: string; entity: T }>,
    now: number,
    patch: Partial<Omit<SyncMeta, 'origin' | 'collection'>>,
  ): Promise<void> {
    try {
      const db = await this.getDB();
      const tx = db.transaction([collection, META_STORE], 'readwrite');
      const rows = tx.objectStore(collection);
      const meta = tx.objectStore(META_STORE);
      const metaKey: MetaKey = [origin, collection];
      await Promise.all([
        ...entities.map(({ id, entity }) =>
          rows.put({ origin, id, entity, syncedAt: now } as SnapshotRecord),
        ),
        meta.get(metaKey).then((current) =>
          meta.put({
            ...(current ?? emptySyncMeta(origin, collection)),
            ...patch,
            origin,
            collection,
          }),
        ),
      ]);
      await tx.done;
    } catch (error) {
      log.error('Failed to write page', {
        code: 'snapshot_page_write_failed',
        collection,
        count: entities.length,
      });
      log.debug('Snapshot page write error detail', { reason: errorReason(error) });
    }
  }

  /**
   * Drop rows this org no longer has.
   *
   * @param collection - Target collection.
   * @param origin - Org origin.
   * @param ids - Okta ids to remove.
   * @remarks Only ever driven by a completed full walk or an explicit
   * invalidation, never inferred from a delta's silence.
   */
  async deleteIds(
    collection: SnapshotCollection,
    origin: string,
    ids: ReadonlyArray<string>,
  ): Promise<void> {
    if (ids.length === 0) return;
    try {
      const db = await this.getDB();
      const tx = db.transaction(collection, 'readwrite');
      await Promise.all(ids.map((id) => tx.store.delete([origin, id] as EntityKey)));
      await tx.done;
    } catch (error) {
      log.error('Failed to delete rows', {
        code: 'snapshot_delete_failed',
        collection,
        count: ids.length,
      });
      log.debug('Snapshot delete error detail', { reason: errorReason(error) });
    }
  }

  /**
   * Drop every row a completed full walk did not touch, and count what is left.
   *
   * @param collection - Target collection.
   * @param origin - Org origin.
   * @param walkStartedAt - The walk's mark; rows stamped earlier are swept.
   * @returns How many rows were swept, and how many this org still has stored.
   * On failure nothing is swept and `itemCount` is `null`: unknown, not zero.
   * @remarks The **sweep** half of mark-and-sweep. A full walk returns every row
   * the org still has, so an older `syncedAt` means the row is gone from Okta.
   * That is why a deletion is only ever concluded from a completed full walk.
   *
   * Sweeping by timestamp rather than by a set of seen ids is what makes a
   * **resumed** walk correct: the resumed pages carry the original mark.
   *
   * One cursor pass over the `origin` index in one transaction: each row is
   * either deleted or counted, so the survivors' count costs no second read.
   */
  async sweepStale(
    collection: SnapshotCollection,
    origin: string,
    walkStartedAt: number,
  ): Promise<{ swept: number; itemCount: number | null }> {
    try {
      const db = await this.getDB();
      const tx = db.transaction(collection, 'readwrite');
      let swept = 0;
      let itemCount = 0;
      let cursor = await tx.store.index('origin').openCursor(origin);
      while (cursor) {
        if (cursor.value.syncedAt < walkStartedAt) {
          await cursor.delete();
          swept += 1;
        } else {
          itemCount += 1;
        }
        cursor = await cursor.continue();
      }
      await tx.done;
      return { swept, itemCount };
    } catch (error) {
      log.error('Failed to sweep stale rows', { code: 'snapshot_sweep_failed', collection });
      log.debug('Snapshot sweep error detail', { reason: errorReason(error) });
      return { swept: 0, itemCount: null };
    }
  }

  /**
   * The ids one org currently has stored for a collection, for
   * {@link clearOrigin} and diagnostics. Reconciliation sweeps by timestamp
   * instead; see {@link sweepStale}.
   *
   * @returns The stored ids as a `Set`; empty on failure.
   */
  async getIds(collection: SnapshotCollection, origin: string): Promise<Set<string>> {
    try {
      const db = await this.getDB();
      const keys = await db.getAllKeysFromIndex(collection, 'origin', origin);
      return new Set(keys.map((key) => (key as EntityKey)[1]));
    } catch (error) {
      log.error('Failed to read ids', { code: 'snapshot_ids_failed', collection });
      log.debug('Snapshot id read error detail', { reason: errorReason(error) });
      return new Set();
    }
  }

  /**
   * Read a collection's sync bookkeeping.
   *
   * @returns The stored record, or a fresh {@link emptySyncMeta} when none
   * exists, including when the read failed, so a broken database presents as
   * "never synced" and the caller full-walks.
   */
  async getMeta(collection: SnapshotCollection, origin: string): Promise<SyncMeta> {
    try {
      const db = await this.getDB();
      const stored = await db.get(META_STORE, [origin, collection] as MetaKey);
      return stored ?? emptySyncMeta(origin, collection);
    } catch (error) {
      log.error('Failed to read sync meta', { code: 'snapshot_meta_read_failed', collection });
      log.debug('Snapshot meta read error detail', { reason: errorReason(error) });
      return emptySyncMeta(origin, collection);
    }
  }

  /**
   * Merge a patch into a collection's sync bookkeeping. A read-modify-write
   * rather than a whole-record put: callers update one axis at a time, and a
   * blind put would silently reset the others.
   *
   * @param patch - Fields to change; everything else is preserved.
   * @returns The record as written; on failure, the value it attempted to write.
   */
  async patchMeta(
    collection: SnapshotCollection,
    origin: string,
    patch: Partial<Omit<SyncMeta, 'origin' | 'collection'>>,
  ): Promise<SyncMeta> {
    const current = await this.getMeta(collection, origin);
    const merged: SyncMeta = { ...current, ...patch, origin, collection };
    try {
      const db = await this.getDB();
      await db.put(META_STORE, merged);
    } catch (error) {
      log.error('Failed to write sync meta', { code: 'snapshot_meta_write_failed', collection });
      log.debug('Snapshot meta write error detail', { reason: errorReason(error) });
    }
    return merged;
  }

  /**
   * Remove every row and every meta record for one org.
   *
   * @param origin - Org origin to forget.
   * @remarks Called when the connected org changes and on an explicit clear:
   * IndexedDB is plaintext, so one org's inventory must not outlive the session
   * entitled to see it.
   */
  async clearOrigin(origin: string): Promise<void> {
    for (const collection of SNAPSHOT_COLLECTIONS) {
      const ids = await this.getIds(collection, origin);
      await this.deleteIds(collection, origin, [...ids]);
      try {
        const db = await this.getDB();
        await db.delete(META_STORE, [origin, collection] as MetaKey);
      } catch (error) {
        log.error('Failed to clear sync meta', { code: 'snapshot_meta_clear_failed', collection });
        log.debug('Snapshot meta clear error detail', { reason: errorReason(error) });
      }
    }
    log.debug('Cleared snapshot for one origin');
  }
}

/** The shared org snapshot store. */
export const orgSnapshotStore = new OrgSnapshotStore();
