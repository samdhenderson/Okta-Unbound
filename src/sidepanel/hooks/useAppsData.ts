/**
 * @module sidepanel/hooks/useAppsData
 * @description Supplies the read-only Applications tab from the background-owned org
 * snapshot.
 *
 * Owns the loading flag and the last-fetch timestamp, and exposes a single `loadApps`
 * trigger. A fatal sync failure is reported through a caller-supplied `onError` so the
 * tab shell decides how to surface it.
 *
 * Reading from the snapshot rather than a panel-owned cache buys two things: the
 * inventory outlives the panel, so a returning visit paints before a request is issued;
 * and apps are fresh at the same moment groups and rules are, which is what makes the
 * Overview's joins across the three trustworthy.
 */

import { useCallback } from 'react';
import { useOwedLoad } from './useOwedLoad';
import { useOrgSnapshot } from '../cache/useOrgSnapshot';
import type { OktaAppListItem } from '../../shared/schemas/okta';
import { createLogger } from '../../shared/utils/logger';
import type { ReadFailure } from '../../shared/readFailure';

const log = createLogger('useAppsData');

/** Options for {@link useAppsData}. */
export interface UseAppsDataOptions {
  /**
   * Surface a fatal load failure (`''` clears it). MUST be stable
   * (`useCallback`) — it is a dependency of the memoized `loadApps`.
   */
  onError: (message: string) => void;
  /** Connected Okta tab id; the auto-load is skipped while it is null. */
  targetTabId: number | null;
  /**
   * Connected org origin — what the snapshot is scoped by. Two Chrome tabs on
   * the same org read one inventory; a different org gets its own.
   */
  oktaOrigin?: string | null;
  /**
   * Whether the Applications tab is the visible one. The tab stays mounted while
   * hidden and the auto-load re-arms on every new `targetTabId`, so this gate keeps a
   * tab nobody is looking at from re-paging the inventory. Deferred, not dropped.
   * Defaults to `true`.
   */
  enabled?: boolean;
}

/** Return shape of {@link useAppsData}. */
export interface UseAppsDataReturn {
  /** Every app in the org, as far as the snapshot has them. */
  apps: OktaAppListItem[];
  /** Whether a load is in flight. */
  isLoading: boolean;
  /** ISO timestamp of the last completed full walk, or `null`. */
  lastFetchTime: string | null;
  /**
   * Whether the last walk finished. `false` means the list is a genuine prefix of the
   * org, not the whole of it.
   */
  complete: boolean;
  /** Load the inventory; `force` walks in full (the header's Refresh). */
  loadApps: (force?: boolean) => Promise<void>;
  /** Why the last load failed, as a reason code, or `null`. What the tab renders. */
  loadFailure: ReadFailure | null;
}

/**
 * Manage the Applications tab's data: the inventory, the loading flag, the last-fetch
 * timestamp, and the `loadApps` pipeline.
 */
export function useAppsData({
  onError,
  targetTabId,
  oktaOrigin,
  enabled = true,
}: UseAppsDataOptions): UseAppsDataReturn {
  const snapshot = useOrgSnapshot<OktaAppListItem>('apps', oktaOrigin, targetTabId, { enabled });
  const {
    rows: apps,
    sync,
    isSyncing,
    isReading,
    complete,
    lastFullWalkAt,
    failure: loadFailure,
  } = snapshot;

  const loadApps = useCallback(
    async (force: boolean = false) => {
      if (targetTabId == null) {
        onError('No Okta tab connected');
        return;
      }
      onError('');
      const failure = await sync(force);
      if (failure) {
        onError(failure);
        // Identifiers and outcome codes only — never app labels or a body.
        log.error('Failed to load applications', { code: 'load_apps_failed' });
      }
    },
    [onError, sync, targetTabId],
  );

  // Auto-load once per connected *target*, only while the tab is visible. The target
  // is the `(tab id, origin)` pair: navigating one Chrome tab between orgs changes the
  // origin while the id stays put, and a tab-id-only guard would never re-arm.
  //
  // `\u0000` as an escape, never a literal NUL, which would make this file binary to
  // grep(1) and invisible in diffs. Same runtime string either way.
  useOwedLoad(
    targetTabId == null ? null : `${targetTabId}\u0000${oktaOrigin ?? ''}`,
    enabled,
    () => {
      void loadApps();
    },
  );

  return {
    apps,
    isLoading: isSyncing || isReading,
    // Reported from the walk that produced these rows, not stamped at the call site:
    // an origin-scoped snapshot may have been filled by another panel session, or by
    // the background with no panel open at all.
    lastFetchTime: lastFullWalkAt === null ? null : new Date(lastFullWalkAt).toISOString(),
    complete,
    loadApps,
    loadFailure,
  };
}
