/**
 * @module sidepanel/hooks/useOktaApi/appOperations
 * @description App-scoped read operations: type-ahead app search, single-app lookup, assignment
 * counts, and the app's assigned-group list (the fallback for naming an app's granting group).
 *
 * @remarks
 * - Read-only: there are no write operations in this module.
 *
 * @see docs/architecture.md
 */

import { z } from 'zod';
import type { CoreApi } from './core';
import type { RequestResult } from '@/shared/scheduler/types';
import { oktaAppListItemSchema, type OktaAppListItem } from '@/shared/schemas/okta';
import {
  oktaAppUserSchema,
  oktaAppGroupSchema,
  oktaAppGroupAssignmentSchema,
} from '@/shared/schemas/okta';
import { parseOkta, parseOktaList } from '@/shared/schemas/okta';
import { fetchAllPages, OKTA_PAGE_SIZE } from '@/shared/utils/oktaPagination';
import { readTotalCount } from '@/shared/snapshot/syncMeta';
import { isSessionExpired, NO_HTTP_STATUS } from '@/shared/scheduler/requestResult';
import { createLogger } from '@/shared/utils/logger';

const log = createLogger('useOktaApi');

/** Okta's answer for "no app with that id in this org". */
const HTTP_NOT_FOUND = 404;

/** Assignment totals for one app, as returned by `getAppAssignmentCounts`. */
export interface AppAssignmentCounts {
  /** Number of directly- and group-assigned users on the app. */
  users: number;
  /** Number of groups assigned to the app. */
  groups: number;
}

/**
 * The outcome of {@link createAppOperations}'s `getAppById`. Four outcomes, not
 * one nullable app: "Okta says there is no such app" and "we could not ask
 * Okta" are different answers with different remedies.
 */
export type AppLookup =
  /** Okta returned the app and it validated. */
  | { kind: 'found'; app: OktaAppListItem }
  /** Okta answered 404: this org has no app with that id. Authoritative. */
  | { kind: 'missing' }
  /** HTTP 401: the admin's Okta session is gone; only re-authenticating fixes it. */
  | { kind: 'session-expired' }
  /**
   * Anything else: rate limited (429), forbidden (403), a server error, an
   * unreadable response, or a transport failure carrying `NO_HTTP_STATUS`.
   * Nothing is known about whether the app exists.
   */
  | { kind: 'failed'; status: number };

/** A lightweight app summary for pickers. */
export interface AppSummary {
  /** Okta app instance id. */
  id: string;
  /** Display label (falls back to the app name/key, then the id). */
  label: string;
  /**
   * The app's Okta `name`, the app *type* key (`oidc_client`, `salesforce`).
   * The Admin Console route is `/admin/app/{name}/instance/{id}`, so a summary
   * without it cannot produce an "Open in Okta" link.
   */
  name?: string;
  /** Lifecycle status (e.g. `ACTIVE`), when present. */
  status?: string;
}

/**
 * Build app-scoped operations bound to a {@link CoreApi} transport.
 *
 * @param coreApi - Shared transport surface.
 * @returns `{ searchApps, getAppById, getAppAssignmentCounts,
 * getAppGroupAssignments }`.
 */
