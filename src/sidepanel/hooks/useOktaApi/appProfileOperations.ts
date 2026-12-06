/**
 * @module sidepanel/hooks/useOktaApi/appProfileOperations
 * @description Reads behind the assignment-profile scan: an app's user schema, its Okta to App
 * profile mappings, and the paced walk of its assignments. The schema and mapping readers are
 * general, not specific to the scan.
 *
 * @remarks
 * - Read-only. Every request goes through the scheduler.
 * - The preflight reads the schema (`/meta`) and the mappings (`/mappings`), spending zero
 *   `/api/v1/apps` requests, and stops there when no attribute is comparable.
 * - Otherwise the scan runs under one plan whose apps leg is held to
 *   {@link ASSIGNMENT_SCAN_PACE_PER_MINUTE} requests a minute at `low` priority. It walks
 *   `/apps/{id}/users?expand=user` and `/apps/{id}/groups` (`ceil(n/200)` pages each), then the
 *   members of every assigned group (`/api/v1/groups`, unpaced).
 * - Each page is reduced as it lands: user id, scope, the comparable values and each mapped
 *   value's check. The embedded Okta user is dropped once its mapping checks are made.
 * - Results are cached in the in-memory entity cache at `TTL_SHORT` and never persisted.
 * - Logs identifiers, steps and statuses only, never a profile value, an expression, or a
 *   response body.
 */

import type { CoreApi } from './core';
import type { GroupType } from '@/shared/types';
import type { AppAssignmentCounts } from './appOperations';
import type { OktaUser } from './types';
import {
  oktaAppGroupSchema,
  oktaAppListItemSchema,
  oktaGroupSchema,
  oktaAppUserProfileSchema,
  oktaAppUserSchemaSchema,
  oktaProfileMappingListItemSchema,
  oktaProfileMappingSchema,
  oktaUserSchema,
  type OktaProfileMapping,
  type OktaProfileMappingListItem,
} from '@/shared/schemas/okta';
import { fetchAllPages, OKTA_PAGE_SIZE, PaginatedFetchError } from '@/shared/utils/oktaPagination';
import { NO_HTTP_STATUS } from '@/shared/scheduler/requestResult';
import { OperationCancelledError } from '@/shared/scheduler/cancellation';
import type { PlanLegInput } from '@/shared/scheduler/plan';
import { createLogger } from '@/shared/utils/logger';
import { getOrFetch } from '../../cache/entityCache';
import { cacheKeys, TTL_SHORT } from '../../cache/keys';
import {
  comparableAttributes,
  normalizeAppUserSchema,
  normalizeOktaToAppMapping,
  type AppProfileMappings,
  type AppUserSchema,
  type ComparableAttributeSet,
} from '@/shared/appProfiles/appUserSchema';
import {
  ASSIGNMENT_SCAN_PACE_PER_MINUTE,
  assignmentScanCost,
  reduceAppGroup,
  reduceAppUser,
  type AssignmentScanCost,
  type AssignmentScanData,
  type AssignmentScanProgress,
  type AssignmentScanStep,
  type ScannedAppGroup,
  type ScannedAssignment,
} from '@/shared/appProfiles/assignmentScan';

const log = createLogger('appProfileOperations');

/** The plan's name: one row in the activity bar for the whole scan. */
export const ASSIGNMENT_SCAN_OPERATION = 'Scan assignment profiles';

/** A read that did not answer, with the status that says why. */
export interface ReadFailure {
  readonly kind: 'failed';
  /** HTTP status, or `NO_HTTP_STATUS` when there was no response. */
  readonly status: number;
}

/** Thrown inside a cached fetcher so a failure is never cached; carries the status. */
class ReadFailedError extends Error {
  constructor(readonly status: number) {
    super('read failed');
    this.name = 'ReadFailedError';
  }
}

function statusOf(error: unknown): number {
  if (error instanceof ReadFailedError) return error.status;
  if (error instanceof PaginatedFetchError) return error.status ?? NO_HTTP_STATUS;
  return NO_HTTP_STATUS;
}

