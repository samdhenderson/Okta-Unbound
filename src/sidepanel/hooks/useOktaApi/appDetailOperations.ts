/**
 * @module hooks/useOktaApi/appDetailOperations
 * @description The reads behind the app detail rung: an app's group assignments
 * with their priorities and app attributes, its signing-key credentials, the
 * walk that counts the people it is assigned to, and one page of its System Log
 * activity.
 *
 * Read-only. Every read returns a three-valued outcome — `read`, `forbidden`,
 * `failed` — rather than rows-or-nothing, because a refused read and an empty
 * answer are different facts (`docs/claims.md`, the `listPolicies` shape). No
 * operation here caches; the hooks that call them do, and never cache a refusal.
 *
 * Logging carries identifiers and outcomes only — never a row, a profile value
 * or a name from an event.
 */
import type { CoreApi } from './core';
import {
  oktaAppGroupAssignmentSchema,
  oktaAppKeyCredentialSchema,
  oktaAppUserSchema,
  parseOktaList,
  systemLogEventSchema,
  type OktaAppGroupAssignment,
  type SystemLogEvent,
} from '@/shared/schemas/okta';
import {
  fetchAllPages,
  nextPageUrl,
  OKTA_PAGE_SIZE,
  PaginatedFetchError,
} from '@/shared/utils/oktaPagination';
import {
  openingWalkEstimate,
  refinedWalkEstimate,
  walkEstimate,
} from '@/shared/scheduler/planEstimate';
import { createLogger } from '@/shared/utils/logger';
import { SYSTEM_LOG_RETENTION_DAYS } from '../../../shared/utils/systemLog';

const log = createLogger('useOktaApi');

/** Okta's refusal status — the admin role may not read this. */
const HTTP_FORBIDDEN = 403;

/** The System Log's retention window, re-exported where the activity query is built. */
export { SYSTEM_LOG_RETENTION_DAYS };

/** Page size for the activity read: the System Log's own maximum. */
export const SYSTEM_LOG_PAGE_SIZE = 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * An Okta app id, checked before it is interpolated into a System Log filter.
 * The id arrives from an Okta response, so it is untrusted text, and a quote in
 * it would end the filter's string literal.
 */
const APP_ID_PATTERN = /^[A-Za-z0-9]+$/;

/** The three answers a read can give. */
export type AppReadOutcome<T> =
  /** Okta answered, and the value is the whole answer. */
  | { outcome: 'read'; value: T }
  /** HTTP 403: the signed-in admin role may not read this. A standing fact, not an error. */
  | { outcome: 'forbidden' }
  /** Anything else — rate limit, server error, transport failure. Nothing is known. */
  | { outcome: 'failed' };

/** One key credential, reduced to what the certificate fact reads. */
export interface AppSigningKey {
  /** The key id, matched against the app's `credentials.signing.kid`. */
  kid?: string;
  /** When the certificate expires, as Okta reported it (ISO 8601). */
  expiresAt?: string;
}

/** The counts the *Count people* walk produces. */
export interface AppAssignmentScopes {
  /** Every app-user record the walk read — the distinct people assigned. */
  people: number;
  /**
   * The records whose `scope` is `USER`. Okta reports one scope per app-user and
   * prefers `USER`, so this is "has an individual assignment", which may sit
   * alongside a group path.
   */
  individual: number;
}

/** One page of an app's System Log activity. */
export interface AppActivityPage {
  /** The validated events on this page, newest first. */
  events: SystemLogEvent[];
  /** The next page's origin-relative URL, or `null` when the window is exhausted. */
  next: string | null;
  /** The window's lower bound (ISO 8601), so copy can say "since …". */
  since: string;
}

/** `forbidden` when a walk failed on a 403, `failed` otherwise. */
function refusalOrFailure(error: unknown): { outcome: 'forbidden' } | { outcome: 'failed' } {
  return error instanceof PaginatedFetchError && error.status === HTTP_FORBIDDEN
    ? { outcome: 'forbidden' }
    : { outcome: 'failed' };
}

/**
 * The System Log query for one app's changes: events that name the app as a
 * target, limited to the two event families that change who has it or how it
 * is set up. Sign-ins (`user.authentication.sso`) also target the app and would
 * bury every change on a busy app, so they are filtered out at the source.
 */
export function appActivityFilter(appId: string): string {
  return (
    `target.id eq "${appId}" and ` +
    `(eventType sw "application." or eventType sw "group.application_assignment.")`
  );
}

/**
 * Build the app detail rung's read operations bound to a {@link CoreApi}.
 *
 * @param coreApi - Shared transport surface.
 * @returns `{ listAppGroupAssignments, getAppSigningKeys,
 * countAppAssignmentScopes, getAppActivityPage }`.
 */
export function createAppDetailOperations(coreApi: CoreApi) {
  /**
   * Every group assigned to an app, with its `priority` and the app attributes
   * the assignment sets — a walk of `/api/v1/apps/{id}/groups`, one request per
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
   * The app's key credentials — `GET /api/v1/apps/{id}/credentials/keys`, one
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
   * returns no partial count — half a walk is not a total.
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
   * One page of the System Log events that changed an app, newest first, inside
   * the 90-day retention window. `limit=1000`, the log's maximum, so most apps
   * answer in one request.
   *
   * @param appId - The app whose events to read.
   * @param cursor - The previous page's `next`; omitted for the first page.
   * @param now - The window's upper bound, in epoch millis. Injected so a
   * caller's "since" copy and the query agree on one instant.
   * @returns The page, or why there is none.
   */
  const getAppActivityPage = async (
    appId: string,
    cursor: string | null = null,
    now: number = Date.now(),
  ): Promise<AppReadOutcome<AppActivityPage>> => {
    const since = new Date(now - SYSTEM_LOG_RETENTION_DAYS * DAY_MS).toISOString();
    if (!APP_ID_PATTERN.test(appId)) {
      log.error('getAppActivityPage refused an unsafe app id', { code: 'bad_app_id' });
      return { outcome: 'failed' };
    }
    const url =
      cursor ??
      `/api/v1/logs?since=${encodeURIComponent(since)}` +
        `&until=${encodeURIComponent(new Date(now).toISOString())}` +
        `&filter=${encodeURIComponent(appActivityFilter(appId))}` +
        `&sortOrder=DESCENDING&limit=${SYSTEM_LOG_PAGE_SIZE}`;
    try {
      const response = await coreApi.makeApiRequest(url, {
        method: 'GET',
        priority: 'normal',
        reason: 'Read app activity',
      });
      if (!response.success) {
        const outcome = response.status === HTTP_FORBIDDEN ? 'forbidden' : 'failed';
        log.error('getAppActivityPage failed', { code: outcome, appId, status: response.status });
        return { outcome };
      }
      const rawSize = Array.isArray(response.data) ? response.data.length : 0;
      const events = parseOktaList(systemLogEventSchema, response.data, 'GET /api/v1/logs');
      return {
        outcome: 'read',
        value: { events, next: nextPageUrl(url, response.headers?.link, rawSize), since },
      };
    } catch {
      log.error('getAppActivityPage failed', { code: 'failed', appId });
      return { outcome: 'failed' };
    }
  };

  return {
    listAppGroupAssignments,
    getAppSigningKeys,
    countAppAssignmentScopes,
    getAppActivityPage,
  };
}
