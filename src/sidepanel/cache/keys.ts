/**
 * @module sidepanel/cache/keys
 * @description The single place {@link module:sidepanel/cache/entityCache} key
 * literals are written. A writer and an invalidator that disagree by one character
 * do not error — they address different entries, and the stale one is served
 * forever.
 *
 * Grammar: `[domain, ...scope]`. Composite keys are what make prefix invalidation
 * work — dropping `['memberSource']` drops every group's breakdown.
 *
 * An org-wide read scopes by `oktaOrigin`, never by tab id: two Chrome tabs on one
 * org must share an entry, two orgs must never share one, and a tab-id scope gets
 * both wrong. An entity-scoped read keys on the entity id alone, since Okta ids are
 * globally unique.
 */
import type { EntityKey } from './entityCache';

/**
 * Default lifetime, matching `entityCache`'s own default. For data a user expects
 * to reflect recent changes: memberships, assignments, inventories.
 */
export const TTL_SHORT = 5 * 60 * 1000;

/**
 * Extended lifetime, for results that cost many requests to rebuild and change
 * only when their inputs do.
 */
export const TTL_LONG = 30 * 60 * 1000;

/** Every `entityCache` key in the panel. Add new keys here rather than inline. */
export const cacheKeys = {
  /**
   * One org's application inventory, scoped by origin. `null`/`undefined`
   * collapses to a single `'unknown'` bucket, reachable only before the origin
   * has resolved.
   */
  apps: (oktaOrigin?: string | null): EntityKey => ['apps', oktaOrigin ?? 'unknown'],

  /**
   * A group's full member list, shared by `GroupOverview`,
   * `useGroupMembersCache` and `useGroupSource`.
   */
  groupMembers: (groupId: string): EntityKey => ['groupMembers', groupId],

  /**
   * A group's direct-vs-rule member breakdown — derived from
   * {@link cacheKeys.groupMembers} and far more expensive to rebuild.
   */
  memberSource: (groupId: string): EntityKey => ['memberSource', groupId],

  /**
   * A user's resolved group memberships. Written by `useUserMemberships` and
   * invalidated by `useUsersTabState` after a membership write.
   */
  userMemberships: (userId: string): EntityKey => ['userMemberships', userId],

  /** One application's detail record (status, sign-on mode, metadata). */
  appDetail: (appId: string): EntityKey => ['appDetail', appId],

  /**
   * One application's user/group assignment totals. Separate from
   * {@link cacheKeys.appDetail} because a different, many-request walk fills it.
   */
  appAssignmentCounts: (appId: string): EntityKey => ['appAssignmentCounts', appId],

  /**
   * One org's policy list for one policy type, e.g. `ACCESS_POLICY`. Scoped by
   * origin like every org-wide read; `null`/`undefined` collapses to `'unknown'`,
   * as {@link cacheKeys.apps} does.
   */
  policies: (oktaOrigin: string | null | undefined, policyType: string): EntityKey => [
    'policies',
    oktaOrigin ?? 'unknown',
    policyType,
  ],

  /**
   * The org's user-profile schema — every base and custom attribute definition
   * from `GET /api/v1/meta/schemas/user/default`. Org-wide, so scoped by origin.
   * Held at {@link TTL_LONG}: schema changes are rare and every user detail view
   * reads it.
   */
  userSchema: (oktaOrigin?: string | null): EntityKey => ['userSchema', oktaOrigin ?? 'unknown'],

  /**
   * One policy's rules — `GET /api/v1/policies/{id}/rules`. An entity read, so
   * keyed by the policy id alone. Read when a policy card is first expanded.
   */
  policyRules: (policyId: string): EntityKey => ['policyRules', policyId],

  /**
   * The id of the org's default user type — the one type `GET /api/v1/meta/types/user`
   * flags `default: true`. Org-wide, so scoped by origin. Held at {@link TTL_LONG}: the
   * default type is set at org creation and does not change. The rule preview's
   * custom-type count reads it.
   */
  defaultUserTypeId: (oktaOrigin?: string | null): EntityKey => [
    'defaultUserTypeId',
    oktaOrigin ?? 'unknown',
  ],

  /**
   * The ids of every group assigned to one application. Separate from
   * {@link cacheKeys.appAssignmentCounts} because the payloads differ, though both
   * come from a walk of `/api/v1/apps/{id}/groups`. Held at {@link TTL_LONG}: it
   * costs a full pagination walk per app and app-group assignments change rarely.
   */
  appGroups: (appId: string): EntityKey => ['appGroups', appId],

  /**
   * The groups one application is assigned to, each with its name and type —
   * the `expand=group` walk of `/api/v1/apps/{id}/groups`. Separate from
   * {@link cacheKeys.appGroups}, which holds the bare ids of the same walk.
   * Held at {@link TTL_LONG} for the same reason.
   */
  appGrantingGroups: (appId: string): EntityKey => ['appGrantingGroups', appId],

  /**
   * One group's display name, resolved by id — the backstop behind
   * `useGroupNameResolver` for the groups the org snapshot has not walked. Held at
   * {@link TTL_LONG}: a group name changes rarely, and the entry exists to make
   * the fallback fetch happen once rather than once per surface.
   */
  groupName: (groupId: string): EntityKey => ['groupName', groupId],

  /**
   * One user's application assignments, as `userOperations.getUserApps` reports
   * them. The cached value is the whole {@link UserAppsResult}, not just its rows:
   * a partial walk is a different fact from a short list, and caching only the
   * array would drop the incompleteness on the first cache hit.
   */
  userApps: (userId: string): EntityKey => ['userApps', userId],

  /**
   * One user's full `OktaUser` object, as the Overview rung loads it. A profile
   * save publishes the user Okta returned straight into this entry, so the rung
   * re-renders with the new values and spends no request. Not used by the Users
   * tab, which holds its selected user in React state.
   */
  userDetails: (userId: string): EntityKey => ['userDetails', userId],

  /**
   * One group's cached MFA-enrollment scan (`Map<userId, MemberMfaResult>`), so
   * navigating away and back does not rescan (one API call per member). Written by
   * `useMemberMfaScan`; invalidated by "Remove Deprovisioned", since a membership
   * change can make a cached scan describe users no longer in the group.
   */
  mfaScan: (groupId: string): EntityKey => ['mfaScan', groupId],

  /**
   * What Home states about one entity — a pin, or the concierge's page — read
   * once by id (`entityFacts/entityFacts`). Scoped by origin, unlike the other
   * entity reads: the entry is an answer *from one org*, and a `missing` cached
   * while connected to another org must never be served for a pin from the
   * first. A failed read is never cached.
   */
  entityFacts: (oktaOrigin: string | null | undefined, kind: string, id: string): EntityKey => [
    'entityFacts',
    oktaOrigin ?? 'unknown',
    kind,
    id,
  ],

  /**
   * One org's group rules, joined for display (rules, raw rows, stats,
   * conflicts) — the panel's single org-rules source, read through
   * `fetchGroupRulesRequest.loadOrgRules`. Scoped by origin so two orgs never
   * share an inventory. `null`/`undefined` is never written: an origin-less read
   * walks uncached. Every rule write drops the whole family
   * (`noteRuleWrite`).
   */
  orgRules: (oktaOrigin: string): EntityKey => ['orgRules', oktaOrigin],

  /**
   * One org's rule inventory as membership attribution reads it, plus the derived
   * conflict join (`detectConflicts` is quadratic in the org's rule count, so it
   * is paid once per key rather than once per consumer). Scoped by origin so a
   * second org's memberships are never classified against the first org's rules;
   * `null`/`undefined` collapses to `'unknown'`, as {@link cacheKeys.apps} does.
   * Read by `useUserMemberships`, and by Ask's cost quote to tell a warm read.
   * Every rule write drops the whole family (`noteRuleWrite`).
   */
  ruleInventory: (oktaOrigin: string | null | undefined): EntityKey => [
    'groupRuleInventory',
    oktaOrigin ?? 'unknown',
  ],
} as const;
