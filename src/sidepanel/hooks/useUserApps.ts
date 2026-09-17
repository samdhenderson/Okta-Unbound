/**
 * @module sidepanel/hooks/useUserApps
 * @description Loads one user's app assignments for the Users tab's Apps pane, and names the group behind each one.
 *
 * The primary walk already names the grantor for free: `getUserApps` asks with
 * `expand=user/{id}`, and Okta puts the granting group in that embed's
 * `_links.group.href`, so every `grantGroupId` from it costs no extra request.
 *
 * Rows the embed leaves unnamed, and only those whose scope is `'GROUP'`, go to
 * a fallback that walks `appOperations.getAppGroupAssignments` and intersects
 * the app's groups with the user's memberships. That is one paginated walk per
 * unresolved app, so it runs through `coreApi.runOperation` and is visible in
 * the ActivityBar with live counts and a working Cancel. Each walk is cached
 * under `cacheKeys.appGroups(appId)` at {@link TTL_LONG}.
 *
 * The fallback first reads the org snapshot's `appGroups` collection and drops
 * every app it already has rows for. The snapshot covers `GROUP_PUSH` apps only,
 * so an app with no rows means nobody asked, never "no groups" — those apps
 * still walk, and only the snapshot-served ones are left out of the
 * ActivityBar's count.
 *
 * Three things it refuses to conclude: an intersection of more than one member
 * group leaves the row unresolved rather than picking a grantor; a failed walk
 * (`null`) is not an empty one (`[]`); and a partial primary walk surfaces as
 * `complete: false`, never as a shorter list.
 *
 * App labels, group names and `_links` hrefs are end-user-controllable Okta data
 * and are never logged — identifiers and counts only.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useOktaApi } from './useOktaApi';
import { useEntityQuery } from '../cache/useEntityQuery';
import { getOrFetch } from '../cache/entityCache';
import { readAppGroupsFromSnapshot } from '../cache/appGroupSnapshot';
import { cacheKeys, TTL_LONG } from '../cache/keys';
import { createLogger } from '../../shared/utils/logger';
import { summarizeAppSources, indexAppsByGroup } from '../components/users/appSourceSummary';
import type { AppsByGroupId } from '../components/users/appSourceSummary';
import type { GroupMembership } from '../../shared/types';
import type { UserAppAssignment, UserAppsResult } from './useOktaApi/userOperations';

const log = createLogger('useUserApps');

/** Inputs to {@link useUserApps} beyond the user id. */
export interface UseUserAppsOptions {
  /** Tab whose content script holds the live Okta session. */
  targetTabId: number | null;
  /**
   * The user's group memberships, as the detail rung already holds them. Taken as
   * an argument rather than fetched, so no second
   * `GET /api/v1/users/{id}/groups` can disagree with the Groups pane. Used only
   * to name a group Okta already credited and to narrow the fallback's
   * candidates, never to infer a source Okta did not report.
   *
   * `undefined` when the list has not been read. This is the one consumer where
   * treating that as empty is honest, and only because of the sentence above: an
   * unread list costs a group *name* and a narrower fallback, never a claimed
   * source. Every other consumer must withhold instead.
   */
  memberships: GroupMembership[] | undefined;
  /**
   * Connected org origin, which scopes the snapshot the fallback consults first.
   * Omitting it costs correctness nothing: the fallback then walks every
   * unresolved app.
   */
  oktaOrigin?: string | null;
  /**
   * Whether the Apps pane is the visible one. Defaults to `true`.
   *
   * The **deferred re-arm** gate from `docs/state-management.md`: `enabled` sits
   * in the guard *and* in the dependency array below, so entering the pane late
   * runs the deferred work rather than dropping it, and returning to the pane is
   * not a refetch.
   */
  enabled?: boolean;
}

/** What {@link useUserApps} returns. */
export interface UseUserAppsResult {
  /**
   * The user's assignments, with `grantGroupId` filled in wherever it is known —
   * from the zero-cost embed, or from a fallback walk that has since resolved.
   */
  apps: UserAppAssignment[];
  /** `true` while the app list is loading with nothing cached to show. */
  isLoading: boolean;
  /** Message from the last failed load, or `null`. */
  error: string | null;
  /**
   * `false` when the pagination walk did not finish, so the list is short by an
   * unknown amount. The pane must say so rather than presenting a partial walk as
   * a complete answer. `true` before anything has loaded, since nothing has
   * failed yet.
   */
  complete: boolean;
  /**
   * Whether a walk has actually returned. `apps.length === 0` means either
   * nothing has loaded yet or the user genuinely has none; a consumer that
   * collapses the two flashes a `0` it has not earned or hides a real one.
   */
  hasLoaded: boolean;
  /**
   * Group id → the labels of the apps this user gets through that group — the
   * inverse of the pane, for the Groups pane's `Also grants:` line.
   *
   * Only groups Okta actually credited appear; a row whose source is unknown is
   * filed under nothing.
   */
  appsByGroupId: AppsByGroupId;
  /**
   * `true` while the granting-group fallback is walking. The work is already
   * visible in the ActivityBar; this lets the pane caveat the rows it has not
   * finished resolving.
   */
  isResolvingSources: boolean;
}

