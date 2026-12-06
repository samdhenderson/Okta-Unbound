/**
 * @module sidepanel/hooks/useOktaApi/appDetailOperations
 * @description The reads behind the app detail rung: an app's group assignments with their
 * priorities and app attributes, its signing-key credentials, and the walk that counts the
 * people it is assigned to.
 *
 * @remarks
 * - Read-only. Every read returns `read`, `forbidden` or `failed` rather than rows-or-nothing,
 *   because a refused read and an empty answer are different facts.
 * - No operation here caches. The hooks that call them do, and they never cache a refusal.
 * - The app's System Log activity is read by `activityOperations`.
 * - Logging carries identifiers and outcomes only, never a row, a profile value or a name from
 *   an event.
 *
 * @see docs/claims.md
 */
import type { CoreApi } from './core';
import {
  oktaAppGroupAssignmentSchema,
  oktaAppKeyCredentialSchema,
  oktaAppUserSchema,
  parseOktaList,
  type OktaAppGroupAssignment,
} from '@/shared/schemas/okta';
import { fetchAllPages, OKTA_PAGE_SIZE, PaginatedFetchError } from '@/shared/utils/oktaPagination';
import {
  openingWalkEstimate,
  refinedWalkEstimate,
  walkEstimate,
} from '@/shared/scheduler/planEstimate';
import { createLogger } from '@/shared/utils/logger';

const log = createLogger('useOktaApi');

/** Okta's refusal status: the admin role may not read this. */
const HTTP_FORBIDDEN = 403;

/** The three answers a read can give: the value, a refusal, or nothing known. */
export type AppReadOutcome<T> =
  /** Okta answered, and the value is the whole answer. */
  | { outcome: 'read'; value: T }
  /** HTTP 403: the signed-in admin role may not read this. A standing fact, not an error. */
  | { outcome: 'forbidden' }
  /** Anything else: rate limit, server error, transport failure. Nothing is known. */
  | { outcome: 'failed' };

/** One key credential, reduced to what the certificate fact reads. */
export interface AppSigningKey {
  /** The key id, matched against the app's `credentials.signing.kid`. */
  kid?: string;
  /** When the certificate expires, as Okta reported it (ISO 8601). */
  expiresAt?: string;
}

/** One person an app is assigned to, as the app-user record names them. */
export interface AppAssignee {
  /** The Okta user id. */
  id: string;
  /** The app's username for them, when Okta sent one. */
  userName: string | null;
  /** `USER` for an individual assignment, `GROUP` for one through a group. */
  scope: string | null;
}

/** The counts the *Count people* walk produces. */
export interface AppAssignmentScopes {
  /** Every app-user record the walk read: the distinct people assigned. */
  people: number;
  /**
   * The records whose `scope` is `USER`. Okta reports one scope per app-user and
   * prefers `USER`, so this is "has an individual assignment", which may sit
   * alongside a group path.
   */
  individual: number;
}

/** `forbidden` when a walk failed on a 403, `failed` otherwise. */
function refusalOrFailure(error: unknown): { outcome: 'forbidden' } | { outcome: 'failed' } {
  return error instanceof PaginatedFetchError && error.status === HTTP_FORBIDDEN
    ? { outcome: 'forbidden' }
    : { outcome: 'failed' };
}

/**
 * Build the app detail rung's read operations bound to a {@link CoreApi}.
 *
 * @param coreApi - Shared transport surface.
 * @returns `{ listAppGroupAssignments, getAppSigningKeys, countAppAssignmentScopes,
 * listAppAssignees }`.
 */
