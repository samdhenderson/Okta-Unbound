/**
 * @module sidepanel/hooks/useUserDetailPanes
 * @description Everything the user-detail rung's three panes need, in one hook.
 *
 * The rung shows Groups, Apps and Profile as three tabbed panes of one card. Which
 * pane is on screen is the only piece of that state the rung's neighbours read, so
 * `pane` lifts to here while every filter, pill and disclosure stays local. Panes
 * are hidden rather than unmounted, so local state survives a pane switch.
 *
 * Nothing loads until its pane is asked for: each load is gated on its own pane
 * with the deferred re-arm from `docs/state-management.md` (`enabled` in the guard
 * and in the dependency array), and the whole hook is gated on the Users tab being
 * visible. The profile schema is read once per org, never per user. The user's app
 * assignments load on the Profile pane too — not for the list, but for the
 * editability gate, since `master.priority` names app instances and attachment is
 * what turns an org-wide `PROFILE_MASTER` into a fact about one person. That read
 * shares the Apps pane's cache key but not `useUserApps`, whose per-app fan-out to
 * name granting groups the Profile pane must not pay for.
 *
 * `appCount` comes from the completed walk — a first-page count would undercount —
 * and is `undefined` until `useUserApps.hasLoaded`, never derived from
 * `apps.length`, so a loaded zero stays distinguishable from an unloaded list.
 *
 * Profile attributes and rule names are tenant data and frequently PII: nothing
 * here logs any of it, and `allProfileAttributes` has already dropped every
 * security-sensitive key before a descriptor exists.
 */

import { useMemo, useState } from 'react';
import type { GroupMembership, OktaUser } from '../../shared/types';
import type { OktaUserProfileSchema } from '../../shared/schemas/okta';
import type { ProfileDisplayConfig } from '../../shared/storage/profileDisplayStore';
import { useEntityQuery } from '../cache/useEntityQuery';
import { cacheKeys, TTL_LONG } from '../cache/keys';
import {
  allProfileAttributes,
  type AttributeDescriptor,
} from '../components/users/profileAttributes';
import { profileMastering, type ProfileMastering } from '../components/users/profileEditability';
import { profileRuleReads, type ProfileRuleReads } from '../components/users/profileRuleReads';
import { useOktaApi } from './useOktaApi';
import { useProfileDisplayConfig } from './useProfileDisplayConfig';
import { useUserApps, type AppsByGroupId } from './useUserApps';
import type { UserAppAssignment, UserAppsResult } from './useOktaApi/userOperations';
import type { RuleInventoryState } from './useUserMemberships';
import { userDisplayName } from '../../shared/utils/userDisplay';
import { useWorkingSetEntry } from './useWorkingSetEntry';

/** Which pane of the user-detail rung is on screen. */
export type UserDetailPane = 'groups' | 'apps' | 'profile';

/** Pane keys as the Home tab's working set shows them back to the reader. */
const PANE_LABEL: Record<UserDetailPane, string> = {
  groups: 'Groups',
  apps: 'Apps',
  profile: 'Profile',
};

/** Options for {@link useUserDetailPanes}. */
export interface UseUserDetailPanesOptions {
  /** The user whose detail rung is open, or `null` when none is selected. */
  user: OktaUser | null;
  /** Chrome tab id of the connected Okta tab; nothing loads without one. */
  targetTabId?: number;
  /** Okta org origin — the key both the schema and the display config are held under. */
  oktaOrigin: string | null;
  /**
   * The user's analysed memberships, as the rung already holds them, or
   * `undefined` when nobody has read them — before the first load, or after one
   * that failed. Never substituted with `[]`: that is the claim *this user is in
   * no groups*, which every rule clause below would then answer from.
   */
  memberships: GroupMembership[] | undefined;
  /**
   * The org-wide group-rule inventory from
   * {@link sidepanel/hooks/useUserMemberships.useUserMemberships}. Only the
   * `available` state produces rule marks: `unresolved` and `unavailable` both
   * render as *no* marks, never as "no rule reads this".
   */
  rules: RuleInventoryState;
  /**
   * Whether the Users tab is the visible one. Gates both loads, so a hidden tab
   * spends no scheduler budget. Defaults to `true`.
   */
  enabled?: boolean;
}

/** What {@link useUserDetailPanes} returns. */
export interface UseUserDetailPanesReturn {
  /** Which pane is on screen. */
  pane: UserDetailPane;
  /** Selects a pane. Loads gated on that pane run on the first switch to it. */
  setPane: (pane: UserDetailPane) => void;

  /** The user's app assignments, granting group filled in wherever it is known. */
  apps: UserAppAssignment[];
  /** `true` while the apps list is loading with nothing cached to show. */
  isLoadingApps: boolean;
  /** `false` when the app pagination walk did not finish; the pane must say so. */
  appsComplete: boolean;
  /** Group id → the labels of the apps that group grants — the Groups pane's `Also grants:` line. */
  appsByGroupId: AppsByGroupId;
  /**
   * How many apps the user has, for the header's metric — `undefined` until the
   * list has loaded something. See the module header for why zero is omitted.
   */
  appCount?: number;

