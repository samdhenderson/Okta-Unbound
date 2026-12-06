/**
 * @module sidepanel/components/groupsTab/useGroupsActivationTopUp
 * @description Once per activation, tops up a complete snapshot older than the drift interval.
 * @see docs/state-management.md
 */
import { useEffect, useRef } from 'react';
import { DRIFT_CHECK_INTERVAL_MS } from '../../../shared/snapshot/syncMeta';
import type { UseGroupsLoaderResult } from '../../hooks/useGroupsLoader';

interface UseGroupsActivationTopUpOptions {
  isActive: boolean;
  loading: boolean;
  targetTabId: number | null;
  oktaOrigin?: string;
  snapshotComplete: boolean;
  lastFullWalkAt: number | null;
  loadAllGroups: UseGroupsLoaderResult['loadAllGroups'];
}

// Activation top-up. The background syncs on an Okta page load and on its alarm,
// but a panel left open across an idle stretch comes back to a list older than the
// drift interval. Once per activation, a complete snapshot that old asks for the
// cheapest honest sync — unforced, so `nextSyncMode` picks delta, drift check or
// nothing. Never while hidden, and never a first load: a list never loaded stays
// behind "Load All Groups". Silent: the user did not ask for it, so a failure
// raises no banner and clears none. `lastFullWalkAt` does not move on a delta, so this
// tab's own last top-up also counts as fresh — one top-up per interval, at most.
export function useGroupsActivationTopUp({
  isActive,
  loading,
  targetTabId,
  oktaOrigin,
  snapshotComplete,
  lastFullWalkAt,
  loadAllGroups,
}: UseGroupsActivationTopUpOptions): void {
  const toppedUpRef = useRef(false);
  const lastTopUpAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isActive) {
      toppedUpRef.current = false;
      return;
    }
    if (toppedUpRef.current || loading || targetTabId === null || !oktaOrigin) return;
    if (!snapshotComplete || lastFullWalkAt === null) return;
    const freshAt = Math.max(lastFullWalkAt, lastTopUpAtRef.current ?? 0);
    const now = Date.now();
    if (now - freshAt < DRIFT_CHECK_INTERVAL_MS) return;
    toppedUpRef.current = true;
    lastTopUpAtRef.current = now;
    void loadAllGroups(false, { silent: true });
  }, [isActive, loading, targetTabId, oktaOrigin, snapshotComplete, lastFullWalkAt, loadAllGroups]);
}
