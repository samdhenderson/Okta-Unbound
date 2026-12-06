/**
 * @module shared/snapshot/snapshotSync
 * @description The full-walk sync that fills the org snapshot. Reach for {@link syncOrg} to
 * sync every collection of one org, or {@link syncCollection} for one.
 *
 * @remarks
 * - Each page is written into {@link orgSnapshotStore} as it lands, so a walk survives an MV3
 *   worker suspension and the panel can paint per page.
 * - The page transport is injected. This module never touches `chrome.*`.
 * - A deletion is only ever concluded from a walk that completed; see {@link runFullWalk}.
 * - Each {@link CollectionSpec} carries a `parseVersion`. A spec whose version has moved past
 *   the one stored for an org re-walks that collection once.
 * - `shared/snapshot/syncMeta` holds the freshness decisions, `shared/snapshot/parseVersion`
 *   the version comparison, and `shared/utils/oktaPagination` the walk itself.
 */

import type { z } from 'zod';
import {
  isGroupPushApp,
  oktaAppGroupAssignmentSchema,
  oktaAppListItemSchema,
  oktaGroupListItemSchema,
  oktaGroupRuleSchema,
  type OktaAppListItem,
} from '../schemas/okta';
import {
  fetchAllPages,
  OKTA_PAGE_SIZE,
  PaginatedFetchError,
  type PaginatedPageResult,
} from '../utils/oktaPagination';
import { createLogger } from '../utils/logger';
import { orgSnapshotStore } from './orgSnapshotStore';
import { isParseVersionStale } from './parseVersion';
import {
  advanceWatermark,
  driftVerdict,
  nextSyncMode,
  readTotalCount,
  type SyncMode,
} from './syncMeta';
import { SHARD_KEY_SEPARATOR, type SnapshotCollection, type SyncMeta } from './types';
import {
  RangeOrderError,
  rangesFromIds,
  walkRanges,
  type IdRange,
  type RangeOrder,
} from './rangedWalk';
// Imported last: `APP_GROUPS_SPEC.identify`'s fingerprint hashes its transformed
// source, which names imports by position.
import { runBatch } from '../scheduler/runBatch';
// After `runBatch`, for the same reason: it must not shift an import's position.
import { PARSE_VERSIONS } from './parseVersions';

const log = createLogger('SnapshotSync');

/**
 * Issues one page request. Injected; the background supplies a
 * scheduler-routed implementation at `low` priority.
 *
 * @param reason - Recorded to the verbose request audit log. Passed per call
 * because one `PageRequest` is shared across every collection in a walk.
 */
export type PageRequest = (url: string, reason?: string) => Promise<PaginatedPageResult>;

/**
 * One leg of a **sharded** collection: a fan-out such as app-group
 * assignments, which Okta exposes only as one listing per app.
 */
export interface Shard {
  /**
   * Stable identifier for this leg (an app id). The resume unit, and by
   * convention the key prefix that keeps shards from colliding; see
   * {@link CollectionSpec.identify}.
   */
  key: string;
  /** First-page URL for this shard's walk. */
  firstUrl: string;
}

/**
 * Resolves once this sync run has settled `collection`, so a reader of the
 * store sees what the run wrote. Resolves at once for a collection the run is
 * not walking.
 */
export type CollectionSettled = (collection: SnapshotCollection) => Promise<void>;

/**
 * Produce the shards to walk for an org. Runs against the snapshot rather than
 * the network wherever it can, so discovering *what to walk* costs no request.
 *
 * @param settled - Await a source collection before reading it, and only the
 * ones the answer actually needs: the fan-out starts as soon as its real inputs
 * have landed rather than after every other collection.
 */
export type ShardProvider = (origin: string, settled: CollectionSettled) => Promise<Shard[]>;

/** What a {@link RangedPlanner} is handed. */
export interface RangedPlanContext {
  /** Org origin the rows are scoped to. */
  origin: string;
  /** Page transport, for a planner that lists the collection cheaply first. */
  request: PageRequest;
  /**
   * Store rows read while planning under this walk's mark, so a cold collection
   * paints before its ranges land. Never needed for correctness, since the ranges
   * re-read every row.
   */
  write: (rows: unknown[]) => Promise<void>;
}

/** Where a ranged walk's cuts fall, and what each range requests. */
export interface RangedPlan {
  /** The listing's path and fixed parameters, without `limit` or `after`. */
  baseUrl: string;
  order: RangeOrder;
  ranges: IdRange[];
}

/** Decide a ranged walk's cuts for one org. */
export type RangedPlanner = (context: RangedPlanContext) => Promise<RangedPlan>;

/** What a collection needs in order to be walked. */
export interface CollectionSpec<T = unknown> {
  /** Which snapshot collection the rows land in. */
  collection: SnapshotCollection;
  /**
   * Canonical first-page URL, including `limit` and any `expand`. For a sharded
   * collection it is the shape shards follow rather than a URL ever fetched;
   * {@link countUrl} still derives the collection's path from it.
   */
  firstUrl: string;
  /** Per-row boundary schema; malformed rows drop leniently. */
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  /**
   * What this build's walk asks Okta for and stores. Persisted per
   * `(origin, collection)` in {@link SyncMeta.parseVersion} when a walk
   * completes; a mismatch makes the next sync attempt a full walk, once.
   *
   * **Bump it when the request or the write-time transform changes**: a new
   * `expand=`, a different {@link shards} selection or shard-key grammar, a
   * change to {@link identify}, a new endpoint, or a narrowing schema. **Do not
   * bump it for a read-side change**: the schemas are `.passthrough()`, so a
   * mapper reading a field Okta already sent works on stored rows. The test is
   * *is the value already in the stored row?*
   */
  parseVersion: number;
  /** Query parameters Okta may drop from its `rel="next"` link. */
  preserveParams?: string[];
  /** Label used in validation and log messages. */
  context: string;
  /**
   * Present only on a **sharded** collection. Its presence routes
   * {@link syncCollection} to the fan-out walk.
   */
  shards?: ShardProvider;
  /**
   * Override how a row's storage key is derived, for collections where Okta's
   * `id` is not unique within the collection. The default reads `row.id`; a
   * spec whose rows can collide (app-group assignments report the assigned
   * *group's* id) composes the shard key into the id instead.
   */
  identify?: (row: unknown, shard: Shard | null) => { id: string; lastUpdated?: string } | null;
  /**
   * Present on a collection whose full walk is cut into id-ranges and walked in
   * parallel ({@link runRangedWalk}) rather than as one `Link`-header chain.
   * Only the full walk changes; the delta and drift check still use
   * {@link firstUrl}.
   */
  ranged?: RangedPlanner;
  /**
   * How long this collection may be served before a check is owed. Defaults to
   * `DRIFT_CHECK_INTERVAL_MS`; an expensive fan-out sets a longer leash.
   */
  refreshIntervalMs?: number;
}

