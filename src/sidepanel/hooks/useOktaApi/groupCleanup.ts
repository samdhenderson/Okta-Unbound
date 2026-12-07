/**
 * @module sidepanel/hooks/useOktaApi/groupCleanup
 * @description The group page's deprovisioned-member removal, as the two halves the shared write
 * flow needs: a read that measures what the confirm will quote, and the write that removes
 * exactly what was measured.
 *
 * @remarks
 * - {@link measureDeprovisioned} resolves the admin (for the audit entry), refuses an
 *   `APP_GROUP` (its membership is mastered by the app), and walks the roster for
 *   `DEPROVISIONED` members. Nothing is written.
 * - {@link removeDeprovisionedMembers} deletes those members through one `runOperation` and
 *   stops at the first 403, a permissions wall every later removal would hit too.
 * - It writes one aggregate History entry for what landed and one audit entry for the run, and
 *   reports every member as removed or as a typed miss.
 * - Both run inside `selection/verbs/groupCleanupVerb`, so the removal gets the same measure,
 *   confirm, running and outcome screens as every other write.
 * - Identifiers and counts only are logged. No member name or Okta error text reaches the log.
 *
 * @see docs/selection-verbs.md
 */

import type { Actor, CoreApi } from './core';
import type { OktaUser, AuditLogEntry } from './types';
import type { RequestResult } from '../../../shared/scheduler/types';
import type { BulkUserInfo } from '../../../shared/undoTypes';
import type { BatchItemResult } from '../../../shared/scheduler/runBatch';
import { logBulkRemoveAction, logFailedMembershipRun, newRunId } from '../../../shared/undoManager';
import { auditStore } from '../../../shared/storage/auditStore';
import { fetchAllPages, OKTA_PAGE_SIZE } from '@/shared/utils/oktaPagination';
import {
  oktaGroupTypedSchema,
  oktaUserListItemSchema,
  parseOkta,
  type OktaUserListItem,
} from '@/shared/schemas/okta';
import { createLogger } from '../../../shared/utils/logger';

const log = createLogger('useOktaApi');

/** HTTP status of the permissions wall the removal stops at. */
const HTTP_FORBIDDEN = 403;

/** What {@link measureDeprovisioned} found. */
export type DeprovisionedMeasure =
  /** An app-mastered group: this app removes no member from it. */
  | { kind: 'app-group'; groupName: string }
  /** The group's `DEPROVISIONED` members, validated, and who is running it. */
  | { kind: 'measured'; groupName: string; users: OktaUser[]; actor: Actor };

/**
 * A removal Okta answered with a failure, thrown so `runOperation`'s
 * `stopOnError` can see its status. Carries the whole result, so the miss is
 * typed from the status rather than from the sentence.
 */
export class RemovalRefused extends Error {
  /** Okta's answer. */
  readonly result: RequestResult & { success: false };

  constructor(result: RequestResult & { success: false }) {
    super('Removal refused');
    this.name = 'RemovalRefused';
    this.result = result;
  }
}

/** What {@link removeDeprovisionedMembers} did, one entry per member it set out to remove. */
export interface DeprovisionedRemoval {
  /** Per member, in the order given: Okta's answer, a refusal, or never started. */
  results: BatchItemResult<OktaUser, OktaUser>[];
  /** Whether the reader stopped the run. */
  cancelled: boolean;
  /** Whether the run halted itself at a 403. */
  stoppedByError: boolean;
  /** The History run its entry was recorded under; absent when nothing was removed. */
  runId?: string;
}

/**
 * Build group-cleanup operations.
 *
 * @param coreApi - Shared transport surface (see {@link CoreApi}).
 * @param removeUserFromGroup - Membership-removal primitive from
 * `createGroupMemberOperations`; injected so cleanup can reuse it while
 * suppressing per-user History entries.
 * @returns `{ measureDeprovisioned, removeDeprovisionedMembers }`.
 */
