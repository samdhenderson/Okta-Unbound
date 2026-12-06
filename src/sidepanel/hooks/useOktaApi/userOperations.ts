/**
 * @module sidepanel/hooks/useOktaApi/userOperations
 * @description User management operations: per-user reads (last login, apps, group count, MFA
 * factors, search, by-id), batch detail loading, and the suspend, unsuspend and reset-password
 * lifecycle calls.
 *
 * @see docs/architecture.md
 */

import type { CoreApi } from './core';
import type { OktaFactor, MemberMfaResult, OktaUser } from '../../../shared/types';
import { summarizeFactors } from '../../../shared/utils/mfaUtils';
import { fetchAllPages, OKTA_PAGE_SIZE, PaginatedFetchError } from '@/shared/utils/oktaPagination';
import {
  oktaAppListItemSchema,
  extractAppAssignmentScope,
  extractAppGrantGroupId,
  type OktaAppListItem,
  isProfileSourceApp,
  type AppAssignmentScope,
  oktaFactorSchema,
  oktaUserSchema,
  parseOktaList,
} from '@/shared/schemas/okta';
import { createLogger } from '../../../shared/utils/logger';

const log = createLogger('useOktaApi');

/**
 * The outcome of a user lifecycle call. `error` can be Okta's own text, so no
 * surface renders it; `status` is the evidence a reason code is derived from.
 */
export interface LifecycleResult {
  success: boolean;
  error?: string;
  status?: number;
}

/** One app assignment as {@link createUserOperations.getUserApps} reports it. */
export interface UserAppAssignment {
  /** Okta app id. */
  id: string;
  /** Display label, falling back to the app name and then the id. */
  label: string;
  /**
   * The app's Okta `name`, the app *type* key (`oidc_client`, `salesforce`),
   * not the display label. The Admin Console route is
   * `/admin/app/{name}/instance/{id}`, so without it no "Open in Okta" link can
   * be built; absent when the org reported none, and the link is then withheld.
   */
  name?: string;
  /** How the assignment was granted, when Okta reported it. */
  scope?: AppAssignmentScope;
  /**
   * Id of the group Okta named as the source of this assignment, when it named
   * one (`_embedded.user._links.group.href` on the expanded app row).
   *
   * `undefined` means **Okta named no group here**, not that no group path
   * exists, and never to be rendered as "assigned directly". It is also not the
   * complement of {@link UserAppAssignment.scope}: Okta reports one scope per
   * app-user and prefers `'USER'`, so a row can carry both `scope: 'USER'` and a
   * `grantGroupId`. Costs no extra request: it rides the same
   * `expand=user/{userId}` response the scope is read from; the fallback when it
   * is absent is `appOperations.getAppGroupAssignments`.
   */
  grantGroupId?: string;
  /**
   * Whether Okta reports this app as a **profile source** (`features` contains
   * `PROFILE_MASTERING`). The per-user half of the profile-attribute editability
   * gate; see `sidepanel/components/users/profileEditability`.
   *
   * `false` covers both "listed features, not one of them" and "named no
   * features". The gate never unlocks on this field alone, so the two need not
   * be distinguished. Costs no extra request.
   */
  isProfileSource: boolean;
}

/**
 * The outcome of listing a user's apps: the assignments **and** whether the walk
 * that produced them finished. A part-way failure still leaves real rows in
 * hand, so a bare array would make "Okta returned nothing" and "we never got an
 * answer" the same value.
 */
export interface UserAppsResult {
  /** Every assignment collected: all of them when `complete`, otherwise a prefix. */
  apps: UserAppAssignment[];
  /**
   * `true` when the pagination walk ran to the end. `false` means the list is
   * short by an unknown amount: treat any count, percentage or "missing app"
   * conclusion drawn from it as unavailable, not as zero.
   */
  complete: boolean;
}

/**
 * Build per-user read and lifecycle operations.
 *
 * @param coreApi - Shared transport surface (see {@link CoreApi}).
 * @returns Lookups (last login, app/group counts, apps, MFA, search, by-id) plus
 * lifecycle actions (suspend/unsuspend/reset password).
 */
