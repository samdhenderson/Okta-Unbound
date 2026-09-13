/**
 * @module sidepanel/hooks/getUserGroupsRequest
 * @description Scheduler-routed fetch of a user's group memberships, paginated
 * by `Link` header.
 *
 * Every membership is `UNKNOWN`: `/users/{id}/groups` has no `expand=group-rules`
 * analogue, so this endpoint says nothing about how the user joined. That is why
 * `useUserMemberships` is heuristic-only. If Okta ever adds per-membership
 * attribution here, this module is the seam, and
 * `shared/membership/attributionParity.test.ts` pins the current divergence.
 */

import type { OktaGroup } from '../../shared/types';
import type { CoreApi } from './useOktaApi/core';
import { nextPageUrl } from './useOktaApi/utilities';
import { createLogger } from '../../shared/utils/logger';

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
): Promise<GetUserGroupsResult> {
  log.debug('Fetching user groups', { userId });

  try {
    let allGroups: OktaGroup[] = [];
    let nextUrl: string | null = `/api/v1/users/${userId}/groups?limit=200`;

    // Fetch all groups with pagination.
    while (nextUrl) {
      const response = await makeApiRequest(nextUrl, { reason: "Load user's groups" });

      if (!response.success) {
        return response;
      }

      const page: OktaGroup[] = response.data || [];
      allGroups = allGroups.concat(page);
      nextUrl = nextPageUrl(nextUrl, response.headers?.link, page.length);
    }

    // addedDate is unavailable from the Okta API (OKTA_API_LIMITATIONS.md §1).
    const memberships: UserGroupMembership[] = allGroups.map((group) => ({
      group,
      membershipType: 'UNKNOWN',
      addedDate: undefined,
    }));

    return { success: true, data: memberships, count: memberships.length };
  } catch (error) {
    log.error('getUserGroups error', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch user groups',
    };
  }
}