/**
 * How many shards are walked at once, as a rolling pool. Matched to the
 * scheduler's `maxConcurrentPerBucket`, not its global `maxConcurrent`: every
 * shard of a fan-out shares one Okta rate-limit bucket, so extra parallelism
 * only queues. Progress is recorded per shard, so an interruption costs at most
 * the shards in flight.
 */
const SHARD_CONCURRENCY = 4;

/** Outcome of one collection walk. */
export interface WalkOutcome {
  /** Which collection was walked. */
  collection: SnapshotCollection;
  /** Whether the walk reached the last page. */
  complete: boolean;
  /** Rows written across every page. */
  written: number;
  /** Rows swept as no longer present in Okta; `0` for an incomplete walk. */
  swept: number;
  /** Failure message when `complete` is `false` and the walk threw. */
  error?: string;
  /**
   * The failing page's HTTP status when the walk stopped on a
   * {@link PaginatedFetchError}, so a reader can tell a 403 apart from any
   * other failure. `undefined` when the transport produced no status, when the
   * walk never failed, and for {@link runShardedWalk} even on failure, because a
   * fan-out's shards can fail with different statuses.
   */
  status?: number;
  /** Which mode actually ran, after any escalation. */
  mode?: SyncMode;
}

/**
 * A row's identity and freshness, read defensively off a validated row: the
 * schemas are `.passthrough()`, so `id` and `lastUpdated` exist at runtime but
 * not in the narrow inferred types.
 *
 * @returns The row's id, and its `lastUpdated` when it carries a string one.
 */
function identify(row: unknown): { id: string; lastUpdated?: string } | null {
  if (typeof row !== 'object' || row === null) return null;
  const record = row as { id?: unknown; lastUpdated?: unknown };
  if (typeof record.id !== 'string' || record.id === '') return null;
  return {
    id: record.id,
    lastUpdated: typeof record.lastUpdated === 'string' ? record.lastUpdated : undefined,
  };
}

/**
 * Called after each page's rows are written to the store, so a reader woken by
 * it can re-read the store and repaint mid-walk.
 */
export type PageSink = (collection: SnapshotCollection, totalSoFar: number) => void;

/** Inputs to {@link runFullWalk}. */
export interface FullWalkOptions {
  /** Org origin the rows are scoped to. */
  origin: string;
  /** Page transport. */
  request: PageRequest;
  /** Epoch millis, injected so the walk's mark and timestamps stay testable. */
  now: number;
  /** Notified after each page with the running row count. */
  onPage?: PageSink;
  /** Skip the cheap modes and walk in full. What the Refresh button means. */
  force?: boolean;
  /**
   * Handed to a sharded spec's {@link ShardProvider}. {@link syncOrg} supplies
   * it for derived collections; absent, the provider reads the store as it
   * stands.
   */
  settled?: CollectionSettled;
  /**
   * Told each collection's outcome as soon as that collection settles, rather
   * than once every collection has. Read by {@link syncOrg} only.
   */
  onCollectionSettled?: (outcome: WalkOutcome) => void;
}

/**
 * Walk one collection in full and reconcile the snapshot against it.
 *
 * Each page is validated, written with the walk's mark as its `syncedAt`, and
 * announced through `onPage` once that write has landed. The resume cursor and watermark are persisted per
 * page, so an interruption loses at most the page in flight.
 *
 * **A deletion is only ever concluded from a walk that completed.** On success
 * the sweep drops every row older than the walk's mark. On failure nothing is
 * swept and `complete` stays `false`, so {@link nextSyncMode} full-walks it
 * again rather than serving a partial answer as a complete one.
 *
 * @returns What the walk wrote, swept, and whether it finished. Never throws.
 */
