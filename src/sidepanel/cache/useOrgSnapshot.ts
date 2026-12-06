/**
 * @module sidepanel/cache/useOrgSnapshot
 * @description The panel's read side of the background-owned org snapshot: it reads what the
 * background already stored and repaints as more is written.
 *
 * @remarks
 * - A warm org paints before any request is issued. A cold org paints per page, as each
 *   `snapshotUpdated` broadcast triggers a re-read: one shared read per `(origin, collection)`
 *   per frame, however many hooks are mounted (see
 *   {@link module:sidepanel/cache/snapshotReader}).
 * - `complete` reports whether the last walk finished, so a caller can caveat rather than
 *   render a truncated inventory as the org.
 * - Not built on {@link module:sidepanel/cache/entityCache}, which is in-memory and
 *   panel-owned. The two coexist: `entityCache` still serves per-entity reads.
 *
 * @see docs/architecture.md
 */

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { orgSnapshotStore } from '../../shared/snapshot/orgSnapshotStore';
import type { SnapshotCollection, SnapshotRecord } from '../../shared/snapshot/types';
import { createLogger } from '../../shared/utils/logger';
import { readFailureOf, readFailureOfStatus, type ReadFailure } from '../../shared/readFailure';
import {
  getSnapshotState,
  NO_ORIGIN_STATE,
  refreshSnapshot,
  subscribeSnapshot,
  type SnapshotReadState,
} from './snapshotReader';

const log = createLogger('useOrgSnapshot');

/** What {@link useOrgSnapshot} exposes for one collection. */
export interface UseOrgSnapshotResult<T> {
  /** The stored rows for this org and collection; `[]` before the first read. */
  rows: T[];
  /**
   * The same rows with their storage envelope, for `appGroups`, keyed
   * `${appId}::${groupId}`, because Okta returns only the group's id on an
   * assignment, so the owning app exists in the key alone. Every other caller
   * wants {@link rows}.
   */
  records: SnapshotRecord<T>[];
  /** `true` until the first IndexedDB read for the current org resolves. */
  isReading: boolean;
  /** Whether the last walk for this collection finished. */
  complete: boolean;
  /** Epoch millis of the last completed full walk, or `null` when never. */
  lastFullWalkAt: number | null;
  /** `true` while a sync requested from here is in flight. */
  isSyncing: boolean;
  /** Message from the last failed sync, or `null`. */
  error: string | null;
  /**
   * HTTP status of this collection's most recent sync attempt; `null` when it
   * succeeded or reported no status. Read back from the store rather than held as
   * request-local state, so a collection whose own `sync` was never called still
   * picks up its status from the background's write.
   */
  status: number | null;
  /**
   * Ask the background to sync this org.
   *
   * @param force - Skip the cheap delta/drift modes and walk the org in full;
   * what a user-pressed Refresh means.
   * @returns The failure message, or `null` on success. Returned as well as held
   * in {@link UseOrgSnapshotResult.error} because a caller awaiting the sync
   * cannot read the post-settle state value.
   */
  sync: (force?: boolean) => Promise<string | null>;
  /**
   * Why this hook's last sync failed, as a reason code, or `null`. Derived from
   * this collection's own outcome status, or the thrown error's type; what a
   * surface renders, since {@link UseOrgSnapshotResult.error} can hold Okta's text.
   */
  failure: ReadFailure | null;
}

/** Options for {@link useOrgSnapshot}. */
export interface UseOrgSnapshotOptions {
  /**
   * When `false`, the hook still reads the store and tracks broadcasts, but
   * {@link UseOrgSnapshotResult.sync} is a no-op, because a hidden tab must not drive
   * org-wide traffic nobody is looking at.
   */
  enabled?: boolean;
}