/** Rows the embed left unnamed but which Okta says came from *some* group. */
function unresolvedGroupApps(apps: UserAppAssignment[]): UserAppAssignment[] {
  // `scope === 'GROUP'` is the whole filter: a row with no scope is unknown, and
  // walking to narrow candidates for it would be paying for a guess.
  return apps.filter((app) => app.grantGroupId === undefined && app.scope === 'GROUP');
}

/**
 * Name the grantor from an app's assigned groups, wherever those groups came
 * from — the snapshot or a walk.
 *
 * `null` groups is "the walk failed", `[]` is "Okta says no groups", and neither
 * becomes an answer about this user. Exactly one shared group names the grantor;
 * two or more leaves the row unresolved.
 *
 * @param groupIds - Groups assigned to the app, or `null` when unknown.
 * @returns `[appId, groupId]` when exactly one group is shared, else `null`.
 */
function nameGrantor(
  appId: string,
  groupIds: string[] | null,
  memberGroupIds: Set<string>,
): [string, string] | null {
  if (!groupIds) return null;
  const candidates = groupIds.filter((id) => memberGroupIds.has(id));
  return candidates.length === 1 ? [appId, candidates[0]] : null;
}

/** What {@link resolveGrantingGroups} needs to do its work. */
interface ResolveGrantingGroupsOptions {
  /** Apps whose granting group the embed did not name. */
  appIds: string[];
  /** The user's group memberships, as ids. */
  memberGroupIds: Set<string>;
  /** Org origin scoping the snapshot read; `null` skips it. */
  oktaOrigin?: string | null;
  /** The two api surfaces this needs, read off the hook's stable ref. */
  api: {
    getAppGroupAssignments: (appId: string, planId?: string) => Promise<string[] | null>;
    runOperation: ReturnType<typeof useOktaApi>['runOperation'];
  };
  /** Called with each batch of `appId → groupId` attributions as it lands. */
  onResolved: (named: Record<string, string>) => void;
}

/**
 * Resolve the granting group for each unresolved app — from the snapshot where
 * it already knows, and from a walk only where it does not.
 *
 * At module scope rather than inside the effect: an inline `async` closure in a
 * `useEffect` makes the React Compiler bail on the whole hook, which turns off
 * the `react-hooks/refs` analysis guarding the render-time ref assignments below.
 *
 * @returns Resolves when every app has been attributed or given up on. Never
 * rejects — a failure is an unnamed row, not a broken pane.
 */
async function resolveGrantingGroups({
  appIds,
  memberGroupIds,
  oktaOrigin,
  api,
  onResolved,
}: ResolveGrantingGroupsOptions): Promise<void> {
  // Apps the snapshot has rows for cost nothing. Absence there means the
  // snapshot never asked (it covers `GROUP_PUSH` apps only), never that the app
  // has no groups, so those apps still walk.
  let fromSnapshot = new Map<string, string[]>();
  try {
    fromSnapshot = await readAppGroupsFromSnapshot(oktaOrigin);
  } catch {
    // A snapshot read that failed just means everything walks, as before.
    log.warn('Snapshot app-group read failed; walking every app instead', {
      code: 'user_apps_snapshot_read_failed',
    });
  }

  const servedLocally: Record<string, string> = {};
  const toWalk: string[] = [];
  for (const appId of appIds) {
    const groupIds = fromSnapshot.get(appId);
    if (groupIds === undefined) {
      toWalk.push(appId);
      continue;
    }
    const named = nameGrantor(appId, groupIds, memberGroupIds);
    if (named) servedLocally[named[0]] = named[1];
  }
  onResolved(servedLocally);

  if (toWalk.length === 0) {
    log.info('granting-group fallback served entirely from the snapshot', {
      code: 'user_apps_grant_group_fallback',
      attempted: appIds.length,
      fromSnapshot: appIds.length,
      resolved: Object.keys(servedLocally).length,
    });
    return;
  }

  // One tracked, cancellable operation rather than N loose promises, so a walk
  // linear in app count is on screen while it is spent. Only apps that actually
  // cost a request are counted into it.
  const outcome = await api.runOperation<string, [string, string] | null>(
    'Name the groups granting these apps',
    toWalk,
    async (appId, _index, planId) =>
      nameGrantor(
        appId,
        await getOrFetch<string[] | null>(
          cacheKeys.appGroups(appId),
          () => api.getAppGroupAssignments(appId, planId),
          { ttl: TTL_LONG },
        ),
        memberGroupIds,
      ),
    {
      message: ({ completed, total }) => `Naming granting groups (${completed}/${total})`,
      // `toWalk` has already excluded the apps a cache hit will serve for free.
      plan: { endpoint: '/api/v1/apps', method: 'GET' },
    },
  );

  const named: Record<string, string> = {};
  for (const result of outcome.results) {
    if (result.status === 'fulfilled' && result.value) {
      named[result.value[0]] = result.value[1];
    }
  }
  onResolved(named);

  // Counts and outcomes only — never an app label, a group name or an href.
  log.info('granting-group fallback finished', {
    code: 'user_apps_grant_group_fallback',
    attempted: appIds.length,
    fromSnapshot: appIds.length - toWalk.length,
    resolved: Object.keys(named).length + Object.keys(servedLocally).length,
    failed: outcome.failed,
    cancelled: outcome.cancelled,
  });
}

