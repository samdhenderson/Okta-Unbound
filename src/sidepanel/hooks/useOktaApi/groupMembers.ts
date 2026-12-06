/**
 * @module sidepanel/hooks/useOktaApi/groupMembers
 * @description Group member management operations: add, remove, list, and the membership rule
 * proof, for one row or for a tracked batch.
 *
 * @remarks
 * - Every successful membership write here reports the group id through `onMembershipChanged`.
 *   This module does not know the entity cache; the assembly point (`useOktaApi`) decides what
 *   the change invalidates.
 *
 * @see docs/architecture.md
 */

import type { CoreApi, MakeApiRequestOptions } from './core';
import { openingWalkEstimate, walkEstimate } from '@/shared/scheduler/planEstimate';
import type { OktaUser } from './types';
import type { BatchOutcome } from '@/shared/scheduler/runBatch';
import type { RequestResult } from '@/shared/scheduler/types';
import { logAction } from '../../../shared/undoManager';
import { fetchAllPages, OKTA_PAGE_SIZE } from '@/shared/utils/oktaPagination';
import {
  GROUP_RULES_EXPAND,
  interpretGroupRules,
  memberWithGroupRulesSchema,
  type MemberRuleAttribution,
  type MemberWithGroupRules,
} from '@/shared/membership/memberRuleAttribution';
import { createLogger } from '@/shared/utils/logger';

const log = createLogger('useOktaApi');

/** The batch proof's activity-bar name, reused as each request's `reason`. */
const MEMBERSHIP_PROOFS_OPERATION = 'Ask Okta about memberships';

/**
 * The rule-reference array out of a `.../group-rules` response body.
 *
 * The documented body is the array, but Okta nests the same list under
 * `_embedded['group-rules']` on the member listing, so an object carrying that
 * key is unwrapped rather than discarded. Anything else returns `undefined`,
 * which `interpretGroupRules` reads as `unknown`, never as "no rule".
 */
function groupRulesPayload(data: unknown): unknown {
  if (Array.isArray(data)) return data;
  if (typeof data === 'object' && data !== null && GROUP_RULES_EXPAND in data) {
    return (data as Record<string, unknown>)[GROUP_RULES_EXPAND];
  }
  return undefined;
}

/**
 * Build add/remove/list operations for individual group memberships.
 *
 * @param coreApi - Shared transport surface (see {@link CoreApi}).
 * @param onMembershipChanged - Called with a group id after **every** successful
 * membership write here. It reports that a group's membership moved and lets the
 * assembly point (`useOktaApi`) decide what that invalidates. Firing from the
 * primitive covers the call sites inside this layer (`groupBulkOps`,
 * `groupCleanup`) too.
 * @returns `{ removeUserFromGroup, removeUserFromGroups, getAllGroupMembers,
 * getMembershipRuleProof, getMembershipRuleProofs, addUserToGroup }`.
 */
