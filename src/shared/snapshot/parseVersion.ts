/**
 * @module shared/snapshot/parseVersion
 * @description Whether a stored collection was written by the walk this build ships. Reach
 * for it to decide if a collection needs one re-walk because the walk changed.
 *
 * @remarks
 * - Each collection spec carries a `parseVersion` covering what the walk asks Okta for and
 *   what it stores. The snapshot records the version each `(origin, collection)` was last
 *   completely walked at, and a mismatch makes the next sync attempt a full walk, once.
 * - This module holds the two pure halves: reading the stored version honestly, and
 *   fingerprinting a spec so a wire change that forgets its bump fails a lock test.
 * - This is not `DB_VERSION`, which describes object stores and indexes and must not move for
 *   a content change. `parseVersion` is an ordinary field, scoped to one `(origin, collection)`
 *   pair and freely renumbered.
 * - `shared/snapshot/snapshotSync` holds the specs and the branch that acts on a mismatch.
 */

import { z } from 'zod';
import type { SnapshotCollection, SyncMeta } from './types';

/**
 * A stored `parseVersion`, validated rather than trusted: IndexedDB is
 * plaintext and locally modifiable. A nonsensical value is treated as absent:
 * unreadable and never-written share one remedy, walking the collection again.
 */
const storedParseVersionSchema = z.number().int().nonnegative();

/**
 * The version a collection's stored rows were last completely walked at.
 *
 * **`null` means "not knowable", and is treated as a mismatch**, costing one
 * walk for an org that has never synced the collection (which was cold-walking
 * anyway) and one upgrade walk for an org holding rows written before the field
 * existed. `undefined` collapses to `null` here, so no call site has to
 * remember that two spellings of "no version" exist.
 *
 * @returns The recorded version, or `null` when it is absent or unreadable.
 */
export function readParseVersion(meta: SyncMeta): number | null {
  const parsed = storedParseVersionSchema.safeParse(meta.parseVersion);
  return parsed.success ? parsed.data : null;
}

/**
 * The minimum a spec must expose to be versioned and fingerprinted. Declared
 * structurally rather than by importing `CollectionSpec`, so this module stays
 * a leaf rather than the other half of an import cycle.
 */
export interface VersionedSpec {
  /** Which snapshot collection the rows land in. */
  collection: SnapshotCollection;
  /**
   * What this build's walk asks for and stores. Bump it when the **request** or
   * the **write-time transform** changes; do **not** bump it for a read-side
   * change, since passthrough schemas make those retroactive.
   */
  parseVersion: number;
  /** Canonical first-page URL, including `limit` and any `expand`. */
  firstUrl: string;
  /** Query parameters re-applied across pages. */
  preserveParams?: string[];
  /** Present only on a sharded collection. */
  shards?: (...args: never[]) => unknown;
  /** Present when the storage key is composed rather than copied from `row.id`. */
  identify?: (...args: never[]) => unknown;
}

/**
 * Does this collection's snapshot need re-walking because the walk changed?
 *
 * A mismatch **outranks every cheap mode**: a delta only rewrites rows Okta
 * reports as changed, and a drift check reads `in-sync` across a field
 * addition, so either would leave the gap permanent.
 *
 * The remedy is a re-walk, never a delete: stored rows keep being served while
 * the walk runs, and an absent field renders as unknown, never as zero.
 *
 * @returns `true` when the stored rows predate the current walk.
 */
export function isParseVersionStale(spec: VersionedSpec, meta: SyncMeta): boolean {
  return readParseVersion(meta) !== spec.parseVersion;
}

/**
 * Everything about a spec that decides what ends up stored, reduced to
 * comparable values. Read-side code is **not** here: those changes are
 * retroactive against passthrough rows.
 */
export interface SpecFingerprint {
  /** The declared version, so the fixture pins version and shape together. */
  parseVersion: number;
  /** The URL the walk starts from, `expand`s included. */
  firstUrl: string;
  /** Preserved parameters, sorted so a reordering is not a false positive. */
  preserveParams: string[];
  /** The shard provider's function name, or `null` for a single-URL collection. */
  shardProvider: string | null;
  /** A hash of `identify`'s source, or `null` when the spec uses the default. */
  identifyHash: string | null;
}

/**
 * FNV-1a, 32-bit, hex, so the lock fixture stays one short line per collection
 * rather than an embedded copy of a function. Not a security primitive: it
 * guards against accident, not an adversary.
 *
 * @returns Eight lowercase hex digits.
 */
function hashSource(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Reduce a spec to the shape a lock test can pin, so changing the wire without
 * changing `parseVersion` fails a test naming the collection rather than
 * silently stranding every already-synced org.
 *
 * Brittle by design: reformatting `identify` moves its hash, and the false
 * positive costs one deliberate look at whether stored rows are affected.
 *
 * **Known blind spot.** This watches the spec. A change to shared walk
 * machinery (`fetchAllPages`, `parseOktaList`'s leniency) can alter what gets
 * stored without tripping it.
 */
export function fingerprintSpec(spec: VersionedSpec): SpecFingerprint {
  return {
    parseVersion: spec.parseVersion,
    firstUrl: spec.firstUrl,
    preserveParams: [...(spec.preserveParams ?? [])].sort(),
    shardProvider: spec.shards ? (spec.shards.name ?? '') : null,
    identifyHash: spec.identify ? hashSource(spec.identify.toString()) : null,
  };
}
