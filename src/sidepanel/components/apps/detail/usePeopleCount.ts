/**
 * @module sidepanel/components/apps/detail/usePeopleCount
 * @description The Access pane's *Count people* action: how many people an app
 * is assigned to, and how many of them hold an individual assignment.
 *
 * The total is not the sum of the group sizes — memberships overlap — so it is
 * withheld until this walk reads it: one request per 200 people, run only when
 * the admin asks, through the scheduler under a declared plan. A finished count
 * is cached (counts only, never a user) under `cacheKeys.appAssignmentScopes`;
 * a refusal or a failure is not.
 */
import { useCallback, useState } from 'react';
import { peek, setEntry } from '../../../cache/entityCache';
import { cacheKeys, TTL_SHORT } from '../../../cache/keys';
import type { AppAssignmentCounts } from '../../../hooks/useOktaApi/appOperations';
import type {
  AppAssignmentScopes,
  AppReadOutcome,
} from '../../../hooks/useOktaApi/appDetailOperations';

/** Where the count stands. */
export type PeopleCountState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; counts: AppAssignmentScopes }
  | { kind: 'forbidden' }
  | { kind: 'failed' };

/** Options for {@link usePeopleCount}. */
export interface UsePeopleCountOptions {
  /** The app to count; `undefined` while no rung is open. */
  appId: string | undefined;
  /** The walk. */
  countAppAssignmentScopes: (
    appId: string,
    knownTotal?: number | null,
  ) => Promise<AppReadOutcome<AppAssignmentScopes>>;
  /** Whether a tab is connected — without one, the action is not offered. */
  canRun: boolean;
}

/** What {@link usePeopleCount} exposes. */
export interface UsePeopleCountResult {
  state: PeopleCountState;
  /**
   * The assigned-user total when it is already known for free — the Apps list's
   * expanded row caches it — so the cost can be stated as an exact page count.
   * `null` when not known.
   */
  knownTotal: number | null;
  /** Start the walk; omitted when it cannot run. */
  run?: () => void;
  /** Drop this rung's own result, for a refresh that also drops the cache entry. */
  reset: () => void;
}

/**
 * Hold one app's *Count people* walk.
 *
 * @param options - See {@link UsePeopleCountOptions}.
 */
export function usePeopleCount({
  appId,
  countAppAssignmentScopes,
  canRun,
}: UsePeopleCountOptions): UsePeopleCountResult {
  const [runs, setRuns] = useState<{ appId: string; state: PeopleCountState } | null>(null);

  const cached = appId ? peek<AppAssignmentScopes>(cacheKeys.appAssignmentScopes(appId)) : null;
  const knownTotal = appId
    ? (peek<AppAssignmentCounts | null>(cacheKeys.appAssignmentCounts(appId))?.users ?? null)
    : null;

  const run = useCallback(() => {
    if (!appId) return;
    setRuns({ appId, state: { kind: 'running' } });
    void countAppAssignmentScopes(appId, knownTotal).then((outcome) => {
      let next: PeopleCountState;
      if (outcome.outcome === 'read') {
        setEntry(cacheKeys.appAssignmentScopes(appId), outcome.value, { ttl: TTL_SHORT });
        next = { kind: 'done', counts: outcome.value };
      } else next = { kind: outcome.outcome };
      setRuns((prev) => (prev && prev.appId === appId ? { appId, state: next } : prev));
    });
  }, [appId, countAppAssignmentScopes, knownTotal]);

  // Forget this rung's own runs; the cache entry is the caller's to drop.
  const reset = useCallback(() => setRuns(null), []);

  let state: PeopleCountState = { kind: 'idle' };
  if (runs && runs.appId === appId) state = runs.state;
  else if (cached) state = { kind: 'done', counts: cached };

  return { state, knownTotal, run: canRun && appId ? run : undefined, reset };
}