export function createGroupCleanupOperations(
  coreApi: CoreApi,
  removeUserFromGroup: (
    groupId: string,
    groupName: string,
    user: OktaUser,
    skipUndoLog?: boolean,
    planId?: string,
  ) => Promise<RequestResult>,
) {
  /**
   * Measure a group's deprovisioned members, writing nothing.
   *
   * @param groupId - Group to measure.
   * @returns The app-group refusal, or the members the removal would delete.
   * @throws When the group or its roster cannot be read. That is a failed measurement,
   *   which the write flow states and offers to retry.
   */
  const measureDeprovisioned = async (groupId: string): Promise<DeprovisionedMeasure> => {
    const actor = await coreApi.getCurrentUser();
    const groupDetails = await coreApi.makeApiRequest(
      `/api/v1/groups/${encodeURIComponent(groupId)}`,
      { reason: 'Check group type before removing deprovisioned users' },
    );
    if (!groupDetails.success) throw new Error('Could not read the group.');
    // An unreadable group cannot be cleared of being an app group, so it stops here.
    const group = parseOkta(oktaGroupTypedSchema, groupDetails.data, 'GET /groups/{id}');
    const groupName: string = group.profile?.name || groupId;
    if (group.type === 'APP_GROUP') return { kind: 'app-group', groupName };

    const members: OktaUser[] = await fetchAllPages<OktaUserListItem>(
      (url) => coreApi.makeApiRequest(url, { reason: 'Load group members for cleanup' }),
      `/api/v1/groups/${encodeURIComponent(groupId)}/users?limit=${OKTA_PAGE_SIZE}`,
      // Malformed rows are dropped leniently by parseOktaList, never thrown on,
      // so a row missing its profile can never reach the removal.
      { schema: oktaUserListItemSchema, errorMessage: 'Failed to fetch group members' },
    );
    return {
      kind: 'measured',
      groupName,
      users: members.filter((user) => user.status === 'DEPROVISIONED'),
      actor,
    };
  };

  /**
   * Remove the measured members, stopping at the first 403.
   *
   * @param groupId - The group.
   * @param groupName - Its name, for the History entry.
   * @param users - The members the measurement found, in order.
   * @param actor - Who is running it, for the audit entry.
   * @returns One result per member, and how the run ended.
   */
  const removeDeprovisionedMembers = async (
    groupId: string,
    groupName: string,
    users: OktaUser[],
    actor: Actor,
  ): Promise<DeprovisionedRemoval> => {
    const startTime = Date.now();
    const batch = await coreApi.runOperation(
      'Remove deprovisioned users',
      users,
      async (user, _index, planId) => {
        // `skipUndoLog`: one aggregate History entry below, not one per user.
        const result = await removeUserFromGroup(groupId, groupName, user, true, planId);
        if (!result.success) throw new RemovalRefused(result);
        return user;
      },
      {
        stopOnError: (error) =>
          error instanceof RemovalRefused && error.result.status === HTTP_FORBIDDEN,
        message: (p) => `Removing deprovisioned users (${p.completed}/${p.total})`,
        // One DELETE per deprovisioned member; a 403 wall can end the run
        // early, so this is a ceiling, not a prediction.
        plan: { endpoint: '/api/v1/groups', method: 'DELETE' },
      },
    );

    const removedUsers: BulkUserInfo[] = [];
    const attempted: string[] = [];
    let failed = 0;
    for (const item of batch.results) {
      if (item.status === 'skipped') continue;
      attempted.push(item.item.id);
      if (item.status === 'fulfilled') {
        removedUsers.push({
          userId: item.item.id,
          userName: `${item.item.profile.firstName} ${item.item.profile.lastName}`,
        });
      } else {
        failed += 1;
      }
    }

    // A run in which nothing landed still gets its row, marked failed, so its
    // outcome is kept and reopenable; it is never offered an Undo.
    const runId = attempted.length > 0 ? newRunId() : undefined;
    if (runId !== undefined) {
      if (removedUsers.length > 0) {
        await logBulkRemoveAction(groupId, groupName, removedUsers, 'deprovisioned', undefined, {
          runId,
        });
      } else {
        await logFailedMembershipRun(
          'remove',
          [{ id: groupId, name: groupName }],
          runId,
          'deprovisioned',
        );
      }
    }

    if (attempted.length > 0) {
      const auditEntry: AuditLogEntry = {
        id: crypto.randomUUID(),
        timestamp: new Date(),
        action: 'remove_users',
        groupId,
        groupName,
        performedBy: actor.kind === 'resolved' ? actor.email : null,
        actorResolution: actor.kind === 'resolved' ? 'resolved' : 'unavailable',
        affectedUsers: attempted,
        result: failed === 0 ? 'success' : removedUsers.length === 0 ? 'failed' : 'partial',
        details: {
          usersSucceeded: removedUsers.length,
          usersFailed: failed,
          apiRequestCount: attempted.length,
          durationMs: Date.now() - startTime,
        },
      };
      auditStore.logOperation(auditEntry).catch(() => {
        // Throws: an IndexedDB audit write; no Okta text. Fixed string only.
        log.error('Failed to log audit entry');
      });
    }

    return {
      results: batch.results,
      cancelled: batch.cancelled,
      stoppedByError: batch.stoppedByError,
      runId,
    };
  };

  return { measureDeprovisioned, removeDeprovisionedMembers };
}