/**
 * Read one collection of one org's snapshot, staying live as the background fills it.
 *
 * The rows come from the shared {@link module:sidepanel/cache/snapshotReader}:
 * every mount of one `(origin, collection)` shares one IndexedDB read per
 * broadcast frame, so a second mount costs a subscription, not a read.
 *
 * @param origin - Connected org origin; `null` before it resolves, which reads
 * nothing rather than reading some other org's rows.
 * @param tabId - Live Okta tab the background routes requests through; `null`
 * disables syncing, since the background cannot fetch Okta without one.
 */
export function useOrgSnapshot<T>(
  collection: SnapshotCollection,
  origin: string | null | undefined,
  tabId: number | null,
  options: UseOrgSnapshotOptions = {},
): UseOrgSnapshotResult<T> {
  const { enabled = true } = options;

  // Keyed by org: a new origin subscribes to a different reader, so the previous
  // org's rows are never on screen under the new org's identity, and a read that
  // lands for the org the panel left is published to a reader nobody holds.
  const subscribe = useCallback(
    (onChange: () => void) =>
      origin ? subscribeSnapshot(collection, origin, onChange) : () => undefined,
    [collection, origin],
  );
  const getState = useCallback(
    () => (origin ? getSnapshotState(collection, origin) : NO_ORIGIN_STATE),
    [collection, origin],
  );
  // The reader holds records of whatever its collection stores; this hook's
  // caller names that type, exactly as it did over the store's own generic read.
  const state = useSyncExternalStore(subscribe, getState, getState) as SnapshotReadState<T>;

  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncFailure, setFailure] = useState<ReadFailure | null>(null);

  // Guards the sync's settle against an org change mid-request.
  const originRef = useRef(origin);
  originRef.current = origin;

  const sync = useCallback(
    async (force = false): Promise<string | null> => {
      if (!origin || tabId === null) return 'No Okta tab connected';
      if (!enabled) return null;
      setIsSyncing(true);
      setError(null);
      setFailure(null);
      let failure: string | null = null;
      let reason: ReadFailure | null = null;
      try {
        const response = (await chrome.runtime.sendMessage({
          action: 'syncSnapshot',
          origin,
          tabId,
          force,
        })) as
          | {
              success?: boolean;
              error?: string;
              outcomes?: Array<{ collection: SnapshotCollection; status?: number | null }>;
            }
          | undefined;
        if (!response?.success) {
          failure = response?.error || 'Failed to load from Okta';
          const own = response?.outcomes?.find((outcome) => outcome.collection === collection);
          reason =
            typeof own?.status === 'number'
              ? readFailureOfStatus(own.status)
              : { code: 'unreported' };
        }
        // `syncSnapshot` walks the whole org, so one response reports every
        // collection's status. All are written, success or failure, which is what
        // clears a stale failure once a later walk succeeds.
        if (response?.outcomes && originRef.current === origin) {
          await Promise.all(
            response.outcomes.map((outcome) =>
              orgSnapshotStore.patchMeta(outcome.collection, origin, {
                status: outcome.status ?? null,
              }),
            ),
          );
        }
        // Re-read regardless of the verdict: a failed walk still wrote every page
        // it did reach, and those rows are real.
        await refreshSnapshot(collection, origin);
      } catch (err) {
        failure = err instanceof Error ? err.message : 'Failed to load from Okta';
        reason = readFailureOf(err);
        // Identifiers and outcomes only — never an entity name or a response body.
        log.error('Snapshot sync request failed', { code: 'snapshot_sync_failed', collection });
      } finally {
        setError(failure);
        setFailure(reason);
        setIsSyncing(false);
      }
      return failure;
    },
    [collection, enabled, origin, tabId],
  );

  const { records, rows, hasRead, complete, lastFullWalkAt, status } = state;
  // Stable between reads, so a consumer memoizing on this handle (the entity
  // index publishes all four) re-derives only when something here moved.
  return useMemo(
    () => ({
      rows,
      records,
      isReading: !hasRead,
      complete,
      lastFullWalkAt,
      isSyncing,
      error,
      failure: syncFailure,
      status,
      sync,
    }),
    [rows, records, hasRead, complete, lastFullWalkAt, isSyncing, error, syncFailure, status, sync],
  );
}