export function createAppOperations(coreApi: CoreApi) {
  /**
   * Type-ahead search over apps by name/label (`q=` prefix match).
   *
   * @param query - The search text; queries shorter than 2 chars return `[]`.
   * @returns Up to 20 matching app summaries; `[]` on error (never throws).
   */
  const searchApps = async (query: string): Promise<AppSummary[]> => {
    if (!query || query.length < 2) return [];
    try {
      const response = await coreApi.makeApiRequest(
        `/api/v1/apps?q=${encodeURIComponent(query)}&limit=20`,
        { reason: 'Search apps by name' },
      );
      if (!response.success) return [];
      const apps = parseOktaList(oktaAppListItemSchema, response.data, 'GET /api/v1/apps?q');
      return apps.map((app) => ({
        id: app.id,
        label: app.label || app.name || app.id,
        name: app.name,
        status: app.status,
      }));
    } catch {
      // Redacted: the query text may carry identifying data — log the outcome only.
      log.error('searchApps failed', { code: 'search_failed' });
      return [];
    }
  };

  /**
   * Fetch one app by id.
   *
   * @param appId - App instance id to look up.
   * @returns An {@link AppLookup} saying which of the four outcomes happened.
   * Never throws.
   * @remarks Strict {@link parseOkta} against the lenient list-item schema,
   * logging the outcome only. A 404 is the only answer that earns `missing`; a
   * 401 is `session-expired` (via {@link isSessionExpired}, so 403 and 429 are
   * not mistaken for it); everything else, validation failure included, is
   * `failed` with the status that caused it.
   */
  const getAppById = async (appId: string): Promise<AppLookup> => {
    let response: RequestResult;
    try {
      response = await coreApi.makeApiRequest(`/api/v1/apps/${encodeURIComponent(appId)}`, {
        reason: 'Load app details',
      });
    } catch {
      // Identifier + outcome only — never the response body.
      log.error('getAppById transport failed', { code: 'get_app_failed', appId });
      return { kind: 'failed', status: NO_HTTP_STATUS };
    }

    if (!response.success) {
      if (response.status === HTTP_NOT_FOUND) return { kind: 'missing' };
      if (isSessionExpired(response)) return { kind: 'session-expired' };
      log.error('getAppById failed', {
        code: 'get_app_failed',
        appId,
        status: response.status,
      });
      return { kind: 'failed', status: response.status };
    }

    // A 2xx with nothing readable in it is not an absence: report the status
    // that carried it rather than inventing a 404 Okta never sent.
    const status = response.status ?? NO_HTTP_STATUS;
    if (!response.data) return { kind: 'failed', status };
    try {
      return {
        kind: 'found',
        app: parseOkta(oktaAppListItemSchema, response.data, 'GET /api/v1/apps/{id}'),
      };
    } catch {
      log.error('getAppById validation failed', { code: 'get_app_invalid', appId });
      return { kind: 'failed', status };
    }
  };

  /**
   * Count one collection under an app by asking Okta for the total instead of
   * walking to it.
   *
   * A `limit=1` request returns one row plus, where Okta supplies it, an exact
   * `x-total-count` header, so a 10,000-user app costs one request instead of
   * fifty.
   *
   * **The header is probed, never assumed**: its availability is not universal
   * across Okta endpoints. An absent or unusable header means *count unknown*,
   * not zero and not failure, and falls back to the full validated walk.
   *
   * @param probeUrl - The `limit=1` probe URL.
   * @param walkUrl - The paginated URL to fall back to.
   * @param schema - Boundary schema for the fallback walk's rows.
   * @param context - The endpoint label used in validation errors.
   * @param planId - The declared plan these requests belong to, if any.
   * @returns The count. Throws only if the fallback walk throws.
   */
  const countAssignments = async <T>(
    probeUrl: string,
    walkUrl: string,
    schema: z.ZodType<T, z.ZodTypeDef, unknown>,
    context: string,
    planId?: string,
  ): Promise<number> => {
    const request = (url: string) =>
      coreApi.makeApiRequest(url, {
        method: 'GET',
        priority: 'low',
        reason: 'Count app assignments',
        planId,
      });

    const probe = await request(probeUrl);
    if (probe.success) {
      // `readTotalCount` reads case-insensitively (casing is not guaranteed
      // across the messaging hops) and returns `null`, not `0`, for an absent
      // header — "Okta said nothing" and "Okta said none" differ.
      const total = readTotalCount(probe.headers);
      if (total !== null) return total;
    }

    const rows = await fetchAllPages(request, walkUrl, { schema, context });
    return rows.length;
  };

  /**
   * Count the users and groups assigned to an app.
   *
   * @param appId - App to size.
   * @returns `{ users, groups }`, or `null` if either count could not be
   * obtained. Never throws.
   * @remarks Each collection is counted independently by
   * {@link countAssignments}, so one may probe while the other falls back.
   * Issued at `low` priority so this bulk read yields to interactive work.
   *
   * A walked count reflects *validated* rows; a probed count is Okta's own total
   * and is not filtered that way, so the two paths can disagree by however many
   * rows an org sends that fail validation.
   */
  const getAppAssignmentCounts = async (appId: string): Promise<AppAssignmentCounts | null> => {
    const encodedId = encodeURIComponent(appId);
    try {
      // Two probes is the floor and the common case, hence `atLeast 2`; a
      // fallback walk's extra pages land on the plan as spend if they happen.
      const { users, groups } = await coreApi.withPlan(
        'Count app assignments',
        [{ endpoint: `/api/v1/apps`, method: 'GET', estimate: { kind: 'atLeast', requests: 2 } }],
        async (plan) => {
          const [users, groups] = await Promise.all([
            countAssignments(
              `/api/v1/apps/${encodedId}/users?limit=1`,
              `/api/v1/apps/${encodedId}/users?limit=${OKTA_PAGE_SIZE}`,
              oktaAppUserSchema,
              'GET /api/v1/apps/{id}/users',
              plan.planId,
            ),
            countAssignments(
              `/api/v1/apps/${encodedId}/groups?limit=1`,
              `/api/v1/apps/${encodedId}/groups?limit=${OKTA_PAGE_SIZE}`,
              oktaAppGroupSchema,
              'GET /api/v1/apps/{id}/groups',
              plan.planId,
            ),
          ]);
          return { users, groups };
        },
      );
      return { users, groups };
    } catch {
      // Identifier + outcome only.
      log.error('getAppAssignmentCounts failed', { code: 'app_assignment_counts_failed', appId });
      return null;
    }
  };

  /**
   * List the ids of every group assigned to an app.
   *
   * **Fallback only.** The primary answer to "which group grants this app?" is
   * `grantGroupId` off `userOperations.getUserApps`, for zero extra requests.
   * This answers a strictly weaker question: the groups assigned to the app,
   * not the group that granted it to a particular user. Intersecting it with
   * a user's memberships narrows candidates without naming the grantor.
   *
   * **Gate it behind an explicit, per-row action.** It costs at least one
   * request per app (more past 200 assigned groups), so firing it across a
   * user's app list is linear in app count.
   *
   * @param appId - App whose group assignments to list.
   * @param planId - The declared plan this walk belongs to, if any.
   * @returns Every assigned group id across all pages, or `null` when the walk
   * failed. Never throws.
   * @remarks `null` and `[]` are different answers: `[]` is Okta reporting **no
   * groups assigned**, `null` is **no answer**. Rows are validated with
   * {@link oktaAppGroupAssignmentSchema}, so a malformed row is dropped rather
   * than failing the walk. Issued at `low` priority. Cache under
   * `cacheKeys.appGroups(appId)`.
   */
  const getAppGroupAssignments = async (
    appId: string,
    planId?: string,
  ): Promise<string[] | null> => {
    try {
      const groups = await fetchAllPages(
        (url) =>
          coreApi.makeApiRequest(url, {
            method: 'GET',
            priority: 'low',
            reason: 'Load app group assignments',
            planId,
          }),
        `/api/v1/apps/${encodeURIComponent(appId)}/groups?limit=${OKTA_PAGE_SIZE}`,
        {
          schema: oktaAppGroupAssignmentSchema,
          context: 'GET /api/v1/apps/{id}/groups',
        },
      );
      return groups.map((group) => group.id);
    } catch {
      // Identifier + outcome only — never the response body or a group name.
      log.error('getAppGroupAssignments failed', { code: 'app_group_assignments_failed', appId });
      return null;
    }
  };

  return {
    searchApps,
    getAppById,
    getAppAssignmentCounts,
    getAppGroupAssignments,
  };
}