  /** Every attribute of this user's profile, empty ones included. */
  attributes: AttributeDescriptor[];
  /** `true` while the org's profile schema is loading with nothing cached. */
  isLoadingProfile: boolean;
  /** The admin's reconciled profile-display configuration for this org. */
  profileConfig: ProfileDisplayConfig;
  /** Applies one patch to the configuration and persists it (coalesced). */
  updateProfileConfig: (patch: Partial<ProfileDisplayConfig>) => void;
  /**
   * Attribute Okta name → the names of the rules that read it *and* currently
   * grant this user access. Attributes no qualifying rule reads are absent from
   * the map.
   *
   * `undefined` is the third value and means **not computed** — the org rule
   * inventory has not resolved, or this user's memberships have not been read, so
   * no rule was consulted about any attribute. `{}` would say the opposite: that
   * every attribute was checked and no rule reads any of them.
   */
  ruleReads: ProfileRuleReads | undefined;
  /**
   * Which profile sources are attached to this user, for the editability gate.
   *
   * Empty (`{}`) until the Profile pane's app walk has finished, which reads as
   * "cannot say" and leaves every externally-mastered attribute locked — the
   * conservative direction.
   */
  mastering: ProfileMastering;
}

/**
 * Owns the user-detail rung's pane selection and the two loads that hang off it.
 *
 * @param options - See {@link UseUserDetailPanesOptions}.
 * @returns The pane selector plus the apps and profile data — see
 *   {@link UseUserDetailPanesReturn}.
 *
 * @example
 * ```tsx
 * const panes = useUserDetailPanes({
 *   user: selectedUser,
 *   targetTabId,
 *   oktaOrigin,
 *   memberships,
 *   rules,
 *   enabled: isActive,
 * });
 * ```
 */
export function useUserDetailPanes({
  user,
  targetTabId,
  oktaOrigin,
  memberships,
  rules,
  enabled = true,
}: UseUserDetailPanesOptions): UseUserDetailPanesReturn {
  const [pane, setPane] = useState<UserDetailPane>('groups');
  const { getUserProfileSchema, getUserApps } = useOktaApi({ targetTabId: targetTabId ?? null });

  // A new user opens on Groups, rather than inheriting whichever pane the previous
  // user was left on. Adjusted during render on the input change, so React
  // re-renders without committing the intermediate frame and the panes never flash
  // the outgoing user's tab.
  const userId = user?.id ?? null;
  const [paneUserId, setPaneUserId] = useState<string | null>(userId);
  if (paneUserId !== userId) {
    setPaneUserId(userId);
    setPane('groups');
  }

  // Here rather than in the navigation machinery because this rung is the only
  // surface that knows all four facts at once: which kind, which id, what it is
  // called, and which pane is open. Gated on the same `enabled` as the loads, since
  // a hidden rung must not keep re-asserting itself as the most recent thing the
  // reader looked at.
  useWorkingSetEntry({
    origin: oktaOrigin,
    kind: 'user',
    id: userId,
    name: user ? userDisplayName(user) : null,
    pane: PANE_LABEL[pane],
    enabled,
  });

  const appsResult = useUserApps(userId, {
    targetTabId: targetTabId ?? null,
    memberships,
    // Scopes the org snapshot the granting-group fallback consults before it
    // walks anything — see `useUserApps`' "The snapshot answers first".
    oktaOrigin,
    enabled: enabled && pane === 'apps',
  });

  // Org-wide, never per user: the full profile-attribute definition, including
  // attributes this user has not set. Deferred until the Profile pane is asked for,
  // then held for TTL_LONG.
  const schemaQuery = useEntityQuery<OktaUserProfileSchema | null>(
    cacheKeys.userSchema(oktaOrigin),
    () => getUserProfileSchema(),
    { ttl: TTL_LONG, enabled: enabled && pane === 'profile' && Boolean(targetTabId) },
  );

  // The same key `useUserApps` uses: whichever pane is opened first pays for the
  // walk and the other reads it back from the cache.
  const masteringApps = useEntityQuery<UserAppsResult>(
    cacheKeys.userApps(userId ?? 'none'),
    () => getUserApps(userId as string),
    { enabled: enabled && pane === 'profile' && Boolean(userId) },
  );

  // An incomplete walk is discarded rather than trusted: the gate's only question
  // is whether a mastering app is *absent*, and a truncated list answers "absent"
  // for every app it never reached.
  const mastering = useMemo(
    () => profileMastering(masteringApps.data?.apps, masteringApps.data?.complete ?? false),
    [masteringApps.data],
  );

  const attributes = useMemo(
    () => (user ? allProfileAttributes(user, schemaQuery.data) : []),
    [user, schemaQuery.data],
  );

  // The hook memoizes on the joined names, so a fresh array each render is fine.
  const attributeNames = attributes.map((attribute) => attribute.name);
  // `reset` is not taken: the display editor resets its own draft, so Cancel can
  // still undo a reset that was never written.
  const { config: profileConfig, update: updateProfileConfig } = useProfileDisplayConfig(
    oktaOrigin,
    attributeNames,
  );

  // `unresolved` and `unavailable` collapse to one answer here, deliberately and
  // visibly: neither can name the rules that read an attribute, and this pane has
  // no affordance that would tell an admin the two apart. An unread membership
  // list is the same kind of "cannot say" — `grantsAccess` is answered from the
  // group ids, so feeding it `[]` would report every rule as granting nothing.
  //
  // All three yield `undefined`, never `{}`: an empty map is the *finding* that no
  // rule reads anything on this profile, and the pane counts and filters on it.
  const ruleReads = useMemo(
    () =>
      user && rules.status === 'available' && memberships
        ? profileRuleReads(rules.rules, user, memberships)
        : undefined,
    [rules, user, memberships],
  );

  return {
    pane,
    setPane,

    apps: appsResult.apps,
    isLoadingApps: appsResult.isLoading,
    appsComplete: appsResult.complete,
    appsByGroupId: appsResult.appsByGroupId,
    appCount: appsResult.hasLoaded ? appsResult.apps.length : undefined,

    attributes,
    isLoadingProfile: schemaQuery.isLoading,
    profileConfig,
    updateProfileConfig,
    ruleReads,
    mastering,
  };
}
