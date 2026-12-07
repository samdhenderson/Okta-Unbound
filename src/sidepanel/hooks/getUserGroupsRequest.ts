/**
 * @module sidepanel/hooks/getUserGroupsRequest
 * @description Scheduler-routed fetch of a user's group memberships, paginated by `Link` header.
 *
 * @remarks
 * - Every membership is `UNKNOWN`. `/users/{id}/groups` has no `expand=group-rules` analogue,
 *   so this endpoint says nothing about how the user joined, and `useUserMemberships` is
 *   heuristic-only for that reason.
 * - This module is the seam where per-membership attribution would enter if Okta adds it.
 *   `shared/membership/attributionParity.test.ts` pins the current divergence.
 */

import type { OktaGroup } from '../../shared/types';
import type { CoreApi } from './useOktaApi/core';
import { nextPageUrl } from './useOktaApi/utilities';
import { createLogger } from '../../shared/utils/logger';
import { oktaGroupListItemSchema, parseOktaList } from '../../shared/schemas/okta';

const log = createLogger('getUserGroupsRequest');

/** The scheduler-routed request function (`useOktaApi().makeApiRequest`). */
type MakeApiRequest = CoreApi['makeApiRequest'];

/** One membership record. */
export interface UserGroupMembership {
  group: OktaGroup;
  /** Source is unknown from this endpoint; callers re-derive it (see `analyzeMemberships`). */
  membershipType: 'UNKNOWN';
  /** Okta does not expose membership timestamps (OKTA_API_LIMITATIONS.md §1). */
  addedDate: undefined;
}

/** Result of {@link getUserGroupsRequest}. */
export interface GetUserGroupsResult {
  success: boolean;
  data?: UserGroupMembership[];
  count?: number;
  error?: string;
}

/** Options for {@link getUserGroupsRequest}. */
export interface GetUserGroupsOptions {
  /** Attributes every page's request to a declared plan. */
  planId?: string;
  /**
   * Called after each page lands with how many have been fetched and whether
   * Okta says more follow. A plan uses it to refine its walk estimate.
   */
  onPage?: (pagesFetched: number, hasMore: boolean) => void;
}

/**
 * Fetch every group a user belongs to through the scheduler, following `Link`
 * pagination 200 at a time.
 *
 * @returns `{ success: true, data, count }` on success; a failed page's error
 *   response verbatim; a thrown error as `{ success: false, error }`.
 */
export async function getUserGroupsRequest(
  makeApiRequest: MakeApiRequest,
  userId: string,
  options: GetUserGroupsOptions = {},
): Promise<GetUserGroupsResult> {
  log.debug('Fetching user groups', { userId });

  try {
    let allGroups: OktaGroup[] = [];
    let nextUrl: string | null = `/api/v1/users/${encodeURIComponent(userId)}/groups?limit=200`;
    let pagesFetched = 0;

    // Fetch all groups with pagination.
    while (nextUrl) {
      const response = await makeApiRequest(nextUrl, {
        reason: "Load user's groups",
        planId: options.planId,
      });

      if (!response.success) {
        // The failure as Okta gave it, minus the unvalidated error payload.
        return { ...response, data: undefined };
      }

      // The cursor keys off the raw page length, so an all-malformed page still advances.
      const rawPageSize = Array.isArray(response.data) ? response.data.length : 0;
      // Validated rows; `type` is optional on a list row and every reader guards it.
      const page = parseOktaList(
        oktaGroupListItemSchema,
        response.data ?? [],
        'GET /users/{id}/groups',
      ) as OktaGroup[];
      allGroups = allGroups.concat(page);
      nextUrl = nextPageUrl(nextUrl, response.headers?.link, rawPageSize);
      pagesFetched += 1;
      options.onPage?.(pagesFetched, nextUrl !== null);
    }

    // addedDate is unavailable from the Okta API (OKTA_API_LIMITATIONS.md §1).
    const memberships: UserGroupMembership[] = allGroups.map((group) => ({
      group,
      membershipType: 'UNKNOWN',
      addedDate: undefined,
    }));

    return { success: true, data: memberships, count: memberships.length };
  } catch (error) {
    // Throws: the paginated group read; its message can be Okta's errorSummary (the failure result still carries it for the UI). Fixed string only.
    log.error('getUserGroups error');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch user groups',
    };
  }
}