export async function runFullWalk<T>(
  spec: CollectionSpec<T>,
  options: FullWalkOptions,
): Promise<WalkOutcome> {
  const { origin, request, now, onPage } = options;
  const { collection } = spec;

  // A resumed walk reuses the original mark, so the sweep still covers rows the
  // interrupted pages had returned. A fresh walk stamps a new one.
  const previous = await orgSnapshotStore.getMeta(collection, origin);
  const resuming = previous.cursor !== null && previous.walkStartedAt !== null;
  const mark = resuming ? (previous.walkStartedAt as number) : now;
  const startUrl = resuming ? (previous.cursor as string) : spec.firstUrl;

  await orgSnapshotStore.patchMeta(collection, origin, {
    walkStartedAt: mark,
    cursor: startUrl,
    complete: false,
  });

  let watermark = previous.watermark;
  let written = 0;

  // `fetchAllPages` does not await its page callbacks, so the store writes are
  // chained here. Two meta writes in flight are a read-modify-write race that
  // can lose the cursor, and an unawaited final page would let the sweep below
  // delete rows still being written.
  let drained: Promise<void> = Promise.resolve();
  const enqueue = (work: () => Promise<unknown>): void => {
    drained = drained.then(() => work()).then(() => undefined);
  };

  // `onPage` and `onCursor` fire back to back for every page, so the page's rows
  // wait here for its cursor and both land in one transaction.
  let page: { rows: Array<{ id: string; entity: T }>; totalSoFar: number } | null = null;

  try {
    await fetchAllPages<T>(
      (pageUrl) => request(pageUrl, `Org inventory sync: ${spec.context}`),
      startUrl,
      {
        schema: spec.schema,
        context: spec.context,
        preserveParams: spec.preserveParams,
        // On a resume the walk starts at a cursor, so the parameters to re-apply
        // must come from the canonical URL rather than from the cursor.
        paramSource: spec.firstUrl,
        onPage: (rows, totalSoFar) => {
          const identified: Array<{ id: string; entity: T; lastUpdated?: string }> = [];
          for (const row of rows) {
            const meta = identify(row);
            // A row with no usable id cannot be keyed, so it is dropped rather
            // than stored under a synthesised key that no later walk would match.
            if (meta) identified.push({ id: meta.id, entity: row, lastUpdated: meta.lastUpdated });
          }

          watermark = advanceWatermark(
            watermark,
            identified.map((item) => item.lastUpdated),
          );
          written = totalSoFar;
          page = { rows: identified, totalSoFar };
        },
        onCursor: (nextUrl) => {
          const at = watermark;
          const landed = page;
          page = null;
          // Announced from inside the queue, once the page's write has landed: a
          // reader woken by the broadcast re-reads the store, and must find the
          // page there. The fetch loop itself never waits on the write.
          enqueue(async () => {
            await orgSnapshotStore.writePage(collection, origin, landed?.rows ?? [], mark, {
              cursor: nextUrl,
              watermark: at,
            });
            if (landed) onPage?.(collection, landed.totalSoFar);
          });
        },
      },
    );
    await drained;
  } catch (error) {
    // Let the queued writes finish first: abandoning them would leave the resume
    // cursor pointing past data that was never stored.
    await drained.catch(() => undefined);
    // Identifiers and outcomes only — never a response body or an entity name.
    const message = error instanceof Error ? error.message : 'Walk failed';
    const status = error instanceof PaginatedFetchError ? error.status : undefined;
    log.error('Full walk did not complete', { code: 'snapshot_walk_failed', collection, status });
    // The cursor and `complete: false` are left exactly as the last page set
    // them, which is what lets the next attempt resume rather than restart.
    await orgSnapshotStore.patchMeta(collection, origin, { watermark });
    return { collection, complete: false, written, swept: 0, error: message, status };
  }

  const { swept, itemCount } = await orgSnapshotStore.sweepStale(collection, origin, mark);

  await orgSnapshotStore.patchMeta(collection, origin, {
    complete: true,
    lastFullWalkAt: now,
    cursor: null,
    walkStartedAt: null,
    watermark,
    itemCount,
    // Stamped here and nowhere else: only a walk that reached the last page has
    // rewritten every row under the current question.
    parseVersion: spec.parseVersion,
  });

  log.debug('Full walk complete', { collection, written, swept, itemCount });
  return { collection, complete: true, written, swept };
}

/**
 * A watermark no real row can be newer than, used by the delta-support probe:
 * an org that honours `search` answers `x-total-count: 0`, and one that
 * silently ignores it (Okta answers 200 for an unsupported `search` field)
 * answers with the collection's full size.
 */
const UNREACHABLE_WATERMARK = '9999-01-01T00:00:00.000Z';

/**
 * Build a counting URL for a collection: one row, so the answer is the
 * `x-total-count` header. Built from the spec's path only, dropping its
 * `expand`s so the probe does not pay for embedded counts nobody reads.
 *
 * @returns A relative Okta path with `limit=1`.
 */
function countUrl(spec: CollectionSpec, search?: string): string {
  const path = spec.firstUrl.split('?')[0];
  const params = new URLSearchParams({ limit: '1' });
  if (search) params.set('search', search);
  return `${path}?${params.toString()}`;
}

/**
 * Build the delta URL: the canonical first page, filtered to what changed.
 *
 * @param watermark - Highest `lastUpdated` the snapshot has seen.
 */
function deltaUrl(spec: CollectionSpec, watermark: string): string {
  const separator = spec.firstUrl.includes('?') ? '&' : '?';
  const search = encodeURIComponent(`lastUpdated gt "${watermark}"`);
  return `${spec.firstUrl}${separator}search=${search}`;
}

/**
 * Ask whether this org honours `search=lastUpdated gt …` on this collection.
 *
 * @returns `true` only when the org demonstrably filtered. Every uncertain
 * answer (a failed request, an absent `x-total-count`, a non-zero count) is
 * `false`, because an unproven filter would let later syncs skip real changes.
 */
async function probeDeltaSupport(spec: CollectionSpec, request: PageRequest): Promise<boolean> {
  const result = await request(
    countUrl(spec, `lastUpdated gt "${UNREACHABLE_WATERMARK}"`),
    `Org inventory sync: ${spec.context} (delta probe)`,
  );
  if (!result.success) return false;
  return readTotalCount(result.headers) === 0;
}

/**
 * Compare Okta's row count against the snapshot's, in one request. The half of
 * freshness a delta cannot supply: nothing is updated when a row is deleted, so
 * only a count comparison can observe a deletion.
 *
 * @returns Whether the two agree; `unknown` when Okta did not say.
 */
async function runDriftCheck(
  spec: CollectionSpec,
  options: FullWalkOptions,
): Promise<ReturnType<typeof driftVerdict>> {
  const { origin, request } = options;
  const result = await request(countUrl(spec), `Org inventory sync: ${spec.context} (drift check)`);
  if (!result.success) return 'unknown';
  const stored = await orgSnapshotStore.countCollection(spec.collection, origin);
  return driftVerdict(readTotalCount(result.headers), stored);
}