export function createGroupMemberOperations(
  coreApi: CoreApi,
  onMembershipChanged?: (groupId: string) => void,
) {
  /**
   * Remove a single user from a group (DELETE membership).
   *
   * @param groupId - Target group id.
   * @param groupName - Human-readable name, used in the undo-log description.
   * @param user - The member to remove.
   * @param skipUndoLog - When `true`, suppresses the per-user undo entry; bulk
   * callers set this and log one aggregate undo action at the end.
   * @param planId - The operation plan the request is charged to.
   * @param runId - The run this removal belongs to (`newRunId`), so a verb that
   * removes many members across groups lands as one History row.
   * @returns The raw `RequestResult`; inspect `success`/`status` for outcome.
   */
  const removeUserFromGroup = async (
    groupId: string,
    groupName: string,
    user: OktaUser,
    skipUndoLog = false,
    planId?: string,
    runId?: string,
  ) => {
    const result = await coreApi.makeApiRequest(
      `/api/v1/groups/${encodeURIComponent(groupId)}/users/${encodeURIComponent(user.id)}`,
      {
        method: 'DELETE',
        reason: 'Remove user from group',
        planId,
      },
    );

    // Fires regardless of `skipUndoLog`: that flag controls the *audit* entry a
    // bulk caller aggregates, not whether this group's membership actually moved.
    if (result.success) onMembershipChanged?.(groupId);

    if (result.success && !skipUndoLog) {
      await logAction(
        `Removed ${user.profile.firstName} ${user.profile.lastName} from ${groupName}`,
        {
          type: 'REMOVE_USER_FROM_GROUP',
          userId: user.id,
          userEmail: user.profile.email,
          userName: `${user.profile.firstName} ${user.profile.lastName}`,
          groupId,
          groupName,
        },
        'completed',
        { runId },
      );
    }

    return result;
  };

  /**
   * Remove one user from several groups as a single tracked, cancellable
   * operation ({@link CoreApi.runOperation}: activity bar and Cancel).
   *
   * @param userId - The user to remove.
   * @param groupIds - Groups to remove the user from, processed in order.
   * @param onProgress - Optional `(completed, total)` callback fired after each
   * successful removal.
   * @returns The full {@link BatchOutcome}. It never throws for control flow, so
   * inspect `results` / `cancelled`; callers that need the legacy
   * throw-on-first-rejection contract re-raise from `results`.
   * @remarks CHARACTERIZED: pinned by the GroupsTab characterization tests, so do
   * not "fix" these here:
   * - DELETEs run sequentially (`concurrency: 1`) in the given group order.
   * - The first *rejected* request halts the remaining groups (`stopOnError`).
   * - A `success: false` response (no throw) still counts as processed and the
   *   run carries on.
   * - No per-group undo entry is logged.
   */
  const removeUserFromGroups = async (
    userId: string,
    groupIds: string[],
    onProgress?: (completed: number, total: number) => void,
  ): Promise<BatchOutcome<string, void>> => {
    let completedCount = 0;
    return coreApi.runOperation(
      'Remove user from groups',
      groupIds,
      async (groupId, _index, planId) => {
        await coreApi.makeApiRequest(
          `/api/v1/groups/${encodeURIComponent(groupId)}/users/${encodeURIComponent(userId)}`,
          {
            method: 'DELETE',
            reason: 'Remove user from groups',
            planId,
          },
        );
        onMembershipChanged?.(groupId);
        completedCount += 1;
        onProgress?.(completedCount, groupIds.length);
      },
      {
        concurrency: 1,
        stopOnError: () => true,
        message: (p) => `Removing user from groups (${p.completed}/${p.total})`,
        // One DELETE per group. `stopOnError` may end the run early, so the
        // estimate is a ceiling the plan spends down rather than reaching.
        plan: { endpoint: '/api/v1/groups', method: 'DELETE' },
      },
    );
  };

  /**
   * Fetch every member of a group, following `Link` pagination (200 per page).
   *
   * @param groupId - Group whose members to load.
   * @param options - `memberCount` prices the walk up front when the caller already holds it;
   * `planId` joins the caller's plan instead of opening one; `onPage` is described below.
   * @returns All members across all pages. Each row carries Okta's own rule
   * attribution under `_embedded['group-rules']`; see
   * `shared/membership/memberRuleAttribution`.
   * @remarks Emits per-page `onResult` progress. Throws on the first failed page.
   *
   * Requests `expand=group-rules`, the private parameter the Okta admin console
   * uses for its own "assigned by rule" column. It rides on the listing this
   * method already issues, so attribution costs **no extra requests**, pinned by
   * `useGroupSource.requestCount.test.ts`.
   *
   * `options.onPage` receives every member read so far, as a new array, after each
   * page: a prefix of the roster for a list to paint, never the roster. It costs
   * no request; the walk is the same walk.
   */
  const getAllGroupMembers = async (
    groupId: string,
    options: {
      memberCount?: number;
      planId?: string;
      onPage?: (membersSoFar: OktaUser[]) => void;
    } = {},
  ): Promise<OktaUser[]> => {
    let pageCount = 0;
    const soFar: OktaUser[] = [];
    const firstPage = `/api/v1/groups/${encodeURIComponent(groupId)}/users?limit=${OKTA_PAGE_SIZE}&expand=${GROUP_RULES_EXPAND}`;

    // A caller holding the group's member count — free with `expand=stats` on
    // the groups listing — prices the whole walk up front; one that does not
    // declares a floor and raises it per page. Neither spends a request.
    const declaredLegs = [
      {
        endpoint: firstPage,
        method: 'GET',
        estimate:
          options.memberCount === undefined
            ? openingWalkEstimate()
            : walkEstimate(options.memberCount),
      },
    ];

    const walk = async (planId: string | undefined): Promise<OktaUser[]> =>
      fetchAllPages<MemberWithGroupRules>(
        (url) => coreApi.makeApiRequest(url, { reason: 'Load all group members', planId }),
        firstPage,
        {
          // Malformed rows are dropped leniently by parseOktaList, never thrown on.
          schema: memberWithGroupRulesSchema,
          // Okta does NOT echo the private `expand` into its rel="next" link, so
          // without this, page 2+ arrives with no embed: attribution exact for
          // the first 200 members and inferred for the rest.
          preserveParams: ['expand'],
          errorMessage: 'Failed to fetch group members',
          onBeforePage: (pageNumber) => {
            pageCount = pageNumber;
            coreApi.callbacks.onResult?.({
              message: `Fetching page ${pageNumber}...`,
              type: 'info',
            });
          },
          onPage: (pageMembers, totalSoFar) => {
            coreApi.callbacks.onResult?.({
              message: `Page ${pageCount}: Loaded ${pageMembers.length} members (Total: ${totalSoFar})`,
              type: 'info',
            });
            if (options.onPage) {
              soFar.push(...pageMembers);
              // A copy per page: the receiver may hold it (a partial cache entry)
              // while the next page is read.
              options.onPage(soFar.slice());
            }
          },
        },
      );

    // A caller inside its own operation passes the planId down rather than
    // opening a second plan, so a rule-impact preview is one row in the bar.
    const allMembers = options.planId
      ? await walk(options.planId)
      : await coreApi.withPlan('Load all group members', declaredLegs, (plan) => walk(plan.planId));

    coreApi.callbacks.onResult?.({
      message: `Loaded ${allMembers.length} total members`,
      type: 'success',
    });
    return allMembers;
  };

  /** One `.../group-rules` read. A failed request is `unknown`, never `no-rules`. */
  const readGroupRules = async (
    groupId: string,
    userId: string,
    options: Pick<MakeApiRequestOptions, 'reason' | 'planId' | 'priority'>,
  ): Promise<MemberRuleAttribution> => {
    const result = await coreApi.makeApiRequest(
      `/api/v1/groups/${encodeURIComponent(groupId)}/users/${encodeURIComponent(userId)}/group-rules`,
      options,
    );

    if (!result.success) {
      // Identifiers and the outcome only — never the response body.
      log.warn('Membership rule proof unavailable', {
        groupId,
        userId,
        status: result.status,
      });
      return { state: 'unknown' };
    }

    // Every entry goes through `interpretGroupRules`' zod schema; anything
    // unusable degrades rather than throwing.
    return interpretGroupRules(groupRulesPayload(result.data));
  };

  /**
   * Ask Okta which rules manage **one** user's membership of **one** group.
   *
   * `GET /api/v1/groups/{groupId}/users/{userId}/group-rules` is the documented
   * per-membership counterpart to the `expand=group-rules` embed
   * {@link getAllGroupMembers} rides on, and the user-detail page's only route to
   * an authoritative answer, because `GET /api/v1/users/{id}/groups` carries no embed.
   *
   * **One call, for one row**: the "Ask Okta" button. A list of memberships goes
   * through {@link getMembershipRuleProofs}, which is tracked and cancellable.
   *
   * @param groupId - The group whose membership is in question.
   * @param userId - The member.
   * @returns The three-state {@link MemberRuleAttribution}, read through the same
   * interpreter as the embed so `no-rules` (Okta asserting a manual add) can
   * never collapse into `unknown`. A failed request is `unknown`: the absence of
   * an answer, never an answer.
   * @remarks Never throws: the caller is a UI affordance and the honest failure
   * mode is "Okta did not answer".
   */
  const getMembershipRuleProof = (
    groupId: string,
    userId: string,
  ): Promise<MemberRuleAttribution> =>
    readGroupRules(groupId, userId, { reason: 'Check group rule attribution for member' });

  /**
   * Ask Okta which rules manage one user's membership of each listed group, as
   * one tracked, cancellable operation ({@link CoreApi.runOperation}). This is
   * rung 4 of the certainty ladder in `docs/claims.md`.
   *
   * @param userId - The member.
   * @param groupIds - The groups to ask about, one `low`-priority call each.
   * @returns Group id → Okta's answer for every group that was asked. A read
   * that failed is `unknown`. A group the run never reached (cancelled) has no
   * entry, so nothing here turns a missing answer into `no-rules`.
   */
  const getMembershipRuleProofs = async (
    userId: string,
    groupIds: string[],
  ): Promise<Map<string, MemberRuleAttribution>> => {
    const answers = new Map<string, MemberRuleAttribution>();
    if (groupIds.length === 0) return answers;

    await coreApi.runOperation(
      MEMBERSHIP_PROOFS_OPERATION,
      groupIds,
      async (groupId, _index, planId) => {
        try {
          answers.set(
            groupId,
            await readGroupRules(groupId, userId, {
              reason: MEMBERSHIP_PROOFS_OPERATION,
              priority: 'low',
              planId,
            }),
          );
        } catch {
          // Can throw: makeApiRequest rejects. Identifiers only, never the error.
          log.warn('Membership rule proof failed', { groupId, userId });
          answers.set(groupId, { state: 'unknown' });
        }
      },
      {
        message: (p) => `Asked Okta about ${p.completed}/${p.total} memberships`,
        // One /group-rules call per membership, exactly.
        plan: { endpoint: '/api/v1/groups', method: 'GET' },
      },
    );

    return answers;
  };

  /**
   * Add a user to a group (PUT membership) and log an undo action on success.
   *
   * @param groupId - Target group id.
   * @param groupName - Human-readable name for undo/result messages.
   * @param user - The user to add (id + profile fields).
   * @param skipUndoLog - When `true`, suppresses the per-user undo entry; bulk
   * callers set this and log one aggregate entry per group at the end, as
   * {@link removeUserFromGroup} does. `onMembershipChanged` still fires.
   * @returns The raw `RequestResult`; inspect `success`/`status` for outcome, as
   * for {@link removeUserFromGroup}. A bulk caller types each failure by status.
   */
  const addUserToGroup = async (
    groupId: string,
    groupName: string,
    user: {
      id: string;
      profile: { login: string; firstName: string; lastName: string; email: string };
    },
    skipUndoLog = false,
  ): Promise<RequestResult> => {
    const result = await coreApi.makeApiRequest(
      `/api/v1/groups/${encodeURIComponent(groupId)}/users/${encodeURIComponent(user.id)}`,
      {
        method: 'PUT',
        reason: 'Add user to group',
      },
    );

    if (result.success) {
      onMembershipChanged?.(groupId);
      if (!skipUndoLog) {
        await logAction(
          `Added ${user.profile.firstName} ${user.profile.lastName} to ${groupName}`,
          {
            type: 'ADD_USER_TO_GROUP',
            userId: user.id,
            userEmail: user.profile.email,
            userName: `${user.profile.firstName} ${user.profile.lastName}`,
            groupId,
            groupName,
          },
        );
      }
      coreApi.callbacks.onResult?.({
        message: `Added ${user.profile.login} to ${groupName}`,
        type: 'success',
      });
    }

    return result;
  };

  return {
    removeUserFromGroup,
    removeUserFromGroups,
    getAllGroupMembers,
    getMembershipRuleProof,
    getMembershipRuleProofs,
    addUserToGroup,
  };
}
