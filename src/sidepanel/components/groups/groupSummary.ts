/**
 * @module sidepanel/components/groups/groupSummary
 * @description Pure mappers from raw Okta group responses to the app's `GroupSummary`.
 *
 * @remarks
 * - {@link toGroupSummary} handles full `/api/v1/groups` payloads, including the source of an
 *   app group.
 * - {@link liveSearchToGroupSummary} is a narrower variant for live-search hits.
 * - Neither attributes group rules. The loader applies that separately.
 */
import type { GroupSummary, GroupType } from '../../../shared/types';

/**
 * Raw Okta group as returned by the API: a superset of the typed `OktaGroup`
 * (which models only id/type/profile). The extra fields (`_embedded` stats, the
 * `_links.apps` href, `source`, and the ISO date strings) are present at runtime on
 * `/api/v1/groups` responses but absent from the narrow shared type.
 */
export interface RawOktaGroup {
  id: string;
  type: GroupType;
  profile?: { name?: string; description?: string };
  _embedded?: { stats?: { usersCount?: number } };
  _links?: { apps?: { href?: string } };
  source?: { id: string; name?: string };
  lastUpdated?: string;
  /**
   * When the roster last changed, as opposed to `lastUpdated`, which moves on
   * profile edits. Present on the `/api/v1/groups` LIST response, so it rides the
   * walks this app already makes. See {@link GroupSummary.lastMembershipUpdated}.
   */
  lastMembershipUpdated?: string;
  created?: string;
}

/**
 * The group's member count off `_embedded.stats`, or `null` when Okta sent no
 * stats. An absent count is not an empty group (`docs/claims.md`, absent is not zero).
 */
function readMemberCount(group: RawOktaGroup): number | null {
  const count = group._embedded?.stats?.usersCount;
  return typeof count === 'number' ? count : null;
}

/**
 * Map a raw Okta group (from `getAllGroups`) to a {@link GroupSummary}.
 *
 * Does NOT attribute group rules: `hasRules`/`ruleCount`/`usedInRuleCount` are
 * left at their defaults and the loader applies `annotateGroupsWithRuleCounts` in
 * a separate pass so the mapper stays pure. For `APP_GROUP`s, `source.id` takes
 * precedence over the id parsed out of the `_links.apps` href, and a `source.name`
 * is only surfaced when it differs from the id.
 */
export function toGroupSummary(group: RawOktaGroup): GroupSummary {
  const memberCount = readMemberCount(group);

  let sourceAppId: string | undefined;
  let sourceAppName: string | undefined;

  if (group.type === 'APP_GROUP') {
    if (group._links?.apps?.href) {
      const appIdMatch = group._links.apps.href.match(/\/apps\/([^/]+)/);
      if (appIdMatch) sourceAppId = appIdMatch[1];
    }
    if (group.source) {
      sourceAppId = group.source.id;
      if (group.source.name && group.source.name !== group.source.id) {
        sourceAppName = group.source.name;
      }
    }
  }

  return {
    id: group.id,
    name: group.profile?.name || group.id,
    description: group.profile?.description,
    type: group.type,
    memberCount,
    lastUpdated: group.lastUpdated ? new Date(group.lastUpdated) : undefined,
    lastMembershipUpdated: group.lastMembershipUpdated
      ? new Date(group.lastMembershipUpdated)
      : undefined,
    created: group.created ? new Date(group.created) : undefined,
    hasRules: false,
    ruleCount: 0,
    usedInRuleCount: 0,
    selected: false,
    sourceAppId,
    sourceAppName,
  };
}

/**
 * Map a raw Okta group from the live-search content-script response.
 *
 * NARROWER than {@link toGroupSummary}: it omits `sourceAppId`/`sourceAppName`,
 * and rule attribution is never applied to live results. Not interchangeable.
 */
export function liveSearchToGroupSummary(group: RawOktaGroup): GroupSummary {
  return {
    id: group.id,
    name: group.profile?.name || group.id,
    description: group.profile?.description,
    type: group.type,
    memberCount: readMemberCount(group),
    lastUpdated: group.lastUpdated ? new Date(group.lastUpdated) : undefined,
    lastMembershipUpdated: group.lastMembershipUpdated
      ? new Date(group.lastMembershipUpdated)
      : undefined,
    created: group.created ? new Date(group.created) : undefined,
    hasRules: false,
    ruleCount: 0,
    usedInRuleCount: 0,
    selected: false,
  };
}