/**
 * Fetch and store only what changed since the watermark, in usually zero or one
 * request. **Nothing is swept**: a filtered listing is not evidence about the
 * rows it excluded. Only a completed full walk ever sweeps.
 *
 * @returns What the delta wrote. Escalates to a full walk if the org turns out
 * not to honour the filter.
 */
async function runDelta<T>(
  spec: CollectionSpec<T>,
  options: FullWalkOptions,
  meta: SyncMeta,
): Promise<WalkOutcome> {
  const { origin, request, now, onPage } = options;
  const { collection } = spec;

  if (meta.deltaSupported === null) {
    const supported = await probeDeltaSupport(spec, request);
    await orgSnapshotStore.patchMeta(collection, origin, { deltaSupported: supported });
    if (!supported) {
      log.debug('Delta filter not honoured; falling back to a full walk', { collection });
      return { ...(await walkInFull(spec, options)), mode: 'full' };
    }
  }

  // No watermark means an empty collection: nothing to measure changes from,
  // and not an error.
  if (meta.watermark === null) {
    await orgSnapshotStore.patchMeta(collection, origin, { lastDeltaAt: now });
    return { collection, complete: true, written: 0, swept: 0, mode: 'none' };
  }

  let watermark = meta.watermark;
  let written = 0;
  let drained: Promise<void> = Promise.resolve();
  const enqueue = (work: () => Promise<unknown>): void => {
    drained = drained.then(() => work()).then(() => undefined);
  };

  try {
    await fetchAllPages<T>(
      (pageUrl) => request(pageUrl, `Org inventory sync: ${spec.context} (delta)`),
      deltaUrl(spec, watermark),
      {
        schema: spec.schema,
        context: `${spec.context} (delta)`,
        preserveParams: spec.preserveParams ? [...spec.preserveParams, 'search'] : ['search'],
        onPage: (rows, totalSoFar) => {
          const identified: Array<{ id: string; entity: T; lastUpdated?: string }> = [];
          for (const row of rows) {
            const item = identify(row);
            if (item) identified.push({ id: item.id, entity: row, lastUpdated: item.lastUpdated });
          }
          watermark = advanceWatermark(
            watermark,
            identified.map((item) => item.lastUpdated),
          ) as string;
          written = totalSoFar;
          // After the write, for the same reason as the full walk's.
          enqueue(async () => {
            await orgSnapshotStore.upsertMany(collection, origin, identified, now);
            onPage?.(collection, totalSoFar);
          });
        },
      },
    );
    await drained;
  } catch (error) {
    await drained.catch(() => undefined);
    const message = error instanceof Error ? error.message : 'Delta failed';
    const status = error instanceof PaginatedFetchError ? error.status : undefined;
    // Identifiers and outcomes only — never a response body or an entity name.
    log.error('Delta sync did not complete', {
      code: 'snapshot_delta_failed',
      collection,
      status,
    });
    // `complete` is left alone — the snapshot is still whole as of its last full
    // walk — and leaving `lastDeltaAt` unmoved is what makes the next attempt
    // retry.
    return {
      collection,
      complete: meta.complete,
      written,
      swept: 0,
      error: message,
      status,
      mode: 'delta',
    };
  }

  const itemCount = await orgSnapshotStore.countCollection(collection, origin);
  await orgSnapshotStore.patchMeta(collection, origin, { watermark, lastDeltaAt: now, itemCount });
  log.debug('Delta sync complete', { collection, written, itemCount });
  return { collection, complete: true, written, swept: 0, mode: 'delta' };
}

/**
 * Walk a **sharded** collection: N independent listings that together are the
 * collection. Three rules, each the sharded analogue of one {@link runFullWalk}
 * keeps:
 *
 * - **The mark is shared across every shard**, so one sweep at the end
 *   reconciles the whole collection, including an app that has disappeared,
 *   whose rows simply never get re-marked.
 * - **The sweep runs only if every shard finished.** A fan-out that lost a leg
 *   is missing rows, not looking at deletions.
 * - **Progress is recorded per shard, in `completedShards`**, because `cursor`
 *   cannot describe "23 of 40 apps done". A resume re-uses the original mark.
 *
 * A sharded collection has no cheap mode, so `deltaSupported` is written `false`
 * rather than probed; its cadence is {@link CollectionSpec.refreshIntervalMs}.
 *
 * @param spec - The collection; must carry {@link CollectionSpec.shards}.
 * @returns What the fan-out wrote, swept, and whether every shard finished.
 * Never throws.
 */
