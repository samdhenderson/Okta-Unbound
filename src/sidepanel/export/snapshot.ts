/**
 * @module sidepanel/export/snapshot
 * @description The read-only view of the org snapshot a snapshot-sourced
 * descriptor is handed.
 *
 * A snapshot source reads; it never syncs. The view exposes no `sync`, so an
 * export cannot issue a request, mount a listener, or trigger a top-up —
 * {@link module:sidepanel/hooks/useOrgFigures} keeps sole ownership of the one
 * top-up a mount may spend.
 *
 * Rows are typed `unknown` on purpose: they are cached Okta responses from
 * plaintext IndexedDB, so a descriptor validates them with `parseOktaList`
 * before reading a field. This module logs nothing.
 */

import type { FigureSource } from '../components/home/orgFigures';

/** One mounted collection, read-only. */
export interface SnapshotCollection {
  /** The stored rows for this org and collection; `[]` before the first read. */
  rows: readonly unknown[];
  /**
   * The same rows with their storage envelope, for the one collection whose key
   * carries meaning the entity does not (`appGroups`, keyed `${appId}::${groupId}`).
   */
  records: readonly { id: string }[];
  /** `true` until the first IndexedDB read for the current org resolves. */
  isReading: boolean;
  /** Whether the last walk for this collection finished. */
  complete: boolean;
  /** Epoch millis of the last completed full walk, or `null` when never. */
  lastFullWalkAt: number | null;
  /** Message from the last failed sync, or `null`. */
  error?: string | null;
  /** HTTP status of the most recent sync attempt, or `null`. */
  status?: number | null;
}

/** The four collections a report-shaped descriptor joins over. */
export interface OrgSnapshotView {
  /** `/api/v1/groups` rows. */
  groups: SnapshotCollection;
  /** `/api/v1/groups/rules` rows. */
  rules: SnapshotCollection;
  /** `/api/v1/apps` rows. */
  apps: SnapshotCollection;
  /** `/api/v1/apps/{id}/groups` rows, read through `records`. */
  appGroups: SnapshotCollection;
}

/**
 * Project a collection onto the completeness vocabulary `resolveCount` speaks —
 * the same projection `useHomeReports` makes, so a report's number on Home and
 * its export cannot disagree about whether a collection was read.
 */
export function collectionSource(collection: SnapshotCollection): FigureSource {
  return {
    isReading: collection.isReading,
    complete: collection.complete,
    lastFullWalkAt: collection.lastFullWalkAt,
    count: collection.rows.length,
    error: collection.error ?? null,
    status: collection.status ?? null,
  };
}