/**
 * Load a user's apps and name the group behind each assignment.
 *
 * @param userId - The user whose apps to list, or `null` when no user is open.
 * @param options - See {@link UseUserAppsOptions}.
 * @returns See {@link UseUserAppsResult}.
 */
export function useUserApps(
  userId: string | null,
  { targetTabId, memberships, oktaOrigin, enabled = true }: UseUserAppsOptions,
): UseUserAppsResult {
  const { getUserApps, getAppGroupAssignments, runOperation } = useOktaApi({ targetTabId });

  // Group ids resolved by the fallback, keyed by app id. Held beside the cached
  // list, not written into it: that value is what Okta returned.
  const [resolved, setResolved] = useState<Record<string, string>>({});
  const [isResolvingSources, setIsResolvingSources] = useState(false);

  const query = useEntityQuery<UserAppsResult>(
    cacheKeys.userApps(userId ?? 'none'),
    () => getUserApps(userId as string),
    // A null user id can never fetch, whatever the pane is doing.
    { enabled: enabled && Boolean(userId) },
  );

  const data = query.data;

  // Latched per (user, app set), so returning to the pane replays nothing.
  const attemptedRef = useRef<string | null>(null);

  // A fresh user starts from no derived answers, or one person's apps end up
  // filed under another's groups.
  useEffect(() => {
    setResolved({});
    attemptedRef.current = null;
  }, [userId]);

  // Read through refs so the operation effect keys on which apps need resolving
  // rather than on identities that change every render. Assigned during render,
  // the exception `useGroupMembersCache` documents: an effect would lag one
  // commit and intersect against the previous render's memberships.
  const membershipIdsRef = useRef<string[]>([]);
  // eslint-disable-next-line react-hooks/refs
  membershipIdsRef.current = (memberships ?? []).map((m) => m.group.id);
  const apiRef = useRef({ getAppGroupAssignments, runOperation });
  // eslint-disable-next-line react-hooks/refs
  apiRef.current = { getAppGroupAssignments, runOperation };

  const pending = useMemo(() => (data ? unresolvedGroupApps(data.apps) : []), [data]);
  // Identity of the work, not of the array: a re-render with the same apps must
  // not re-arm the effect.
  const pendingKey = pending.map((app) => app.id).join(',');

  useEffect(() => {
    // `enabled` is in the guard AND the dependency array — the deferred re-arm.
    // Entering the pane later runs this; it is not dropped, and it is not redone.
    if (!enabled || !userId || pendingKey === '') return;

    // The origin is in the latch because it selects a data source: the same user
    // and app set against a different org's snapshot is a different question.
    const latch = `${userId}:${oktaOrigin ?? ''}:${pendingKey}`;
    if (attemptedRef.current === latch) return;
    attemptedRef.current = latch;

    let cancelled = false;
    setIsResolvingSources(true);

    resolveGrantingGroups({
      appIds: pendingKey.split(','),
      memberGroupIds: new Set(membershipIdsRef.current),
      oktaOrigin,
      api: apiRef.current,
      onResolved: (named) => {
        if (!cancelled && Object.keys(named).length > 0) {
          setResolved((prev) => ({ ...prev, ...named }));
        }
      },
    }).finally(() => {
      if (!cancelled) setIsResolvingSources(false);
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, userId, oktaOrigin, pendingKey]);

  const apps = useMemo(() => {
    if (!data) return [];
    if (Object.keys(resolved).length === 0) return data.apps;
    return data.apps.map((app) =>
      app.grantGroupId === undefined && resolved[app.id]
        ? { ...app, grantGroupId: resolved[app.id] }
        : app,
    );
  }, [data, resolved]);

  const appsByGroupId = useMemo(
    () => indexAppsByGroup(summarizeAppSources(apps, memberships ?? []).rows),
    [apps, memberships],
  );

  return {
    apps,
    isLoading: query.isLoading,
    error: query.error,
    // A walk has returned. Not `apps.length > 0` — see UseUserAppsResult.
    hasLoaded: data !== null,
    // Nothing loaded yet is not a failed walk: `true` until a walk says otherwise.
    complete: data ? data.complete : true,
    appsByGroupId,
    isResolvingSources,
  };
}

/** Re-exported so a consumer types its `Also grants:` map without a deep import. */
export type { AppsByGroupId };