export async function runShardedWalk<T>(
  spec: CollectionSpec<T>,
  options: FullWalkOptions,
): Promise<WalkOutcome> {
  const { origin, request, now, onPage } = options;
  const { collection } = spec;
  const shardsOf = spec.shards;
  // Not reachable through `syncCollection`, which routes on this field; guarded
  // so a direct caller degrades to the single-URL walk rather than crashing.
  if (!shardsOf) return runFullWalk(spec, options);

  const identifyRow = spec.identify ?? ((row: unknown) => identify(row));

  const previous = await orgSnapshotStore.getMeta(collection, origin);
  // A sharded walk resumes on `walkStartedAt` alone: it may well have been
  // suspended *between* shards, when there is no cursor to have left behind.
  const resuming = previous.walkStartedAt !== null && !previous.complete;
  const mark = resuming ? (previous.walkStartedAt as number) : now;
  const done = new Set<string>(resuming ? previous.completedShards : []);

  let shards: Shard[];
  try {
    shards = await shardsOf(origin, options.settled ?? (async () => undefined));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Shard discovery failed';
    // Identifiers and outcomes only — never a response body or an entity name.
    log.error('Sharded walk could not determine its shards', {
      code: 'snapshot_shards_failed',
      collection,
    });
    return { collection, complete: false, written: 0, swept: 0, error: message };
  }

  await orgSnapshotStore.patchMeta(collection, origin, {
    walkStartedAt: mark,
    complete: false,
    deltaSupported: false,
    completedShards: [...done],
    // A fan-out's progress lives in `completedShards`; a stale cursor from some
    // earlier single-URL walk of this collection must not be resumed into.
    cursor: null,
  });

  const pending = shards.filter((shard) => !done.has(shard.key));
  let written = 0;

  // Shard writes are chained so two shards finishing together cannot race their
  // `completedShards` patches, and the sweep below waits for the last one.
  let drained: Promise<void> = Promise.resolve();
  const enqueue = (work: () => Promise<unknown>): void => {
    drained = drained.then(() => work()).then(() => undefined);
  };

  // A rolling pool rather than lockstep batches: a slow shard holds one seat,
  // not the three beside it. A task resolves `false` for a failed listing
  // rather than throwing, so a shard counts as done only when it said so.
  const outcome = await runBatch(
    pending,
    async (shard) => {
      const rows: Array<{ id: string; entity: T; lastUpdated?: string }> = [];
      try {
        await fetchAllPages<T>(
          (pageUrl) => request(pageUrl, `Org inventory sync: ${spec.context} (${shard.key})`),
          shard.firstUrl,
          {
            schema: spec.schema,
            context: `${spec.context} (${shard.key})`,
            preserveParams: spec.preserveParams,
            paramSource: shard.firstUrl,
            onPage: (page) => {
              for (const row of page) {
                const item = identifyRow(row, shard);
                // A row with no usable id cannot be keyed, so it is dropped.
                if (item) rows.push({ id: item.id, entity: row, lastUpdated: item.lastUpdated });
              }
            },
          },
        );
      } catch {
        // One app's listing failing is not the collection failing. Leaving the
        // shard out of `completedShards` keeps its rows safe from the sweep and
        // has the next walk retry it. Logged once below, so a broadly failing
        // org does not write one line per app.
        return false;
      }
      // Written once the shard has settled rather than inside `onPage`: a shard
      // that throws mid-walk must not leave a partial listing marked as this
      // walk's. Its rows and its place in `completedShards` land together, and
      // the reader is told only after they have.
      enqueue(async () => {
        done.add(shard.key);
        written += rows.length;
        await orgSnapshotStore.writePage(collection, origin, rows, mark, {
          completedShards: [...done],
        });
        onPage?.(collection, written);
      });
      return true;
    },
    { concurrency: SHARD_CONCURRENCY },
  );
  await drained;
  const failed = outcome.results.filter(
    (result) => !(result.status === 'fulfilled' && result.value),
  ).length;

  if (failed > 0) {
    log.warn('Sharded walk did not reach every shard', {
      code: 'snapshot_shards_incomplete',
      collection,
      failed,
      total: shards.length,
    });
    // No sweep, and `complete` stays false: the next attempt full-walks and
    // retries only the shards still missing from `completedShards`.
    return {
      collection,
      complete: false,
      written,
      swept: 0,
      error: `${failed} of ${shards.length} listings failed`,
    };
  }

  const { swept, itemCount } = await orgSnapshotStore.sweepStale(collection, origin, mark);

  await orgSnapshotStore.patchMeta(collection, origin, {
    complete: true,
    lastFullWalkAt: now,
    cursor: null,
    walkStartedAt: null,
    completedShards: [],
    itemCount,
    // Only after every shard finished: a fan-out that lost a leg has not
    // re-walked the whole collection.
    parseVersion: spec.parseVersion,
  });

  log.debug('Sharded walk complete', { collection, shards: shards.length, written, swept });
  return { collection, complete: true, written, swept };
}

/**
 * Walk a **ranged** collection: the listing cut into id-ranges, each its own
 * `after=` chain, {@link SHARD_CONCURRENCY} at a time. It is for a listing whose cost
 * is per row on Okta's side, where one chain is the whole wall-clock; see
 * `shared/snapshot/rangedWalk`. The rules are {@link runFullWalk}'s:
 *
 * - **One mark for the whole walk**, planning included, so one sweep at the end
 *   reconciles every row however many ranges read it.
 * - **The sweep runs only if every range finished.** A walk that lost a range is
 *   missing rows, not looking at deletions.
 * - **No resume point.** The cuts are re-planned from a fresh listing each walk,
 *   so an interrupted walk restarts rather than resuming into stale cuts.
 *
 * A `sorted` listing that turns out not to be ordered by id is walked again as
 * a single chain by {@link runFullWalk}, and nothing is swept on the ranged pass.
 *
 * @param spec - The collection; must carry {@link CollectionSpec.ranged}.
 * @returns What the walk wrote, swept, and whether it finished. Never throws.
 */