export function createAppDetailOperations(coreApi: CoreApi) {
  /**
   * Every group assigned to an app, with its `priority` and the app attributes
   * the assignment sets, a walk of `/api/v1/apps/{id}/groups`, one request per
   * 200 groups.
   *
   * @param appId - The app to read.
   * @returns The validated rows, or why there are none.
   */
  const listAppGroupAssignments = async (
    appId: string,
  ): Promise<AppReadOutcome<OktaAppGroupAssignment[]>> => {
    try {
      const rows = await fetchAllPages(
        (url) =>
          coreApi.makeApiRequest(url, {
            method: 'GET',
            priority: 'normal',
            reason: 'Read app group assignments',
          }),
        `/api/v1/apps/${encodeURIComponent(appId)}/groups?limit=${OKTA_PAGE_SIZE}`,
        { schema: oktaAppGroupAssignmentSchema, context: 'GET /api/v1/apps/{id}/groups' },
      );
      return { outcome: 'read', value: rows };
    } catch (error) {
      const result = refusalOrFailure(error);
      log.error('listAppGroupAssignments failed', { code: result.outcome, appId });
      return result;
    }
  };

  /**
   * The app's key credentials: `GET /api/v1/apps/{id}/credentials/keys`, one
   * request, documented by Okta as an array of `JsonWebKey`.
   *
   * @param appId - The app to read.
   * @returns Each key's `kid` and `expiresAt`; nothing else is kept.
   */
  const getAppSigningKeys = async (appId: string): Promise<AppReadOutcome<AppSigningKey[]>> => {
    try {
      const response = await coreApi.makeApiRequest(
        `/api/v1/apps/${encodeURIComponent(appId)}/credentials/keys`,
        { method: 'GET', priority: 'normal', reason: 'Read app signing certificate' },
      );
      if (!response.success) {
        const outcome = response.status === HTTP_FORBIDDEN ? 'forbidden' : 'failed';
        log.error('getAppSigningKeys failed', { code: outcome, appId, status: response.status });
        return { outcome };
      }
      const keys = parseOktaList(
        oktaAppKeyCredentialSchema,
        response.data,
        'GET /api/v1/apps/{id}/credentials/keys',
      );
      return {
        outcome: 'read',
        value: keys.map((key) => ({ kid: key.kid, expiresAt: key.expiresAt })),
      };
    } catch {
      log.error('getAppSigningKeys failed', { code: 'failed', appId });
      return { outcome: 'failed' };
    }
  };

  /**
   * Walk every app-user record and count them, and the ones assigned
   * individually. One request per 200 people, declared to the plan ledger so
   * the activity bar shows the walk and can cancel it.
   *
   * @param appId - The app to count.
   * @param knownTotal - The assigned-user total, when the caller already holds
   * it; it makes the plan's estimate exact rather than opening.
   * @returns The two counts, or why there are none. A walk that did not finish
   * returns no partial count, because half a walk is not a total.
   */
  const countAppAssignmentScopes = async (
    appId: string,
    knownTotal?: number | null,
  ): Promise<AppReadOutcome<AppAssignmentScopes>> => {
    const endpoint = '/api/v1/apps';
    try {
      const counts = await coreApi.withPlan(
        'Count app assignments',
        [
          {
            endpoint,
            method: 'GET',
            estimate:
              knownTotal === undefined || knownTotal === null
                ? openingWalkEstimate()
                : walkEstimate(knownTotal),
          },
        ],
        async (plan) => {
          let people = 0;
          let individual = 0;
          let pages = 0;
          await fetchAllPages(
            (url) =>
              coreApi.makeApiRequest(url, {
                method: 'GET',
                priority: 'normal',
                reason: 'Count app assignments',
                planId: plan.planId,
              }),
            `/api/v1/apps/${encodeURIComponent(appId)}/users?limit=${OKTA_PAGE_SIZE}`,
            {
              schema: oktaAppUserSchema,
              context: 'GET /api/v1/apps/{id}/users',
              // Counted per page and dropped: the walk keeps no user record.
              accumulate: false,
              onPage: (rows) => {
                people += rows.length;
                individual += rows.filter((row) => row.scope === 'USER').length;
              },
              onCursor: (next) => {
                pages += 1;
                plan.refine(endpoint, refinedWalkEstimate(pages, next !== null));
              },
            },
          );
          return { people, individual };
        },
      );
      return { outcome: 'read', value: counts };
    } catch (error) {
      const result = refusalOrFailure(error);
      log.error('countAppAssignmentScopes failed', { code: result.outcome, appId });
      return result;
    }
  };

  /**
   * Every person an app is assigned to: the same walk as
   * {@link countAppAssignmentScopes}, keeping each one's id, app username and
   * scope. Held by the caller in memory only; never cached, never logged.
   *
   * @param appId - The app to read.
   * @param knownTotal - The assigned-user total, when the caller holds it.
   * @returns Everyone, or why there is no list. A walk that did not finish
   * returns nothing, because half a list would read as "not assigned".
   */
  const listAppAssignees = async (
    appId: string,
    knownTotal?: number | null,
  ): Promise<AppReadOutcome<AppAssignee[]>> => {
    const endpoint = '/api/v1/apps';
    try {
      const people = await coreApi.withPlan(
        'Read who an app is assigned to',
        [
          {
            endpoint,
            method: 'GET',
            estimate:
              knownTotal === undefined || knownTotal === null
                ? openingWalkEstimate()
                : walkEstimate(knownTotal),
          },
        ],
        async (plan) => {
          let pages = 0;
          const rows = await fetchAllPages(
            (url) =>
              coreApi.makeApiRequest(url, {
                method: 'GET',
                priority: 'normal',
                reason: 'Read who an app is assigned to',
                planId: plan.planId,
              }),
            `/api/v1/apps/${encodeURIComponent(appId)}/users?limit=${OKTA_PAGE_SIZE}`,
            {
              schema: oktaAppUserSchema,
              context: 'GET /api/v1/apps/{id}/users',
              onCursor: (next) => {
                pages += 1;
                plan.refine(endpoint, refinedWalkEstimate(pages, next !== null));
              },
            },
          );
          return rows.map((row) => ({
            id: row.id,
            userName: row.credentials?.userName ?? null,
            scope: row.scope ?? null,
          }));
        },
      );
      return { outcome: 'read', value: people };
    } catch (error) {
      const result = refusalOrFailure(error);
      log.error('listAppAssignees failed', { code: result.outcome, appId });
      return result;
    }
  };

  return {
    listAppGroupAssignments,
    getAppSigningKeys,
    countAppAssignmentScopes,
    listAppAssignees,
  };
}
