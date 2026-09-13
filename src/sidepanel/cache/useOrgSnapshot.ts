/**
 * @module sidepanel/cache/useOrgSnapshot
 * @description The panel's read side of the background-owned org snapshot: it
 * reads what the background already stored and repaints as more is written.
 *
 * A warm org paints before any request is issued; a cold org paints per page, as
 * each `snapshotUpdated` broadcast triggers a re-read; and `complete` reports
 * whether the last walk finished, so a caller can caveat rather than render a
 * truncated inventory as the org.
 *
 * Not built on {@link module:sidepanel/cache/entityCache}, which is in-memory and
 * panel-owned. The two coexist — `entityCache` still serves per-entity reads.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { orgSnapshotStore } from '../../shared/snapshot/orgSnapshotStore';
import type { SnapshotCollection, SnapshotRecord } from '../../shared/snapshot/types';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('useOrgSnapshot');

/** What {@link useOrgSnapshot} exposes for one collection. */
export interface UseOrgSnapshotResult<T> {
  /** The stored rows for this org and collection; `[]` before the first read. */
  rows: T[];
  /**
   * The same rows with their storage envelope, for `appGroups` — keyed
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
   * picks up its status from the background's write (D-068).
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
}

/** Options for {@link useOrgSnapshot}. */
export interface UseOrgSnapshotOptions {
  /**
   * When `false`, the hook still reads the store and tracks broadcasts, but
   * {@link UseOrgSnapshotResult.sync} is a no-op — a hidden tab must not drive
   * org-wide traffic nobody is looking at.
   */
  enabled?: boolean;
}

/** The background's per-page progress broadcast. */
interface SnapshotUpdatedBroadcast {
  action?: unknown;
  origin?: unknown;
  collection?: unknown;
}

/**
 * Read one collection of one org's snapshot, staying live as the background fills it.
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

  // Records are held; `rows` is derived. Keeping both in state would be two
  // copies of the org that could disagree by a render.
  const [records, setRecords] = useState<SnapshotRecord<T>[]>([]);
  const [isReading, setIsReading] = useState(false);
  const [complete, setComplete] = useState(false);
  const [lastFullWalkAt, setLastFullWalkAt] = useState<number | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);

  // Guards every async settle against an org change mid-read: a late resolve must
  // never write one org's rows into another org's render.
  const originRef = useRef(origin);
  originRef.current = origin;

  const readSnapshot = useCallback(async () => {
    if (!origin) {
      setRecords([]);
      setComplete(false);
      setLastFullWalkAt(null);
      setStatus(null);
      return;
    }
    const [stored, meta] = await Promise.all([
      orgSnapshotStore.getRecords<T>(collection, origin),
      orgSnapshotStore.getMeta(collection, origin),
    ]);
    if (originRef.current !== origin) return;
    setRecords(stored);
    setComplete(meta.complete);
    setLastFullWalkAt(meta.lastFullWalkAt);
    // Read from the store, not held as request-local state, so a collection whose
    // own `sync` was never called still learns its status (D-068).
    setStatus(meta.status);
  }, [collection, origin]);

  // Seed from the store whenever the org changes: real rows, no request.
  useEffect(() => {
    let cancelled = false;
    setIsReading(true);
    // Blank the previous org's rows immediately rather than after the read: they
    // must not linger on screen under the new org's identity.
    setRecords([]);
    void readSnapshot().finally(() => {
      if (!cancelled) setIsReading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [readSnapshot]);

  // Repaint as the background writes. The broadcast carries counts only, so the
  // rows are re-read from the store rather than taken from the message.
  useEffect(() => {
    if (!origin) return;
    const listener = (message: SnapshotUpdatedBroadcast): void => {
      if (message?.action !== 'snapshotUpdated') return;
      if (message.origin !== origin || message.collection !== collection) return;
      void readSnapshot();
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [collection, origin, readSnapshot]);

  const sync = useCallback(
    async (force = false): Promise<string | null> => {
      if (!origin || tabId === null) return 'No Okta tab connected';
      if (!enabled) return null;
      setIsSyncing(true);
      setError(null);
      let failure: string | null = null;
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
        }
        // `syncSnapshot` walks the whole org, so one response reports every
        // collection's status. All are written, success or failure, which is what
        // clears a stale failure once a later walk succeeds (D-068).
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
        await readSnapshot();
      } catch (err) {
        failure = err instanceof Error ? err.message : 'Failed to load from Okta';
        // Identifiers and outcomes only — never an entity name or a response body.
        log.error('Snapshot sync request failed', { code: 'snapshot_sync_failed', collection });
      } finally {
        setError(failure);
        setIsSyncing(false);
      }
      return failure;
    },
    [collection, enabled, origin, readSnapshot, tabId],
  );

  const rows = useMemo(() => records.map((record) => record.entity), [records]);

  return { rows, records, isReading, complete, lastFullWalkAt, isSyncing, error, status, sync };
}