export async function runRangedWalk<T>(
  spec: CollectionSpec<T>,
  options: FullWalkOptions,
): Promise<WalkOutcome> {
  const { origin, request, now, onPage } = options;
  const { collection } = spec;
  const planner = spec.ranged;
  // Not reachable through `walkInFull`, which routes on this field.
  if (!planner) return runFullWalk(spec, options);

  const previous = await orgSnapshotStore.getMeta(collection, origin);
  const mark = now;
  await orgSnapshotStore.patchMeta(collection, origin, {
    walkStartedAt: mark,
    // A cursor left by an earlier single-chain walk must not be resumed into.
    cursor: null,
    complete: false,
  });

  let watermark = previous.watermark;
  // Distinct ids, not a running row count: ranges may overlap at their edges,
  // and a planner's cold paint writes rows the ranges then write again.
  const seen = new Set<string>();

  // Writes are chained for the same reason as the full walk's: two meta writes
  // in flight can lose a watermark, and the sweep must wait for the last page.
  let drained: Promise<void> = Promise.resolve();
  const write = (rows: unknown[]): Promise<void> => {
    const identified: Array<{ id: string; entity: unknown; lastUpdated?: string }> = [];
    for (const row of rows) {
      const meta = identify(row);
      if (meta) identified.push({ id: meta.id, entity: row, lastUpdated: meta.lastUpdated });
    }
    watermark = advanceWatermark(
      watermark,
      identified.map((item) => item.lastUpdated),
    );
    const at = watermark;
    const landed = drained.then(async () => {
      await orgSnapshotStore.writePage(collection, origin, identified, mark, { watermark: at });
      for (const item of identified) seen.add(item.id);
      // After the write, so a reader woken by the broadcast finds the rows.
      onPage?.(collection, seen.size);
    });
    drained = landed;
    return landed;
  };

  try {
    const plan = await planner({ origin, request, write });
    await walkRanges<T>({
      request: (url) => request(url, `Org inventory sync: ${spec.context}`),
      baseUrl: plan.baseUrl,
      schema: spec.schema,
      context: spec.context,
      order: plan.order,
      ranges: plan.ranges,
      concurrency: SHARD_CONCURRENCY,
      onRows: write,
    });
    await drained;
  } catch (error) {
    await drained.catch(() => undefined);
    if (error instanceof RangeOrderError) {
      // The cuts assumed an order this org does not keep, so the coverage they
      // promised is void. Walk it the slow way; that walk alone may sweep.
      log.warn('Listing is not ordered by id; walking it as one chain', {
        code: 'snapshot_range_order',
        collection,
      });
      return runFullWalk(spec, options);
    }
    const message = error instanceof Error ? error.message : 'Walk failed';
    const status = error instanceof PaginatedFetchError ? error.status : undefined;
    // Identifiers and outcomes only — never a response body or an entity name.
    log.error('Ranged walk did not complete', { code: 'snapshot_walk_failed', collection, status });
    await orgSnapshotStore.patchMeta(collection, origin, { watermark });
    return { collection, complete: false, written: seen.size, swept: 0, error: message, status };
  }

  const { swept, itemCount } = await orgSnapshotStore.sweepStale(collection, origin, mark);

  await orgSnapshotStore.patchMeta(collection, origin, {
    complete: true,
    lastFullWalkAt: now,
    cursor: null,
    walkStartedAt: null,
    watermark,
    itemCount,
    parseVersion: spec.parseVersion,
  });

  log.debug('Ranged walk complete', { collection, written: seen.size, swept, itemCount });
  return { collection, complete: true, written: seen.size, swept };
}

/**
 * A full walk by whichever shape the collection declares: ranged when it has a
 * {@link CollectionSpec.ranged} planner, one chain otherwise.
 */
function walkInFull<T>(spec: CollectionSpec<T>, options: FullWalkOptions): Promise<WalkOutcome> {
  return spec.ranged ? runRangedWalk(spec, options) : runFullWalk(spec, options);
}

/**
 * Sync one collection by the cheapest mode that keeps the snapshot honest.
 *
 * The ladder is {@link nextSyncMode}'s, plus two escalations this function
 * owns: a drift check that does not come back `in-sync` becomes a full walk
 * (`unknown` escalates too, since an unanswered question is not an affirmative), and
 * a collection whose stored `parseVersion` is behind its spec's skips the ladder
 * and walks in full, once.
 *
 * @param options - See {@link FullWalkOptions}; `force` skips straight to full.
 * @returns The outcome, tagged with the mode that actually ran. Never throws.
 */
export async function syncCollection<T>(
  spec: CollectionSpec<T>,
  options: FullWalkOptions,
): Promise<WalkOutcome> {
  const meta = await orgSnapshotStore.getMeta(spec.collection, options.origin);

  // A version mismatch outranks every cheap rung, including `refreshIntervalMs`.
  // A delta only rewrites rows Okta reports as changed, so it can never repair a
  // row that is merely old-shaped, and a drift check reads `in-sync` across a
  // field addition. The walk stays opportunistic: it runs at the next sync
  // attempt, at `low` priority.
  const stale = isParseVersionStale(spec, meta);
  if (stale && !options.force) {
    log.debug('Snapshot parse version behind the spec; upgrading with a full walk', {
      collection: spec.collection,
      stored: meta.parseVersion ?? null,
      expected: spec.parseVersion,
    });
  }

  const mode: SyncMode =
    options.force || stale ? 'full' : nextSyncMode(meta, options.now, spec.refreshIntervalMs);

  // A sharded collection has only two honest answers: walk the fan-out, or leave
  // it alone. The cheap rungs need an org-wide count and a filterable listing,
  // and it has neither.
  if (spec.shards) {
    if (mode === 'none')
      return { collection: spec.collection, complete: true, written: 0, swept: 0, mode };
    return { ...(await runShardedWalk(spec, options)), mode: 'full' };
  }

  if (mode === 'full') return { ...(await walkInFull(spec, options)), mode: 'full' };
  if (mode === 'none')
    return { collection: spec.collection, complete: true, written: 0, swept: 0, mode };

  if (mode === 'drift-check') {
    const verdict = await runDriftCheck(spec, options);
    if (verdict !== 'in-sync') {
      log.debug('Drift check escalating to a full walk', { collection: spec.collection, verdict });
      return { ...(await walkInFull(spec, options)), mode: 'full' };
    }
    // Counts agree, so nothing was deleted — but an edit moves no count, so the
    // delta still has to run.
    return runDelta(spec, options, meta);
  }

  return runDelta(spec, options, meta);
}

/**
 * Page size of the groups planning listing. Measured against a real org: 1,000
 * groups with no `expand` come back in one ~0.4s page, and Okta honours it.
 */
const GROUP_LIST_PAGE_SIZE = 1000;

