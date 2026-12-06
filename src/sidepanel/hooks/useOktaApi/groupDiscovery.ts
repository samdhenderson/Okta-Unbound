/**
 * @module sidepanel/hooks/useOktaApi/groupDiscovery
 * @description Read-only group discovery and search operations: listing, member counts,
 * org-wide and per-group rules, search, and by-id lookups.
 *
 * @see docs/architecture.md
 */

import type { CoreApi } from './core';
import type { OktaGroup, FormattedRule } from '../../../shared/types';
import { loadOrgRules, resolveRulesOrigin } from '../fetchGroupRulesRequest';
import { fetchAllPages, OKTA_PAGE_SIZE } from '@/shared/utils/oktaPagination';
import { createLogger } from '../../../shared/utils/logger';

const log = createLogger('useOktaApi');

/**
 * Build read-only group discovery/search operations.
 *
 * @param coreApi - Shared transport surface (see {@link CoreApi}).
 * @param oktaOrigin - The connected org's origin, scoping the org-rules read.
 *   Absent, the origin of the tab the requests go through stands in for it.
 * @returns Group listing, member-count, org-wide + per-group rules, search, and
 * by-id lookups.
 */
export function createGroupDiscoveryOperations(coreApi: CoreApi, oktaOrigin?: string | null) {
  /**
   * List every group, following `Link` pagination (200 per page, `expand=stats`).
   *
   * @param onProgress - Called after each page with the running loaded count.
   * @returns All groups across all pages.
   * @remarks Throws on the first failed page.
   */
  const getAllGroups = async (
    onProgress?: (loaded: number, total: number) => void,
  ): Promise<OktaGroup[]> =>
    fetchAllPages<OktaGroup>(
      (url) => coreApi.makeApiRequest(url, { reason: 'List all groups' }),
      `/api/v1/groups?limit=${OKTA_PAGE_SIZE}&expand=stats`,
      {
        errorMessage: 'Failed to fetch groups',
        onPage: (_pageGroups, totalSoFar) => onProgress?.(totalSoFar, totalSoFar),
      },
    );

  /**
   * Approximate a group's member count from the first page of members.
   *
   * @param groupId - Group to size.
   * @returns The first-page member count (max 200), or `0` on failure.
   * @remarks Intentionally does NOT walk pagination. For groups larger than one
   * page this returns the page size (200), i.e. a floor, not the exact total.
   */
  const getGroupMemberCount = async (groupId: string): Promise<number> => {
    try {
      const usersResponse = await coreApi.makeApiRequest(
        `/api/v1/groups/${encodeURIComponent(groupId)}/users?limit=${OKTA_PAGE_SIZE}`,
        { reason: 'Get group member count' },
      );
      if (usersResponse.success && usersResponse.data) {
        return usersResponse.data.length;
      }

      return 0;
    } catch {
      // Throws: the request path through the scheduler; its message can be Okta's errorSummary. Fixed string only.
      log.error(`Failed to get member count for group ${groupId}`);
      return 0;
    }
  };

  /**
   * The org's rules through the panel's one org-rules source
   * ({@link loadOrgRules}): the snapshot when it can answer, otherwise one walk
   * shared by every concurrent caller for this org.
   */
  const loadRules = async () =>
    loadOrgRules(coreApi.makeApiRequest, await resolveRulesOrigin(oktaOrigin, coreApi.targetTabId));

  /**
   * The org's display rules, read through the panel's one org-rules source,
   * throwing when they cannot be read.
   *
   * For a surface that shows the failure: the thrown error carries the failing
   * status (`shared/readFailure`), which {@link ensureGroupRulesLoaded}'s `null`
   * cannot.
   *
   * @returns The org-wide display rules.
   * @throws An `OktaRequestError` (or another typed error) when the read fails.
   */
  const getOrgGroupRules = async (): Promise<FormattedRule[]> => (await loadRules()).rules;

  /**
   * The org's display rules, read through the panel's one org-rules source.
   *
   * Exists for callers that attribute rules across many groups: without it, a
   * cold start leaves every row's `hasRules`/`ruleCount` reading `0`,
   * indistinguishable from "no rule feeds this group".
   *
   * @returns The org-wide display rules, or `null` when they could not be read
   * (logged, never thrown) so callers can carry on without rule attribution
   * rather than failing the whole load. `null` is never `[]`: an org with no
   * rules is a real answer, a failed read is not.
   * @remarks Costs nothing when the snapshot can answer and at most one
   * paginated rules listing for the whole org otherwise, never one request per
   * group.
   */
  const ensureGroupRulesLoaded = async (): Promise<FormattedRule[] | null> => {
    try {
      return await getOrgGroupRules();
    } catch {
      // Throws: loadRules, the org-rules walk; its message can be Okta's errorSummary. Fixed string only.
      log.error('Failed to load the org-wide group rules');
      return null;
    }
  };

  /**
   * Resolve the group rules that assign users to a given group.
   *
   * @param groupId - Group whose inbound assignment rules to find.
   * @returns Matching rules in the {@link FormattedRule} display shape; `[]` when
   * none target the group.
   * @throws When the org's rules cannot be read, with the failing status.
   * @remarks Filters the org-wide payload from {@link loadOrgRules}, so two
   * concurrent lookups (a group open issues two) share one read, and a cold
   * org costs one rules walk between them. The payload is the *formatted* shape:
   * `userAttributes` is synthesised during formatting, and
   * `membershipAnalysis.inferBestMatchRule` degrades to a positional guess
   * without it.
   */
  const getGroupRulesForGroup = async (groupId: string): Promise<FormattedRule[]> => {
    try {
      const { rules } = await loadRules();
      // On the formatted shape the target ids have been lifted out of
      // `actions.assignUserToGroups` onto `groupIds`.
      return rules.filter((rule) => rule.groupIds.includes(groupId));
    } catch (error) {
      // Throws: loadRules, the org-rules walk; its message can be Okta's errorSummary. Fixed string only.
      log.error(`Failed to get rules for group ${groupId}`);
      // Rethrown, never `[]`: a failed read is not "no rule feeds this group"
      // (`docs/claims.md`, absent is not zero). The caller shows the reason.
      throw error;
    }
  };

  /**
   * Search groups by name via Okta's `q` query (capped at 20 results).
   *
   * @param query - Search text; queries shorter than 2 chars short-circuit to `[]`.
   * @returns Lightweight `{ id, name, description, type }` records; `[]` on error.
   */
  const searchGroups = async (
    query: string,
  ): Promise<Array<{ id: string; name: string; description: string; type: string }>> => {
    if (!query || query.length < 2) {
      return [];
    }

    try {
      const response = await coreApi.makeApiRequest(
        `/api/v1/groups?q=${encodeURIComponent(query)}&limit=20`,
        { reason: 'Search groups by name' },
      );

      if (response.success && response.data) {
        return response.data.map((group: OktaGroup) => ({
          id: group.id,
          name: group.profile?.name || group.id,
          description: group.profile?.description || '',
          type: group.type || 'OKTA_GROUP',
        }));
      }
      return [];
    } catch {
      // Throws: the request path through the scheduler; its message can be Okta's errorSummary. Fixed string only.
      log.error('searchGroups error');
      return [];
    }
  };

  /**
   * Fetch one group by id.
   *
   * @param groupId - Group id to look up.
   * @returns A lightweight `{ id, name, description, type }` record, or `null` if
   * not found / on error.
   */
  const getGroupById = async (
    groupId: string,
  ): Promise<{ id: string; name: string; description: string; type: string } | null> => {
    try {
      const response = await coreApi.makeApiRequest(
        `/api/v1/groups/${encodeURIComponent(groupId)}`,
        {
          reason: 'Fetch group by ID',
        },
      );
      if (response.success && response.data) {
        const group = response.data;
        return {
          id: group.id,
          name: group.profile?.name || group.id,
          description: group.profile?.description || '',
          type: group.type || 'OKTA_GROUP',
        };
      }
      return null;
    } catch {
      // Throws: the request path through the scheduler; its message can be Okta's errorSummary. Fixed string only.
      log.error('getGroupById error');
      return null;
    }
  };

  return {
    getAllGroups,
    getGroupMemberCount,
    ensureGroupRulesLoaded,
    getOrgGroupRules,
    getGroupRulesForGroup,
    searchGroups,
    getGroupById,
  };
}
