/**
 * @module sidepanel/hooks/useOktaApi/qualificationSubject
 * @description Load one user as a **qualification subject**: the whole, validated user
 * plus their complete group list, as one declared two-leg plan.
 *
 * @remarks
 * - The only validated `OktaUser` in the codebase comes from `getUserRaw`. A search row is
 *   unparsed, and a trimmed profile reaching the evaluator is the bug `docs/claims.md`
 *   names. So a subject is always these two requests, never the row the picker handed
 *   back, and never fewer.
 * - Sequential, not `Promise.all`: a missing user makes the group walk pointless, and both
 *   legs sit under one plan so the activity bar shows one row.
 * - Logs identifiers and outcomes only.
 *
 * @see docs/claims.md
 */

import type { CoreApi } from './core';
import type { OktaGroup, OktaUser } from '../../../shared/types';
import { getUserGroupsRequest } from '../getUserGroupsRequest';
import {
  fanOutEstimate,
  openingWalkEstimate,
  refinedWalkEstimate,
} from '../../../shared/scheduler/planEstimate';
import { createLogger } from '../../../shared/utils/logger';
import { readFailureOf, type ReadFailure } from '../../../shared/readFailure';

const log = createLogger('qualificationSubject');

/** Which leg of the subject load did not answer. */
export type QualificationSubjectFailure = 'user-not-found' | 'groups-failed';

/** The subject, or the leg that failed. Never a partial subject. */
export type QualificationSubjectResult =
  | { readonly ok: true; readonly user: OktaUser; readonly groups: readonly OktaGroup[] }
  | {
      readonly ok: false;
      readonly reason: QualificationSubjectFailure;
      /** Why that leg failed, from the status or the boundary (`shared/readFailure`). */
      readonly failure: ReadFailure;
    };

/** The `getUserRaw` seam, injected so this module never reaches into profileOperations. */
type GetUserRaw = (
  userId: string,
  options?: { planId?: string; reason?: string; onFailure?: (failure: ReadFailure) => void },
) => Promise<OktaUser | null>;

const USER_ENDPOINT = '/api/v1/users/{id}';
const GROUPS_ENDPOINT = '/api/v1/users/{id}/groups';

/**
 * Build the subject-loading operation.
 *
 * @param coreApi - The scheduler-routed core.
 * @param getUserRaw - `profileOperations.getUserRaw`, the strict whole-user read.
 */
export function createQualificationSubjectOperations(coreApi: CoreApi, getUserRaw: GetUserRaw) {
  /**
   * Load a user and their complete group list under one two-leg plan.
   *
   * @returns The validated user and every group they hold, or the leg that
   *   failed. `user-not-found` also covers a payload that did not validate:
   *   `getUserRaw` folds both into `null` and logs which.
   */
  const loadQualificationSubject = async (userId: string): Promise<QualificationSubjectResult> =>
    coreApi.withPlan(
      'Check user against rules',
      [
        { endpoint: USER_ENDPOINT, estimate: fanOutEstimate(1) },
        { endpoint: GROUPS_ENDPOINT, estimate: openingWalkEstimate() },
      ],
      async (plan) => {
        let userFailure: ReadFailure = { code: 'unreported' };
        const user = await getUserRaw(userId, {
          planId: plan.planId,
          reason: 'Load user for rule check',
          onFailure: (failure) => {
            userFailure = failure;
          },
        });
        if (!user) {
          log.warn('Subject user unavailable', { userId, code: userFailure.code });
          return { ok: false, reason: 'user-not-found', failure: userFailure };
        }

        const groups = await getUserGroupsRequest(coreApi.makeApiRequest, userId, {
          planId: plan.planId,
          onPage: (pagesFetched, hasMore) =>
            plan.refine(GROUPS_ENDPOINT, refinedWalkEstimate(pagesFetched, hasMore)),
        });
        if (!groups.success || !groups.data) {
          const failure: ReadFailure = groups.success
            ? { code: 'unreadable' }
            : readFailureOf(groups);
          log.warn('Subject groups unavailable', { userId, code: failure.code });
          return { ok: false, reason: 'groups-failed', failure };
        }

        log.debug('Subject loaded', { userId, groupCount: groups.data.length });
        return { ok: true, user, groups: groups.data.map((membership) => membership.group) };
      },
    );

  return { loadQualificationSubject };
}