/**
 * The most rows one range's first page asks for. Below it, a walk uses one range
 * per seat; above it, more ranges than seats, so a large org pages in rounds
 * rather than in pages too slow to land progressively.
 */
const MAX_RANGE_ROWS = 500;

/**
 * Page size once a range has read past the rows it was cut for, and of every
 * page of a range with no stored ids behind it. Small because the cost is per
 * row: whatever a page returns beyond its range's end is paid for and discarded.
 */
const RANGE_PAGE_SIZE = 30;

/** How many ranges to cut `count` known rows into. */
function rangeCount(count: number): number {
  return Math.max(SHARD_CONCURRENCY, Math.ceil(count / MAX_RANGE_ROWS));
}

/**
 * Plan a groups walk: list the org's groups with no `expand`, which costs
 * nothing per row, and cut the ordered ids into ranges for the `expand=stats`
 * walk. Groups are not ordered by id, so every cut is a real id from this
 * listing. A cold collection is written from the listing as well, so the rows
 * paint at once and their member counts land with the ranges, absent until
 * then and never zero.
 */
async function planGroupRanges({ origin, request, write }: RangedPlanContext): Promise<RangedPlan> {
  const cold = (await orgSnapshotStore.countCollection('groups', origin)) === 0;
  const ids: string[] = [];
  const painted: Array<Promise<void>> = [];
  await fetchAllPages(
    (url) => request(url, 'Org inventory sync: GET /api/v1/groups (list)'),
    `/api/v1/groups?limit=${GROUP_LIST_PAGE_SIZE}`,
    {
      schema: oktaGroupListItemSchema,
      context: 'GET /api/v1/groups (list)',
      onPage: (rows) => {
        for (const row of rows) {
          const meta = identify(row);
          if (meta) ids.push(meta.id);
        }
        // A warm collection keeps its stored counts on screen until the ranges
        // replace them; a stats-less row would blank them for the whole walk.
        if (cold) painted.push(write(rows));
      },
    },
  );
  await Promise.all(painted);
  return {
    baseUrl: '/api/v1/groups?expand=stats',
    order: 'listed',
    ranges: rangesFromIds(ids, rangeCount(ids.length), RANGE_PAGE_SIZE),
  };
}

/**
 * The groups collection. `expand=stats` gives the exact member count, and costs
 * about 11ms a group on Okta's side whatever the page size, so the full walk is
 * ranged ({@link planGroupRanges}). The delta and drift check use
 * {@link CollectionSpec.firstUrl}. `expand` is named in `preserveParams` because
 * Okta is not guaranteed to echo it into its `rel="next"` link.
 *
 * No `expand=app`: the source app's name is read from `source` and from the
 * stored app inventory, and nothing reads the embed.
 */
export const GROUPS_SPEC: CollectionSpec = {
  collection: 'groups',
  firstUrl: `/api/v1/groups?limit=${OKTA_PAGE_SIZE}&expand=stats`,
  schema: oktaGroupListItemSchema,
  // History of the value lives with it, in `parseVersions.ts`.
  parseVersion: PARSE_VERSIONS.groups,
  preserveParams: ['expand'],
  context: 'GET /api/v1/groups',
  ranged: planGroupRanges,
};

/**
 * The org-wide group rules collection: one paginated listing for the whole org,
 * never one request per group.
 */
export const RULES_SPEC: CollectionSpec = {
  collection: 'rules',
  firstUrl: `/api/v1/groups/rules?limit=${OKTA_PAGE_SIZE}`,
  schema: oktaGroupRuleSchema,
  parseVersion: PARSE_VERSIONS.rules,
  context: 'GET /api/v1/groups/rules',
};

/**
 * Plan an apps walk. The apps listing is ordered by id, so the cuts may be made
 * up: from the stored inventory when there is one (exact, so each range is one
 * page) and otherwise one range from the start that splits itself across idle
 * seats as soon as its first page shows what the ids look like.
 */
async function planAppRanges({ origin }: RangedPlanContext): Promise<RangedPlan> {
  const stored = [...(await orgSnapshotStore.getIds('apps', origin))].sort();
  const ranges: IdRange[] =
    stored.length > 0
      ? rangesFromIds(stored, rangeCount(stored.length), RANGE_PAGE_SIZE)
      : [
          {
            after: null,
            last: null,
            until: null,
            limit: RANGE_PAGE_SIZE,
            continueLimit: RANGE_PAGE_SIZE,
          },
        ];
  return { baseUrl: '/api/v1/apps', order: 'sorted', ranges };
}

/**
 * The org's application inventory. Stored here rather than on the
 * session-scoped `entityCache` because the Overview joins apps against groups
 * and rules, and a join is only cheap when both sides are local and equally
 * fresh. The listing costs about 19ms an app on Okta's side with no `expand`
 * at all, so its full walk is ranged ({@link planAppRanges}).
 */
export const APPS_SPEC: CollectionSpec = {
  collection: 'apps',
  firstUrl: `/api/v1/apps?limit=${OKTA_PAGE_SIZE}`,
  schema: oktaAppListItemSchema,
  parseVersion: PARSE_VERSIONS.apps,
  context: 'GET /api/v1/apps',
  ranged: planAppRanges,
};

/** How long app-group assignments may be served before the fan-out re-runs. */
const APP_GROUPS_REFRESH_MS = 6 * 60 * 60 * 1000;

/** Minimum shape this module reads off a stored group row. */
interface StoredGroupSource {
  type?: unknown;
  source?: { id?: unknown };
  _links?: { apps?: { href?: unknown } };
}

/**
 * The app an `APP_GROUP` is sourced from, by the same rule the panel's
 * `toGroupSummary` uses: `source.id` wins, with the id embedded in the
 * `_links.apps` href as the fallback. Deriving it differently here would have
 * the fan-out walk a set of apps that does not match the groups attributed to
 * them.
 *
 * @returns The source app id, or `null` when the group has none.
 */
