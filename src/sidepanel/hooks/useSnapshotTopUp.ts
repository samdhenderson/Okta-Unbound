/**
 * @module sidepanel/hooks/useSnapshotTopUp
 * @description Home's one top-up of the org snapshot per mount.
 *
 * @remarks
 * - Search and the launchpad read groups and group rules from the snapshot the shell mounts
 *   ({@link module:sidepanel/contexts/OrgEntityIndexContext}), and Export's org reports read
 *   it too.
 * - The background tops the snapshot up as the reader navigates the admin console. Home
 *   tops it up once more on its first activation, when it is older than
 *   {@link SNAPSHOT_TOP_UP_MAX_AGE_MS}.
 * - A warm visit costs nothing. A top-up is `sync(false)`: 0–1 requests per collection,
 *   never a forced walk.
 * - One call, not one per collection, because `syncSnapshot` is org-wide and coalesces
 *   callers per origin. Nothing is spent from a hidden Home or without a connected Okta tab.
 */
import { useEffect, useRef } from 'react';
import type { OrgEntityIndex } from './useOrgEntityIndex';

/**
 * How old the snapshot may be before Home tops it up on activation. Decides
 * *whether to ask at all*, so passing through Home does not cost a drift check
 * every time.
 */
export const SNAPSHOT_TOP_UP_MAX_AGE_MS = 60 * 60 * 1000;

/** Options for {@link useSnapshotTopUp}. */
export interface UseSnapshotTopUpOptions {
  /** The already-mounted snapshot handles. */
  index: OrgEntityIndex;
  /** Whether Home is the tab on screen. */
  enabled: boolean;
  /** Whether a live Okta tab is connected; without one nothing can sync. */
  connected: boolean;
}

/**
 * Top the snapshot up once per mount, when it is stale.
 *
 * @param options - See {@link UseSnapshotTopUpOptions}.
 */
export function useSnapshotTopUp({ index, enabled, connected }: UseSnapshotTopUpOptions): void {
  const { groups, rules } = index;
  // The oldest finished walk of the two collections Home's readers lean on;
  // `null` when either has never finished one.
  const readAt =
    groups.lastFullWalkAt === null || rules.lastFullWalkAt === null
      ? null
      : Math.min(groups.lastFullWalkAt, rules.lastFullWalkAt);

  // Refs, not state: rendering on either says nothing new, and a second
  // activation must not re-arm the top-up.
  const toppedUp = useRef(false);
  // `useOrgSnapshot` starts at `isReading: false` and flips it true in its own
  // mount effect, so on the first commit a warm org looks identical to a cold
  // one. The decision waits until a read has been observed to start.
  const sawReading = useRef(false);
  const anyReading = groups.isReading || rules.isReading;
  // `syncSnapshot` is org-wide, so the groups handle's `sync` serves for all.
  const { sync } = groups;

  useEffect(() => {
    // Still reading: the age is not yet known.
    if (anyReading) {
      sawReading.current = true;
      return;
    }
    if (!sawReading.current) return;
    if (!enabled || !connected || toppedUp.current) return;
    toppedUp.current = true;
    // The clock is read here, not during render: it is not a render input.
    if (readAt !== null && Date.now() - readAt <= SNAPSHOT_TOP_UP_MAX_AGE_MS) return;
    void sync(false);
    // `toppedUp` makes a new `sync` identity a no-op after the one top-up.
  }, [enabled, connected, readAt, anyReading, sync]);
}