export function createUserOperations(coreApi: CoreApi) {
  /**
   * Read a user's last-login timestamp.
   *
   * @param userId - User to inspect.
   * @returns The `lastLogin` as a `Date`, or `null` if never logged in / on error.
   */
  const getUserLastLogin = async (userId: string): Promise<Date | null> => {
    try {
      const response = await coreApi.makeApiRequest(`/api/v1/users/${encodeURIComponent(userId)}`, {
        reason: 'Load user last login',
      });
      if (response.success && response.data?.lastLogin) {
        return new Date(response.data.lastLogin);
      }
      return null;
    } catch (error) {
      // Can throw: makeApiRequest rejects (transport/scheduler error); `new Date` never throws. Identifier and message only; never the error object.
      log.error('Failed to get last login', {
        userId,
        message: error instanceof Error ? error.message : 'unknown',
      });
      return null;
    }
  };

  /**
   * List all apps assigned to a user (id + display label + assignment scope).
   *
   * @param userId - User whose apps to list.
   * @returns A {@link UserAppsResult}. A failed or part-way-failed walk resolves
   * with `complete: false` and whatever was collected. It never rejects, and
   * never reports a failure as an empty list. Each entry carries an optional
   * {@link AppAssignmentScope}; Okta reports one scope per app-user and prefers
   * `'USER'` when both paths exist, so `'USER'` must never be rendered as
   * "direct only".
   * @remarks Reflects effective assignments (direct + via group) from the apps
   * filter endpoint, following `Link` pagination (200 per page).
   *
   * `expand=user/{userId}` embeds the app-user object on each row at no extra
   * request (`appLinks` does not support `expand`). A missing or malformed embed
   * leaves `scope` undefined and never drops the app. Pages 2+ are re-issued from
   * Okta's `rel="next"` cursor, which carries the embed only if Okta echoes
   * `expand` back; if it stops, the consequence is `scope: undefined` past page 1
   * and no lost apps, so the cursor URL is not rewritten.
   */
  const getUserApps = async (userId: string): Promise<UserAppsResult> => {
    const apps: UserAppAssignment[] = [];

    try {
      // Accumulate via onPage so a mid-walk failure still returns the pages
      // collected so far (fetchAllPages throws on a failed page).
      await fetchAllPages<OktaAppListItem>(
        (url) => coreApi.makeApiRequest(url, { reason: 'Load user app assignments' }),
        `/api/v1/apps?filter=user.id+eq+"${encodeURIComponent(userId)}"&limit=${OKTA_PAGE_SIZE}&expand=user/${encodeURIComponent(userId)}`,
        {
          // Malformed rows are dropped leniently by parseOktaList, never thrown on.
          schema: oktaAppListItemSchema,
          onPage: (page) => {
            for (const app of page) {
              apps.push({
                id: app.id,
                label: app.label || app.name || app.id,
                name: app.name,
                // Any shape that is not a recognizable app-user yields undefined,
                // so the app is still listed with its scope unknown.
                scope: extractAppAssignmentScope(app._embedded),
                // Validated on read: a segment that is not a well-formed group id
                // yields undefined rather than flowing into a later request path.
                grantGroupId: extractAppGrantGroupId(app._embedded),
                // Off the row, not the embed: `features` belongs to the app
                // instance, not to this user's assignment to it.
                isProfileSource: isProfileSourceApp(app.features),
              });
            }
          },
        },
      );
    } catch (error) {
      // Can throw: PaginatedFetchError (its message is Okta's errorSummary, so only its status is logged) or a makeApiRequest rejection.
      log.error(
        'Failed to list apps',
        error instanceof PaginatedFetchError
          ? { userId, status: error.status }
          : { userId, message: error instanceof Error ? error.message : 'unknown' },
      );
      return { apps, complete: false };
    }

    return { apps, complete: true };
  };

  /**
   * Fetch full details for many users, keyed by id.
   *
   * @param userIds - Users to load.
   * @param onProgress - Called with `(processed, total)` every third settled user
   * and at completion.
   * @returns Map of userId → {@link OktaUser}; ids that fail to load **or fail
   * validation** are omitted, so every value in the map is a parsed user rather
   * than whatever Okta happened to return.
   * @remarks Runs through {@link CoreApi.runOperation} at `low` priority so it
   * never starves interactive work. A cancel returns the partial map; a per-user
   * failure is logged and its id omitted, never thrown.
   *
   * Each response is parsed with `oktaUserSchema`, the same treatment
   * `profileOperations.getUserRaw` gives this endpoint, because a value read
   * here can reach a write (the bulk membership verb preflights through it). A
   * row that fails is dropped and logged by id, issue path and issue code only;
   * the body is never logged.
   */
  const batchGetUserDetails = async (
    userIds: string[],
    onProgress?: (current: number, total: number) => void,
  ): Promise<Map<string, OktaUser>> => {
    const userDetailsMap = new Map<string, OktaUser>();
    const total = userIds.length;
    const reportInterval = 3;
    let processed = 0;

    await coreApi.runOperation(
      'Load user details',
      userIds,
      async (userId, _index, planId) => {
        try {
          const response = await coreApi.makeApiRequest(
            `/api/v1/users/${encodeURIComponent(userId)}`,
            {
              method: 'GET',
              priority: 'low',
              reason: 'Load user details',
              planId,
            },
          );
          if (response.success && response.data) {
            const parsed = oktaUserSchema.safeParse(response.data);
            if (!parsed.success) {
              // Issue paths/codes only: zod's messages echo received values (PII).
              log.error('User response failed validation', {
                userId,
                issues: parsed.error.issues.map((issue) => ({
                  path: issue.path.join('.'),
                  code: issue.code,
                })),
              });
              return;
            }
            userDetailsMap.set(userId, parsed.data);
          }
        } catch (error) {
          // Can throw: makeApiRequest rejects; safeParse does not throw. Identifier and message only; never the error object.
          log.error('Failed to fetch user', {
            userId,
            message: error instanceof Error ? error.message : 'unknown',
          });
        } finally {
          processed += 1;
          if (processed % reportInterval === 0 || processed === total) {
            onProgress?.(processed, total);
          }
        }
      },
      {
        message: (p) => `Loading user details (${p.completed}/${p.total})`,
        // One request per user, exactly — the cost is the list length.
        plan: { endpoint: '/api/v1/users', method: 'GET' },
      },
    );

    return userDetailsMap;
  };

  /**
   * Scan MFA factor enrollment for a list of users.
   *
   * @param userIds - Users to scan.
   * @param _onProgress - Not called.
   * @returns Map of userId → {@link MemberMfaResult} (summarized via {@link summarizeFactors}).
   * @remarks Costs one API call per user (`GET /api/v1/users/{id}/factors`), run
   * through {@link CoreApi.runOperation} at `low` priority. Responses are
   * validated with {@link oktaFactorSchema}: a malformed row is dropped and a
   * non-array response degrades to zero factors, same as a fetch failure.
   */
  const scanGroupMfa = async (
    userIds: string[],
    _onProgress?: (current: number, total: number) => void,
  ): Promise<Map<string, MemberMfaResult>> => {
    const resultMap = new Map<string, MemberMfaResult>();

    await coreApi.runOperation(
      'MFA scan',
      userIds,
      async (userId, _index, planId) => {
        try {
          const response = await coreApi.makeApiRequest(
            `/api/v1/users/${encodeURIComponent(userId)}/factors`,
            {
              method: 'GET',
              priority: 'low',
              reason: 'MFA scan',
              planId,
            },
          );
          const rawFactors = response.success ? response.data : [];
          const validated = parseOktaList(
            oktaFactorSchema,
            rawFactors,
            `GET /api/v1/users/${userId}/factors`,
          );
          // Defaulting an absent sub-field to `''` matches the fallbacks
          // `isActiveMfaFactor`/`factorLabel` apply, so an incomplete row
          // summarizes as an unrecognized factor rather than being dropped.
          const factors: OktaFactor[] = validated.map((f) => ({
            id: f.id ?? '',
            factorType: f.factorType ?? '',
            provider: f.provider ?? '',
            status: f.status ?? '',
          }));
          resultMap.set(userId, summarizeFactors(userId, factors));
        } catch (error) {
          // Can throw: makeApiRequest rejects; parseOktaList/summarizeFactors are non-throwing on bad rows. Identifier and message only; never the error object.
          log.error('Failed to fetch factors', {
            userId,
            message: error instanceof Error ? error.message : 'unknown',
          });
          resultMap.set(userId, summarizeFactors(userId, []));
        }
      },
      {
        message: (p) => `Scanned ${p.completed}/${p.total} members`,
        // One /factors call per member; priced on screen while it is spent.
        plan: { endpoint: '/api/v1/users', method: 'GET' },
      },
    );

    return resultMap;
  };

  /**
   * Count a user's group memberships.
   *
   * @param userId - User to inspect.
   * @returns Exact membership count, read from the `x-total-count` header of a
   * `limit=1` request (avoids paging the full list); `0` on error.
   */
  const getUserGroupMemberships = async (userId: string): Promise<number> => {
    try {
      const response = await coreApi.makeApiRequest(
        `/api/v1/users/${encodeURIComponent(userId)}/groups?limit=1`,
        {
          reason: 'Count user group memberships',
        },
      );
      if (response.success && response.headers?.['x-total-count']) {
        return parseInt(response.headers['x-total-count'], 10);
      }
      return 0;
    } catch (error) {
      // Can throw: makeApiRequest rejects; parseInt does not throw. Identifier and message only; never the error object.
      log.error('Failed to get group memberships', {
        userId,
        message: error instanceof Error ? error.message : 'unknown',
      });
      return 0;
    }
  };

  /**
   * Search users by name, email, or login via Okta's `q` query (capped at 20).
   *
   * @param query - Search text; queries shorter than 2 chars short-circuit to `[]`.
   * @returns Flattened `{ id, email, firstName, lastName, login, status }` records; `[]` on error.
   */
  const searchUsers = async (
    query: string,
  ): Promise<
    Array<{
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      login: string;
      status: string;
    }>
  > => {
    if (!query || query.length < 2) {
      return [];
    }

    try {
      const response = await coreApi.makeApiRequest(
        `/api/v1/users?q=${encodeURIComponent(query)}&limit=20`,
        { reason: 'Search users' },
      );

      if (response.success && response.data) {
        return response.data.map((user: OktaUser) => ({
          id: user.id,
          email: user.profile?.email || '',
          firstName: user.profile?.firstName || '',
          lastName: user.profile?.lastName || '',
          login: user.profile?.login || '',
          status: user.status || 'UNKNOWN',
        }));
      }
      return [];
    } catch (error) {
      // Can throw: makeApiRequest rejects; the row mapping is optional-chained. Identifier and message only; never the error object.
      log.error('searchUsers error', {
        message: error instanceof Error ? error.message : 'unknown',
      });
      return [];
    }
  };

  /**
   * Fetch one user by id.
   *
   * @param userId - User id to look up.
   * @returns A flattened `{ id, email, firstName, lastName, login, status }`
   * record, or `null` if not found / on error.
   */
  const getUserById = async (
    userId: string,
  ): Promise<{
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    login: string;
    status: string;
  } | null> => {
    try {
      const response = await coreApi.makeApiRequest(`/api/v1/users/${encodeURIComponent(userId)}`, {
        reason: 'Load user by id',
      });
      if (response.success && response.data) {
        const user = response.data;
        return {
          id: user.id,
          email: user.profile?.email || '',
          firstName: user.profile?.firstName || '',
          lastName: user.profile?.lastName || '',
          login: user.profile?.login || '',
          status: user.status || 'UNKNOWN',
        };
      }
      return null;
    } catch (error) {
      // Can throw: makeApiRequest rejects; the row mapping is optional-chained. Identifier and message only; never the error object.
      log.error('getUserById error', {
        message: error instanceof Error ? error.message : 'unknown',
      });
      return null;
    }
  };

  /**
   * Suspend an active user, preventing them from signing in.
   *
   * @param userId - User to suspend.
   * @returns `{ success, error?, status? }`; a surface states `status`, never `error`.
   * @remarks Only valid for users in `ACTIVE` status.
   */
  const suspendUser = async (userId: string): Promise<LifecycleResult> => {
    const result = await coreApi.makeApiRequest(
      `/api/v1/users/${encodeURIComponent(userId)}/lifecycle/suspend`,
      {
        method: 'POST',
        reason: 'Suspend user',
      },
    );
    return result.success
      ? { success: true }
      : { success: false, error: result.error, status: result.status };
  };

  /**
   * Unsuspend a suspended user, restoring their ability to sign in.
   *
   * @param userId - User to unsuspend.
   * @returns `{ success, error?, status? }`; a surface states `status`, never `error`.
   * @remarks Only valid for users in `SUSPENDED` status.
   */
  const unsuspendUser = async (userId: string): Promise<LifecycleResult> => {
    const result = await coreApi.makeApiRequest(
      `/api/v1/users/${encodeURIComponent(userId)}/lifecycle/unsuspend`,
      {
        method: 'POST',
        reason: 'Unsuspend user',
      },
    );
    return result.success
      ? { success: true }
      : { success: false, error: result.error, status: result.status };
  };

  /**
   * Trigger a password-reset email for the user.
   *
   * @param userId - User to send the reset link to.
   * @returns `{ success, error?, status? }`; a surface states `status`, never `error`.
   * @remarks Sends an email with a one-time reset link (`sendEmail=true`). Valid
   * for `ACTIVE` and `RECOVERY` status users.
   */
  const resetPassword = async (userId: string): Promise<LifecycleResult> => {
    const result = await coreApi.makeApiRequest(
      `/api/v1/users/${encodeURIComponent(userId)}/lifecycle/reset_password?sendEmail=true`,
      { method: 'POST', reason: 'Reset user password' },
    );
    return result.success
      ? { success: true }
      : { success: false, error: result.error, status: result.status };
  };

  return {
    getUserLastLogin,
    getUserApps,
    batchGetUserDetails,
    scanGroupMfa,
    getUserGroupMemberships,
    searchUsers,
    getUserById,
    suspendUser,
    unsuspendUser,
    resetPassword,
  };
}