function sourceAppIdOf(group: StoredGroupSource): string | null {
  if (group.type !== 'APP_GROUP') return null;
  const sourceId = group.source?.id;
  if (typeof sourceId === 'string' && sourceId !== '') return sourceId;
  const href = group._links?.apps?.href;
  if (typeof href !== 'string') return null;
  const match = href.match(/\/apps\/([^/]+)/);
  return match ? match[1] : null;
}

/**
 * Which apps to walk for group assignments, answered from the stored app
 * inventory's provisioning `features`, at no request cost.
 *
 * An absent `features` array is not evidence of an absent feature, so an
 * inventory reporting the feature on no app at all falls back to deriving the
 * app set from `APP_GROUP` source apps rather than concluding the org pushes
 * nothing.
 *
 * @returns One shard per app worth asking about.
 * @throws When neither source collection has been walked yet, because an empty shard
 * list would otherwise be recorded as a successful empty walk.
 */
async function pushEnabledAppShards(origin: string, settled: CollectionSettled): Promise<Shard[]> {
  await settled('apps');
  const [apps, appsMeta] = await Promise.all([
    orgSnapshotStore.getCollection<OktaAppListItem>('apps', origin),
    orgSnapshotStore.getMeta('apps', origin),
  ]);

  const appIds = new Set<string>();
  for (const app of apps) {
    if (isGroupPushApp(app.features) && app.id) appIds.add(app.id);
  }

  if (appIds.size === 0) {
    // Only this fallback reads groups, so only it waits for the groups walk.
    await settled('groups');
    const groups = await orgSnapshotStore.getCollection<StoredGroupSource>('groups', origin);
    for (const group of groups) {
      const sourceId = sourceAppIdOf(group);
      if (sourceId) appIds.add(sourceId);
    }
    // "No apps push groups" and "we have not looked yet" are different facts;
    // recording the second as the first leaves the collection empty and
    // satisfied.
    if (appIds.size === 0 && !appsMeta.complete) {
      throw new Error('app inventory not yet walked');
    }
  }

  return [...appIds].sort().map((id) => ({
    key: id,
    firstUrl: `/api/v1/apps/${encodeURIComponent(id)}/groups?limit=${OKTA_PAGE_SIZE}`,
  }));
}

/**
 * The org's app-group assignments: which groups each app pushes or sources. A
 * fan-out, because Okta exposes these only per app.
 *
 * **`identify` is load-bearing.** Okta returns the assigned *group's* id as the
 * assignment's `id`, so two apps assigning the same group would collide on
 * `[origin, <groupId>]`; the shard key (the app id) is composed in.
 */
export const APP_GROUPS_SPEC: CollectionSpec = {
  collection: 'appGroups',
  // Never fetched: the shards supply the real URLs. Kept accurate because
  // `countUrl` derives a path from it.
  firstUrl: `/api/v1/apps/{appId}/groups?limit=${OKTA_PAGE_SIZE}`,
  schema: oktaAppGroupAssignmentSchema,
  parseVersion: PARSE_VERSIONS.appGroups,
  context: 'GET /api/v1/apps/{appId}/groups',
  shards: pushEnabledAppShards,
  identify: (row, shard) => {
    if (!shard || typeof row !== 'object' || row === null) return null;
    const assignment = row as { id?: unknown };
    const groupId = typeof assignment.id === 'string' ? assignment.id : '';
    if (groupId === '') return null;
    // No `lastUpdated`: this endpoint does not report one, and the freshness
    // ladder would act on an invented watermark.
    return { id: `${shard.key}${SHARD_KEY_SEPARATOR}${groupId}` };
  },
  refreshIntervalMs: APP_GROUPS_REFRESH_MS,
};

/**
 * Fill the snapshot for one org.
 *
 * Independent collections hit different endpoints, so they are walked
 * concurrently and each picks its own mode. `force` applies to all of them.
 *
 * **Derived collections wait on their inputs, and only on those.** `appGroups`
 * decides what to walk by reading the app inventory, so its shard provider
 * awaits the apps walk, and the groups walk only when it has to fall back to
 * `APP_GROUP` sources. It starts alongside the independent collections and
 * fans out while groups and rules are still walking. This is the one ordering
 * constraint in the snapshot, and it is a data dependency.
 *
 * @param specs - Independent collections, walked concurrently; defaults to
 * groups, rules and apps.
 * @param derivedSpecs - Collections whose shards are computed from the ones
 * above; defaults to app-group assignments. Each may await an independent
 * collection through {@link FullWalkOptions.settled}, never a derived one.
 * @returns One outcome per collection, independent collections first, each
 * group in the order given. Never throws: a failed collection reports
 * `complete: false` and the others land.
 */
export async function syncOrg(
  options: FullWalkOptions,
  specs: ReadonlyArray<CollectionSpec> = [GROUPS_SPEC, RULES_SPEC, APPS_SPEC],
  derivedSpecs: ReadonlyArray<CollectionSpec> = [APP_GROUPS_SPEC],
): Promise<WalkOutcome[]> {
  const runs = new Map<SnapshotCollection, Promise<WalkOutcome>>();
  const report = (outcome: WalkOutcome): WalkOutcome => {
    options.onCollectionSettled?.(outcome);
    return outcome;
  };
  const independent = specs.map((spec) => {
    const run = syncCollection(spec, options).then(report);
    runs.set(spec.collection, run);
    return run;
  });
  // `syncCollection` never throws; the rejection arm is belt and braces so a
  // waiting provider cannot hang on one.
  const settled: CollectionSettled = (collection) =>
    (runs.get(collection) ?? Promise.resolve()).then(
      () => undefined,
      () => undefined,
    );
  const derived = derivedSpecs.map((spec) =>
    syncCollection(spec, { ...options, settled }).then(report),
  );
  return [...(await Promise.all(independent)), ...(await Promise.all(derived))];
}
