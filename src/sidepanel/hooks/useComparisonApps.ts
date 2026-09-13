/**
 * @module sidepanel/hooks/useComparisonApps
 * @description Loads and holds the app-assignment side of the user-comparison view.
 *
 * Fetches both users' app lists whenever the compared user changes, and exposes
 * them plus a loading flag.
 */

import { useState, useEffect, useCallback } from 'react';
import { useOktaApi } from './useOktaApi';
import type { OktaUser } from '../../shared/types';
import type { UserAppAssignment } from './useOktaApi/userOperations';

/** Inputs to {@link useComparisonApps}. */
interface UseComparisonAppsOptions {
  /** Tab id of the Okta session to query through. */
  targetTabId: number;
  /** The fixed "context" user (left-hand side of the comparison). */
  contextUserId: string;
  /** The user currently being compared against, or `null` when none is selected. */
  comparedUser: OktaUser | null;
}

/** Value returned by {@link useComparisonApps}. */
interface UseComparisonAppsReturn {
  /**
   * App assignments for the context user. The full {@link UserAppAssignment}
   * rather than the narrower `AppEntry`, because `isProfileSource` rides the same
   * walk and the profile-editability gate resolves `PROFILE_MASTER` against it.
   */
  contextApps: UserAppAssignment[];
  /** App assignments for the compared user. See {@link contextApps}. */
  comparedApps: UserAppAssignment[];
  /** True while both users' app lists are being (re)fetched. */
  isLoadingApps: boolean;
  /**
   * Whether a walk has actually returned. An empty `contextApps` otherwise means
   * either "not loaded yet" or "genuinely no apps", and a consumer that collapses
   * the two reads "no profile source" off a list that never arrived.
   */
  appsLoaded: boolean;
  /**
   * True when either user's app walk did not finish, so the lists above are short
   * by an unknown amount. Consumers must not present a count, an overlap
   * percentage, or an "only X has this" conclusion drawn from them as fact.
   */
  appsIncomplete: boolean;
  /** Clears both app lists (but not the loading flag). */
  resetApps: () => void;
}

/**
 * Owns the app-assignment half of the comparison: both users' apps are refetched
 * together every time `comparedUser` changes (they are not cached or keyed by the
 * context user), guarded by a `cancelled` flag so a stale run cannot write state.
 *
 * `getUserApps` never rejects — it resolves with whatever pages it collected plus
 * a `complete` flag — so there is no `.catch` here. A short walk surfaces as
 * {@link UseComparisonAppsReturn.appsIncomplete} rather than as an empty list that
 * would read as "0 apps". The HTTP status is logged at the boundary.
 */
export function useComparisonApps({
  targetTabId,
  contextUserId,
  comparedUser,
}: UseComparisonAppsOptions): UseComparisonAppsReturn {
  const { getUserApps } = useOktaApi({ targetTabId: targetTabId ?? null });

  const [contextApps, setContextApps] = useState<UserAppAssignment[]>([]);
  const [comparedApps, setComparedApps] = useState<UserAppAssignment[]>([]);
  const [isLoadingApps, setIsLoadingApps] = useState(false);
  // Cleared by `resetApps`, so "empty because nothing has run" never reads as
  // "empty because there is nothing".
  const [appsLoaded, setAppsLoaded] = useState(false);
  // Starts false and is only ever set from a completed load: "nothing has failed"
  // is the honest reading before anything has been attempted.
  const [appsIncomplete, setAppsIncomplete] = useState(false);

  useEffect(() => {
    if (!comparedUser) return;

    let cancelled = false;
    setIsLoadingApps(true);
    // No .catch: getUserApps never rejects. A failure arrives as `complete: false`.
    Promise.all([getUserApps(contextUserId), getUserApps(comparedUser.id)])
      .then(([context, compared]) => {
        if (cancelled) return;
        setContextApps(context.apps);
        setComparedApps(compared.apps);
        // Either side being short makes the comparison unreliable: the buckets are
        // a set difference, so a missing row becomes a spurious "only the other
        // user has this".
        setAppsIncomplete(!context.complete || !compared.complete);
        setAppsLoaded(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingApps(false);
      });

    return () => {
      cancelled = true;
    };
    // Kept keyed on [comparedUser] only — getUserApps is stable now that useOktaApi
    // is memoized; widening the deps is a deliberate follow-up, not this split.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comparedUser]);

  // Clears the app lists but not `isLoadingApps`. The incomplete flag does clear:
  // it describes the lists being cleared.
  const resetApps = useCallback(() => {
    setContextApps([]);
    setComparedApps([]);
    setAppsIncomplete(false);
    // Cleared with the lists it describes: leaving it set would present the
    // emptied arrays as a finished answer.
    setAppsLoaded(false);
  }, []);

  return { contextApps, comparedApps, isLoadingApps, appsLoaded, appsIncomplete, resetApps };
}