/**
 * One group as the *Add N users* preflight reads it. `type` is `null` when
 * Okta sent none. It is never defaulted to `OKTA_GROUP`, because the type is what
 * decides whether people may be added at all.
 */
export interface GroupForAdd {
  readonly id: string;
  readonly name: string;
  readonly type: GroupType | null;
}

/** An app a group assigns, named as Okta labels it. */
export interface GroupAssignedApp {
  readonly id: string;
  /** The app's label; `null` when Okta sent none. */
  readonly label: string | null;
}

/** Which preflight read failed. */
export type AssignmentScanPreflightRead = 'app-user-schema' | 'profile-mappings';

/**
 * The preflight's answer: what gets compared, and what the scan would cost.
 *
 * `nothing-comparable` is the short-circuit: no attribute a group could hold,
 * so nothing is scanned and no `/api/v1/apps` request is spent. `counts` and
 * `cost` are `null` when the assignment counts could not be read: the scan can
 * still run, but its cost is not stated.
 */
export type AssignmentScanPreflight =
  | { readonly kind: 'nothing-comparable'; readonly attributes: ComparableAttributeSet }
  | {
      readonly kind: 'ready';
      readonly attributes: ComparableAttributeSet;
      readonly counts: AppAssignmentCounts | null;
      readonly cost: AssignmentScanCost | null;
    }
  | {
      readonly kind: 'failed';
      readonly read: AssignmentScanPreflightRead;
      readonly status: number;
    }
  /** Stopped from the activity bar while the mappings were read. */
  | { readonly kind: 'cancelled' };

/**
 * A scan's answer. A stopped or failed scan carries **no** data: a partial
 * read cannot support a fit claim.
 */
export type AssignmentScanOutcome =
  | { readonly kind: 'complete'; readonly data: AssignmentScanData }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'failed'; readonly step: AssignmentScanStep; readonly status: number };

/** Options for {@link createAppProfileOperations}'s `scanAssignmentProfiles`. */
export interface ScanAssignmentProfilesOptions {
  /** The preflight's counts; they price the apps leg `exact`. */
  readonly counts?: AppAssignmentCounts | null;
  /** Called as each page or group lands; feeds `RunSteps`. */
  readonly onProgress?: (progress: AssignmentScanProgress) => void;
  /** Bypass a cached scan (Rescan). */
  readonly force?: boolean;
}

/** The operations this module builds on, injected so it never reaches into another module. */
export interface AppProfileOperationDeps {
  /** `groupMembers.getAllGroupMembers`. */
  readonly getAllGroupMembers: (
    groupId: string,
    options?: { planId?: string },
  ) => Promise<OktaUser[]>;
  /** `appOperations.getAppAssignmentCounts`. */
  readonly getAppAssignmentCounts: (appId: string) => Promise<AppAssignmentCounts | null>;
}

/** Tag a failure with the step it happened in, so the scan can report it. */
class StepFailedError extends Error {
  constructor(
    readonly step: AssignmentScanStep,
    readonly status: number,
  ) {
    super('scan step failed');
    this.name = 'StepFailedError';
  }
}

/**
 * Build the app-profile reads bound to a {@link CoreApi} transport.
 *
 * @param coreApi - Shared transport surface.
 * @param deps - See {@link AppProfileOperationDeps}.
 */
export function createAppProfileOperations(coreApi: CoreApi, deps: AppProfileOperationDeps) {
  /**
   * Read an app's user schema (`GET /api/v1/meta/schemas/apps/{appId}/default`).
   *
   * @returns The normalised {@link AppUserSchema}, or the failure. Never throws.
   * Cached by app id at `TTL_SHORT`.
   */
  const getAppUserSchema = async (
    appId: string,
  ): Promise<{ readonly kind: 'ok'; readonly schema: AppUserSchema } | ReadFailure> => {
    try {
      const schema = await getOrFetch(
        cacheKeys.appUserSchema(appId),
        async () => {
          const response = await coreApi.makeApiRequest(
            `/api/v1/meta/schemas/apps/${encodeURIComponent(appId)}/default`,
            { reason: 'Read app user schema' },
          );
          if (!response.success) throw new ReadFailedError(response.status);
          const parsed = oktaAppUserSchemaSchema.safeParse(response.data);
          if (!parsed.success) {
            throw new ReadFailedError(response.status ?? NO_HTTP_STATUS);
          }
          return normalizeAppUserSchema(parsed.data);
        },
        { ttl: TTL_SHORT },
      );
      return { kind: 'ok', schema };
    } catch (error) {
      const status = statusOf(error);
      log.warn('App user schema unavailable', { appId, status });
      return { kind: 'failed', status };
    }
  };

  /**
   * List profile mappings (`GET /api/v1/mappings`) by source and/or target,
   * returning `id`, `source` and `target` only. Okta documents that a `targetId` returns
   * only mappings with that `target.id`; the rows are checked anyway.
   *
   * @throws {@link PaginatedFetchError} when a page fails.
   */
  const listProfileMappings = async (query: {
    readonly sourceId?: string;
    readonly targetId?: string;
  }): Promise<OktaProfileMappingListItem[]> => {
    const params = new URLSearchParams();
    if (query.sourceId) params.set('sourceId', query.sourceId);
    if (query.targetId) params.set('targetId', query.targetId);
    params.set('limit', String(OKTA_PAGE_SIZE));
    const rows = await fetchAllPages(
      (url) => coreApi.makeApiRequest(url, { reason: 'List profile mappings' }),
      `/api/v1/mappings?${params.toString()}`,
      { schema: oktaProfileMappingListItemSchema, context: 'GET /api/v1/mappings' },
    );
    return rows.filter(
      (row) =>
        (!query.sourceId || row.source.id === query.sourceId) &&
        (!query.targetId || row.target.id === query.targetId),
    );
  };

  /**
   * Read one profile mapping with its property expressions
   * (`GET /api/v1/mappings/{id}`).
   *
   * @throws {@link ReadFailedError} when the request fails or does not validate.
   */
  const getProfileMapping = async (
    mappingId: string,
    planId?: string,
  ): Promise<OktaProfileMapping> => {
    const response = await coreApi.makeApiRequest(
      `/api/v1/mappings/${encodeURIComponent(mappingId)}`,
      { reason: 'Read profile mappings', planId },
    );
    if (!response.success) throw new ReadFailedError(response.status);
    const parsed = oktaProfileMappingSchema.safeParse(response.data);
    if (!parsed.success) throw new ReadFailedError(response.status ?? NO_HTTP_STATUS);
    return parsed.data;
  };

  /**
   * Read every Okta→App mapping targeting one app: the list by `targetId`, then
   * each mapping whose source is a user type, through one tracked operation.
   *
   * @returns The normalised mappings (`[]` when none), or the failure. Never
   * throws. Cached by app id at `TTL_SHORT`.
   */
  const getOktaToAppMappings = async (
    appId: string,
  ): Promise<
    | { readonly kind: 'ok'; readonly mappings: AppProfileMappings }
    | ReadFailure
    | { readonly kind: 'cancelled' }
  > => {
    try {
      const mappings = await getOrFetch(
        cacheKeys.appProfileMappings(appId),
        async () => {
          const rows = await listProfileMappings({ targetId: appId });
          const ids = rows.filter((row) => row.source.type === 'user').map((row) => row.id);
          const outcome = await coreApi.runOperation(
            'Read profile mappings',
            ids,
            (id, _index, planId) => getProfileMapping(id, planId),
            { plan: { endpoint: '/api/v1/mappings' } },
          );
          if (outcome.cancelled) throw new OperationCancelledError();
          const read: OktaProfileMapping[] = [];
          for (const result of outcome.results) {
            if (result.status !== 'fulfilled' || !result.value) {
              throw new ReadFailedError(statusOf(result.error));
            }
            read.push(result.value);
          }
          return read
            .map(normalizeOktaToAppMapping)
            .filter((mapping): mapping is NonNullable<typeof mapping> => mapping !== null);
        },
        { ttl: TTL_SHORT },
      );
      return { kind: 'ok', mappings };
    } catch (error) {
      if (error instanceof OperationCancelledError) return { kind: 'cancelled' };
      const status = statusOf(error);
      log.warn('Profile mappings unavailable', { appId, status });
      return { kind: 'failed', status };
    }
  };

  /**
   * Everything the before-scan offer needs: what gets compared and what the
   * scan costs. Reads the schema and mappings first and stops, spending no
   * `/api/v1/apps` request, when nothing is comparable; only then the
   * assignment counts, cached under `cacheKeys.appAssignmentCounts`.
   *
   * @param appId - The app to prepare the scan for.
   * @returns An {@link AssignmentScanPreflight}. Never throws.
   */
  const prepareAssignmentScan = async (appId: string): Promise<AssignmentScanPreflight> => {
    const schema = await getAppUserSchema(appId);
    if (schema.kind === 'failed') {
      return { kind: 'failed', read: 'app-user-schema', status: schema.status };
    }
    const mappings = await getOktaToAppMappings(appId);
    if (mappings.kind === 'cancelled') return { kind: 'cancelled' };
    if (mappings.kind === 'failed') {
      return { kind: 'failed', read: 'profile-mappings', status: mappings.status };
    }
    const attributes = comparableAttributes(schema.schema, mappings.mappings);
    if (attributes.included.length === 0) return { kind: 'nothing-comparable', attributes };

    let counts: AppAssignmentCounts | null = null;
    try {
      counts = await getOrFetch(cacheKeys.appAssignmentCounts(appId), () =>
        deps.getAppAssignmentCounts(appId),
      );
    } catch {
      // `getAppAssignmentCounts` never throws; a rejection here is the cache's.
      log.warn('Assignment counts unavailable', { appId });
    }
    return {
      kind: 'ready',
      attributes,
      counts,
      cost: counts ? assignmentScanCost(counts) : null,
    };
  };

  /** One paced `/api/v1/apps` page request, attributed to the scan's plan. */
  const appsPage = (planId: string, reason: string) => (url: string) =>
    coreApi.makeApiRequest(url, { priority: 'low', reason, planId });

  /** The walk itself, under one plan. Throws {@link StepFailedError} or cancellation. */
  const walk = async (
    appId: string,
    attributes: ComparableAttributeSet,
    options: ScanAssignmentProfilesOptions,
  ): Promise<AssignmentScanData> => {
    const encoded = encodeURIComponent(appId);
    const report = options.onProgress ?? (() => {});
    const cost = options.counts ? assignmentScanCost(options.counts) : null;
    const legs: PlanLegInput[] = [
      {
        endpoint: '/api/v1/apps',
        method: 'GET',
        estimate: cost
          ? { kind: 'exact', requests: cost.appsRequests }
          : { kind: 'atLeast', requests: 2 },
        maxPerMinute: ASSIGNMENT_SCAN_PACE_PER_MINUTE,
      },
      { endpoint: '/api/v1/groups', method: 'GET', estimate: { kind: 'unknown' } },
    ];

    return coreApi.withPlan(ASSIGNMENT_SCAN_OPERATION, legs, async (plan) => {
      const included = attributes.included;
      let appsRequests = 0;

      // Assignments, reduced page by page: the embedded Okta user is read for
      // the mapping checks and dropped with the page.
      const assignments: ScannedAssignment[] = [];
      let unscopedCount = 0;
      let userPages = 0;
      report({ step: 'user-assignments', done: 0, total: cost?.userPages ?? null });
      try {
        await fetchAllPages(
          appsPage(plan.planId, ASSIGNMENT_SCAN_OPERATION),
          `/api/v1/apps/${encoded}/users?limit=${OKTA_PAGE_SIZE}&expand=user`,
          {
            schema: oktaAppUserProfileSchema,
            context: 'GET /api/v1/apps/{id}/users',
            // Okta is not documented to echo `expand` into its next link.
            preserveParams: ['expand'],
            accumulate: false,
            onBeforePage: () => coreApi.checkCancelled(),
            onPage: (rows) => {
              userPages += 1;
              appsRequests += 1;
              for (const row of rows) {
                const embedded = oktaUserSchema.safeParse(row._embedded?.user);
                const subject = embedded.success
                  ? { user: embedded.data, userTypeId: embedded.data.type?.id ?? null }
                  : null;
                const reduced = reduceAppUser(row, included, subject);
                if (reduced) assignments.push(reduced);
                else unscopedCount += 1;
              }
              report({ step: 'user-assignments', done: userPages, total: cost?.userPages ?? null });
            },
          },
        );
      } catch (error) {
        throw stepError('user-assignments', error);
      }

      const appGroups: ScannedAppGroup[] = [];
      let groupPages = 0;
      report({ step: 'group-assignments', done: 0, total: cost?.groupPages ?? null });
      try {
        await fetchAllPages(
          appsPage(plan.planId, ASSIGNMENT_SCAN_OPERATION),
          `/api/v1/apps/${encoded}/groups?limit=${OKTA_PAGE_SIZE}`,
          {
            schema: oktaAppGroupSchema,
            context: 'GET /api/v1/apps/{id}/groups',
            accumulate: false,
            onBeforePage: () => coreApi.checkCancelled(),
            onPage: (rows) => {
              groupPages += 1;
              appsRequests += 1;
              for (const row of rows) appGroups.push(reduceAppGroup(row, included));
              report({
                step: 'group-assignments',
                done: groupPages,
                total: cost?.groupPages ?? null,
              });
            },
          },
        );
      } catch (error) {
        throw stepError('group-assignments', error);
      }
      plan.refine('/api/v1/apps', { kind: 'exact', requests: appsRequests });
      // One walk per assigned group, each at least one page.
      plan.refine(
        '/api/v1/groups',
        appGroups.length === 0
          ? { kind: 'exact', requests: 0 }
          : { kind: 'atLeast', requests: appGroups.length },
      );

      // Memberships: every assigned group, not only the ones setting a
      // compared attribute — `redundant` needs a user's complete assigned-group
      // set, and a group setting nothing still decides it.
      const appUserIds = new Set(assignments.map((assignment) => assignment.userId));
      const groupIds = appGroups.map((group) => group.groupId);
      let walked = 0;
      // `runOperation` resets the shared token on entry, so a Cancel pressed
      // during the last apps page is read here, before it can be cleared.
      try {
        coreApi.checkCancelled();
      } catch (error) {
        throw stepError('memberships', error);
      }
      report({ step: 'memberships', done: 0, total: groupIds.length });
      const outcome = await coreApi.runOperation(
        ASSIGNMENT_SCAN_OPERATION,
        groupIds,
        async (groupId) => {
          coreApi.checkCancelled();
          const members = await deps.getAllGroupMembers(groupId, { planId: plan.planId });
          walked += 1;
          report({ step: 'memberships', done: walked, total: groupIds.length });
          return members.map((member) => member.id).filter((id) => appUserIds.has(id));
        },
        { concurrency: 2 },
      );
      if (outcome.cancelled) throw new OperationCancelledError();
      const memberships = new Map<string, readonly string[]>();
      for (const result of outcome.results) {
        if (result.status !== 'fulfilled' || !result.value) {
          throw stepError('memberships', result.error);
        }
        memberships.set(result.item, result.value);
      }

      return {
        appId,
        attributes,
        assignments,
        unscopedCount,
        appGroups,
        memberships,
        scannedAt: Date.now(),
      };
    });
  };

  /** Classify a thrown error: cancellation passes through; anything else tags the step. */
  const stepError = (step: AssignmentScanStep, error: unknown): Error => {
    if (error instanceof OperationCancelledError) return error;
    // A request the bar's Cancel dropped settles as a plain failure; the token
    // is what says it was a cancel.
    try {
      coreApi.checkCancelled();
    } catch (cancelled) {
      if (cancelled instanceof OperationCancelledError) return cancelled;
    }
    return new StepFailedError(step, statusOf(error));
  };

  /**
   * Run the scan: the paced walk of the app's assignments and group
   * assignments, then the member walk of every assigned group, under one plan
   * named {@link ASSIGNMENT_SCAN_OPERATION}. Cancellable from the activity bar.
   *
   * @param appId - The app.
   * @param attributes - The preflight's comparable set. With none included the
   * scan does not start.
   * @returns An {@link AssignmentScanOutcome}. Never throws. A completed scan
   * is cached in memory by app id at `TTL_SHORT`; `force` re-reads.
   */
  const scanAssignmentProfiles = async (
    appId: string,
    attributes: ComparableAttributeSet,
    options: ScanAssignmentProfilesOptions = {},
  ): Promise<AssignmentScanOutcome> => {
    if (attributes.included.length === 0) {
      return { kind: 'failed', step: 'schema-and-mappings', status: NO_HTTP_STATUS };
    }
    coreApi.resetCancellation();
    try {
      const data = await getOrFetch(
        cacheKeys.assignmentProfileScan(appId),
        () => walk(appId, attributes, options),
        { ttl: TTL_SHORT, force: options.force },
      );
      log.debug('Assignment scan complete', {
        appId,
        assignments: data.assignments.length,
        groups: data.appGroups.length,
      });
      return { kind: 'complete', data };
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        log.debug('Assignment scan cancelled', { appId });
        return { kind: 'cancelled' };
      }
      // Every failure inside the walk is tagged with its step; an untagged one
      // is the plan wrapper's own, before the first page.
      const failure =
        error instanceof StepFailedError
          ? { step: error.step, status: error.status }
          : { step: 'user-assignments' as const, status: NO_HTTP_STATUS };
      log.warn('Assignment scan failed', { appId, ...failure });
      return { kind: 'failed', ...failure };
    }
  };

  /**
   * Read one group fresh (`GET /api/v1/groups/{id}`), validated, for the *Add
   * N users* preflight. Never cached: the preflight exists to see Okta now.
   *
   * @returns The group with its type, or the failure. Never throws.
   */
  const getGroupForAdd = async (
    groupId: string,
  ): Promise<{ readonly kind: 'read'; readonly group: GroupForAdd } | ReadFailure> => {
    const response = await coreApi.makeApiRequest(`/api/v1/groups/${encodeURIComponent(groupId)}`, {
      reason: 'Read group before adding users',
    });
    if (!response.success) {
      log.warn('Group unavailable', { groupId, status: response.status });
      return { kind: 'failed', status: response.status ?? NO_HTTP_STATUS };
    }
    const parsed = oktaGroupSchema.safeParse(response.data);
    if (!parsed.success) {
      log.warn('Group did not validate', { groupId });
      return { kind: 'failed', status: response.status ?? NO_HTTP_STATUS };
    }
    return {
      kind: 'read',
      group: { id: parsed.data.id, name: parsed.data.profile.name, type: parsed.data.type ?? null },
    };
  };

  /**
   * Every app a group is assigned to (`GET /api/v1/groups/{id}/apps`), walked to
   * the end: the apps anyone added to the group also receives. Never cached.
   *
   * @returns The apps, or the failure. Never throws.
   */
  const listGroupApps = async (
    groupId: string,
  ): Promise<
    { readonly kind: 'read'; readonly apps: readonly GroupAssignedApp[] } | ReadFailure
  > => {
    try {
      const rows = await fetchAllPages(
        (url) => coreApi.makeApiRequest(url, { reason: 'List apps a group assigns' }),
        `/api/v1/groups/${encodeURIComponent(groupId)}/apps?limit=${OKTA_PAGE_SIZE}`,
        { schema: oktaAppListItemSchema, context: 'GET /api/v1/groups/{id}/apps' },
      );
      return { kind: 'read', apps: rows.map((row) => ({ id: row.id, label: row.label ?? null })) };
    } catch (error) {
      const status = statusOf(error);
      log.warn('Group apps unavailable', { groupId, status });
      return { kind: 'failed', status };
    }
  };

  return {
    getGroupForAdd,
    listGroupApps,
    getAppUserSchema,
    listProfileMappings,
    getProfileMapping,
    getOktaToAppMappings,
    prepareAssignmentScan,
    scanAssignmentProfiles,
  };
}
