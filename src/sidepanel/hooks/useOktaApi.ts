/**
 * @module sidepanel/hooks/useOktaApi
 * @description Facade hook that exposes the whole Okta API surface to the side panel.
 *
 * @remarks
 * - Composes the per-concern operation modules under `useOktaApi/` (core, group
 *   members/cleanup/bulk/discovery/analysis, users, profiles, apps, policies, exports, push
 *   groups) into a single memoized object.
 * - No request is issued here directly: every call routes through the extension's rate-limited
 *   path (side panel → background `ApiScheduler` → content script `fetch` against the live Okta
 *   session).
 * - This hook only owns cross-cutting run state: loading, plus cancellation shared through
 *   `ProgressContext` so a single control can stop the running operation.
 *
 * @see docs/architecture.md
 */

import { useCallback, useMemo, useRef } from 'react';
import type { UseOktaApiOptions } from './useOktaApi/types';
import { useProgressOptional } from '../contexts/ProgressContext';
import { createCancellation } from '../../shared/scheduler/cancellation';
import { createCoreApi } from './useOktaApi/core';
import { createGroupMemberOperations } from './useOktaApi/groupMembers';
import { invalidate } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import { createGroupCleanupOperations } from './useOktaApi/groupCleanup';
import { createGroupBulkOperations } from './useOktaApi/groupBulkOps';
import { createGroupDiscoveryOperations } from './useOktaApi/groupDiscovery';
import { createUserOperations } from './useOktaApi/userOperations';
import { createProfileOperations } from './useOktaApi/profileOperations';
import { createPasswordOperations } from './useOktaApi/passwordOperations';
import { createAppOperations } from './useOktaApi/appOperations';
import { createAppDetailOperations } from './useOktaApi/appDetailOperations';
import { createActivityOperations } from './useOktaApi/activityOperations';
import { createAppProfileOperations } from './useOktaApi/appProfileOperations';
import { createSamlOperations } from './useOktaApi/samlOperations';
import { createPolicyOperations } from './useOktaApi/policyOperations';
import { createExportEngineOperations } from './useOktaApi/exportEngine';
import { createGroupAnalysisOperations } from './useOktaApi/groupAnalysis';
import { createRuleImpactOperations } from './useOktaApi/ruleImpact';
import { createQualificationSubjectOperations } from './useOktaApi/qualificationSubject';
import { createRuleWriteOperations } from './useOktaApi/ruleWrites';

/**
 * Aggregate hook returning every Okta operation the side panel can invoke.
 *
 * Each returned function ultimately posts a message to the background
 * `ApiScheduler`, which rate-limits and forwards it to the content script that
 * performs the actual authenticated `fetch`; the side panel never calls Okta
 * directly. Every multi-call operation runs through `runOperation`, which is what
 * the activity bar's Stop reaches.
 *
 * @remarks
 * The options (see `UseOktaApiOptions`) scope every operation to `targetTabId`'s
 * content script and wire the result/progress callbacks. The optional `oktaOrigin`
 * scopes the operations that read the org snapshot imperatively; omitting it costs
 * those a fetch rather than changing what they answer.
 *
 * `onResult` reports messages as one `{ message, type }` object, so a one-argument
 * handler cannot silently drop `type`. Both `onResult` and `onProgress` must be
 * stable (`useCallback`): they are memo dependencies, and an unstable value gives
 * every returned function a new identity each render.
 *
 * @returns A memoized object of run state (`isCancelled`,
 *   `cancelOperation`) plus the core, group, user, export, push-group and
 *   group-analysis operations.
 *
 * @example
 * ```tsx
 * const api = useOktaApi({ targetTabId, onResult, onProgress });
 * await api.addUserToGroup(userId, groupId);
 * ```
 */
export function useOktaApi({ targetTabId, oktaOrigin, onResult, onProgress }: UseOktaApiOptions) {
  // Cancellation is shared through ProgressContext so a single global control (the
  // Activity Bar) can stop whichever operation is running. Outside a provider
  // (some unit tests) we fall back to a local token. Ref-indirection keeps
  // `checkCancelled`/`cancelOperation` identities stable across renders even though
  // the progress context value changes on every progress tick — essential because
  // `checkCancelled` is threaded into the memoized `coreApi` below.
  const progressCtx = useProgressOptional();
  const localToken = useRef(createCancellation());
  const cancelFns = useRef({
    check: () => {},
    cancel: () => {},
    reset: () => {},
  });
  // The React compiler now analyses this hook (it skipped it while the retired
  // `wrapOperation` helper was here), and flags these refs. They are re-pointed
  // during render on purpose, as `useGroupMembersCache` does: an effect would lag
  // by a commit, and the memoised `coreApi` must always reach the live token.
  // eslint-disable-next-line react-hooks/refs -- see the note above `cancelFns`
  cancelFns.current.check = progressCtx
    ? progressCtx.throwIfCancelled
    : () => localToken.current.throwIfCancelled();
  // eslint-disable-next-line react-hooks/refs -- see the note above `cancelFns`
  cancelFns.current.cancel = progressCtx ? progressCtx.cancel : () => localToken.current.cancel();
  // eslint-disable-next-line react-hooks/refs -- see the note above `cancelFns`
  cancelFns.current.reset = progressCtx
    ? progressCtx.resetCancellation
    : () => localToken.current.reset();

  const isCancelled = progressCtx ? progressCtx.isCancelled : localToken.current.isCancelled;

  const cancelOperation = useCallback(() => {
    cancelFns.current.cancel();
    onResult?.({ message: 'Operation cancelled by user', type: 'warning' });
  }, [onResult]);

  const checkCancelled = useCallback(() => {
    cancelFns.current.check();
  }, []);

  const resetCancellation = useCallback(() => {
    cancelFns.current.reset();
  }, []);

  // Stable ProgressBridge for coreApi.runOperation. Ref-indirection keeps these
  // identities constant even though the progress context value changes on every
  // tick (which would otherwise rebuild the memoized coreApi mid-operation).
  const progressFns = useRef({
    start: (_name: string, _total: number) => {},
    reportBatch: (
      _p: { total: number; completed: number; active: number; failed: number },
      _m?: string,
    ) => {},
    complete: () => {},
  });
  // eslint-disable-next-line react-hooks/refs -- see the note above `cancelFns`
  progressFns.current.start = progressCtx
    ? (name, total) => progressCtx.startProgress(name, `${name}…`, total)
    : () => {};
  // eslint-disable-next-line react-hooks/refs -- see the note above `cancelFns`
  progressFns.current.reportBatch = progressCtx ? progressCtx.updateBatch : () => {};
  // eslint-disable-next-line react-hooks/refs -- see the note above `cancelFns`
  progressFns.current.complete = progressCtx ? progressCtx.completeProgress : () => {};

  const progressBridge = useMemo(
    () => ({
      start: (name: string, total: number) => progressFns.current.start(name, total),
      reportBatch: (
        p: { total: number; completed: number; active: number; failed: number },
        m?: string,
      ) => progressFns.current.reportBatch(p, m),
      complete: () => progressFns.current.complete(),
    }),
    [],
  );

  // Every operation object below is memoized: without it each render rebuilds
  // coreApi and all nine, so any effect listing one in its deps re-runs forever.
  // Callers must pass stable onResult/onProgress or these memos are defeated.
  const coreApi = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- see the note above `cancelFns`
      createCoreApi(targetTabId, checkCancelled, resetCancellation, progressBridge, {
        onResult,
        onProgress,
      }),
    [targetTabId, checkCancelled, resetCancellation, progressBridge, onResult, onProgress],
  );

  // Every membership write drops that group's cached member list. The derived
  // `memberSource` breakdown goes with it for free — `memberSourceCache`
  // registers it as derived from `groupMembers`, so the cascade in `invalidate`
  // handles it and no second key is named here.
  const groupMemberOps = useMemo(
    () =>
      createGroupMemberOperations(coreApi, (groupId) =>
        invalidate(cacheKeys.groupMembers(groupId)),
      ),
    [coreApi],
  );
  const groupCleanupOps = useMemo(
    () => createGroupCleanupOperations(coreApi, groupMemberOps.removeUserFromGroup),
    [coreApi, groupMemberOps],
  );
  const groupBulkOps = useMemo(
    () =>
      createGroupBulkOperations(
        coreApi,
        groupMemberOps.removeUserFromGroup,
        groupMemberOps.getAllGroupMembers,
      ),
    [coreApi, groupMemberOps],
  );
  const groupDiscoveryOps = useMemo(
    () => createGroupDiscoveryOperations(coreApi, oktaOrigin),
    [coreApi, oktaOrigin],
  );
  const userOps = useMemo(() => createUserOperations(coreApi), [coreApi]);
  const profileOps = useMemo(() => createProfileOperations(coreApi), [coreApi]);
  const passwordOps = useMemo(() => createPasswordOperations(coreApi), [coreApi]);
  const appOps = useMemo(() => createAppOperations(coreApi), [coreApi]);
  const appDetailOps = useMemo(() => createAppDetailOperations(coreApi), [coreApi]);
  const activityOps = useMemo(() => createActivityOperations(coreApi), [coreApi]);
  const appProfileOps = useMemo(
    () =>
      createAppProfileOperations(coreApi, {
        getAllGroupMembers: groupMemberOps.getAllGroupMembers,
        getAppAssignmentCounts: appOps.getAppAssignmentCounts,
      }),
    [coreApi, groupMemberOps, appOps],
  );
  const samlOps = useMemo(() => createSamlOperations(coreApi), [coreApi]);
  const policyOps = useMemo(() => createPolicyOperations(coreApi), [coreApi]);
  const exportEngineOps = useMemo(() => createExportEngineOperations(coreApi), [coreApi]);
  const groupAnalysisOps = useMemo(
    () => createGroupAnalysisOperations(coreApi, groupMemberOps.getAllGroupMembers),
    [coreApi, groupMemberOps],
  );
  const ruleImpactOps = useMemo(
    () => createRuleImpactOperations(coreApi, groupMemberOps.getAllGroupMembers, oktaOrigin),
    [coreApi, groupMemberOps, oktaOrigin],
  );
  const ruleWriteOps = useMemo(
    () => createRuleWriteOperations(coreApi, oktaOrigin),
    [coreApi, oktaOrigin],
  );
  const qualificationSubjectOps = useMemo(
    () => createQualificationSubjectOperations(coreApi, profileOps.getUserRaw),
    [coreApi, profileOps],
  );

  // eslint-disable-next-line react-hooks/refs -- see the note above `cancelFns`
  return useMemo(
    () => ({
      // State
      // eslint-disable-next-line react-hooks/refs -- see the note above `cancelFns`
      isCancelled,
      cancelOperation,

      // Core API
      makeApiRequest: coreApi.makeApiRequest,
      // The reusable "many calls, one tracked operation" wiring: start → live
      // counts in the ActivityBar → cancel → complete. Use it when a fan-out is
      // linear in list length, so its cost is paid visibly; a single request still
      // goes through `makeApiRequest`.
      runOperation: coreApi.runOperation,
      // The shared cancellation guard, for a walk inside one `runOperation` leg:
      // poll it between pages so the activity bar's Cancel stops the walk even
      // when the request it would have drained was already in flight.
      checkCancelled: coreApi.checkCancelled,
      // Audit attribution for side-panel hooks that write their own
      // `AuditLogEntry`. One validated, per-tab-cached `/api/v1/users/me`
      // lookup returning a discriminated `Actor` — never hand-roll that
      // request again, and never substitute a placeholder identity.
      getCurrentUser: coreApi.getCurrentUser,

      // Group operations
      getAllGroupMembers: groupMemberOps.getAllGroupMembers,
      // One call, one membership, asked only when a reader presses "Prove it".
      // Never run for a list: it is linear in group count.
      getMembershipRuleProof: groupMemberOps.getMembershipRuleProof,
      removeUserFromGroup: groupMemberOps.removeUserFromGroup,
      removeUserFromGroups: groupMemberOps.removeUserFromGroups,
      addUserToGroup: groupMemberOps.addUserToGroup,
      // The group page's deprovisioned-member removal, as the write flow's two
      // halves: a read the confirm quotes, and the write that removes exactly it.
      measureDeprovisioned: groupCleanupOps.measureDeprovisioned,
      removeDeprovisionedMembers: groupCleanupOps.removeDeprovisionedMembers,
      getAllGroups: groupDiscoveryOps.getAllGroups,
      getGroupMemberCount: groupDiscoveryOps.getGroupMemberCount,
      ensureGroupRulesLoaded: groupDiscoveryOps.ensureGroupRulesLoaded,
      getOrgGroupRules: groupDiscoveryOps.getOrgGroupRules,
      getGroupRulesForGroup: groupDiscoveryOps.getGroupRulesForGroup,
      executeBulkOperation: groupBulkOps.executeBulkOperation,
      searchGroups: groupDiscoveryOps.searchGroups,
      getGroupById: groupDiscoveryOps.getGroupById,

      // User operations
      getUserLastLogin: userOps.getUserLastLogin,
      getUserApps: userOps.getUserApps,
      batchGetUserDetails: userOps.batchGetUserDetails,
      scanGroupMfa: userOps.scanGroupMfa,
      getUserGroupMemberships: userOps.getUserGroupMemberships,
      searchUsers: userOps.searchUsers,
      getUserById: userOps.getUserById,
      // Org-wide, not per-user: the full profile-attribute definition, including
      // attributes unset on the user being viewed. Cache under
      // `cacheKeys.userSchema(oktaOrigin)` — never re-ask per user.
      getUserProfileSchema: profileOps.getUserProfileSchema,
      // The whole validated user, profile object included — what an editor needs
      // and what `getUserById`'s six-field projection deliberately is not.
      getUserRaw: profileOps.getUserRaw,
      // A user as a qualification subject: `getUserRaw` plus their complete
      // group list, under one declared two-leg plan.
      loadQualificationSubject: qualificationSubjectOps.loadQualificationSubject,
      // The extension's first profile write. Its result is three-state
      // ('saved' | 'failed' | 'unknown'); an 'unknown' MAY have applied and must
      // never be rendered as a plain failure (see `profileOperations`).
      updateUserProfile: profileOps.updateUserProfile,
      searchApps: appOps.searchApps,
      suspendUser: userOps.suspendUser,
      unsuspendUser: userOps.unsuspendUser,
      resetPassword: userOps.resetPassword,
      // The three password writes. Each is three-state like `updateUserProfile`,
      // and none of them can be undone — Okta returns no prior value to restore.
      // `passwordOperations` is the only module that touches a credential value.
      setUserPassword: passwordOps.setUserPassword,
      expirePassword: passwordOps.expirePassword,
      expirePasswordWithTempPassword: passwordOps.expirePasswordWithTempPassword,

      // App operations (read-only: Applications tab)
      getAppById: appOps.getAppById,
      getAppAssignmentCounts: appOps.getAppAssignmentCounts,
      // Fallback for naming an app's granting group when the
      // `expand=user/{userId}` embed named none. Linear in app count, so gate it
      // behind an explicit per-row action, never a list load.
      getAppGroupAssignments: appOps.getAppGroupAssignments,
      // The app detail rung's reads. Each answers read / forbidden / failed, and
      // none caches: the rung's hooks cache a `read`, never a refusal.
      listAppGroupAssignments: appDetailOps.listAppGroupAssignments,
      getAppSigningKeys: appDetailOps.getAppSigningKeys,
      // A walk of the app's users, one request per 200 — only on an explicit
      // "Count people", never on open.
      countAppAssignmentScopes: appDetailOps.countAppAssignmentScopes,
      listAppAssignees: appDetailOps.listAppAssignees,
      // App user schema and Okta→App mappings — shared with the Mappings pane
      // (features-plan K). Cached by app id, in memory.
      // System Log activity for any scope — an entity's changes, a user's
      // sign-ins, an actor, a request or a session — as one declared, stoppable
      // walk of up to 3 pages, one request each.
      readActivity: activityOps.readActivity,
      // Several small bounded questions (probes, a window around one sign-in), one
      // request each, as one declared operation.
      readLogQueries: activityOps.readLogQueries,
      getAppUserSchema: appProfileOps.getAppUserSchema,
      getOktaToAppMappings: appProfileOps.getOktaToAppMappings,
      // The assignment-profile scan: a preflight that spends no /api/v1/apps
      // request, then the walk paced at 40 apps requests a minute.
      prepareAssignmentScan: appProfileOps.prepareAssignmentScan,
      scanAssignmentProfiles: appProfileOps.scanAssignmentProfiles,
      // The Profiles pane's *Add N users* preflight: the group read fresh with its
      // type, and every app it assigns. One request, then one walk.
      getGroupForAdd: appProfileOps.getGroupForAdd,
      listGroupApps: appProfileOps.listGroupApps,

      // SAML trace (Explorer's SAML pane). Not a read: following an app's
      // sign-on link mints a real assertion and records an app sign-on in the
      // org's System Log.
      fetchAppAssertion: samlOps.fetchAppAssertion,

      // Auth policy operations (read-only: Auth Policies tab)
      listPolicies: policyOps.listPolicies,
      getPolicyRules: policyOps.getPolicyRules,
      getAppAccessPolicyId: policyOps.getAppAccessPolicyId,

      // Descriptor-driven Export Engine (Export tab)
      fetchExportRows: exportEngineOps.fetchAllRows,
      fetchSelectionExportRows: exportEngineOps.fetchSelectionRows,
      countExportRows: exportEngineOps.countRows,
      runExport: exportEngineOps.runExport,

      // Push group operations

      // Group analysis operations
      compareGroups: groupAnalysisOps.compareGroups,
      searchUserAcrossGroups: groupAnalysisOps.searchUserAcrossGroups,

      // Rule impact preview (read-only)
      captureRuleImpact: ruleImpactOps.captureRuleImpact,

      // Rule writes. Update, delete and the lifecycle calls answer in three
      // states ('saved'/'done' | 'failed' | 'unknown'); an 'unknown' MAY have
      // applied and must never be rendered as a plain failure (see `ruleWrites`).
      getRawGroupRule: ruleWriteOps.getRawGroupRule,
      createGroupRule: ruleWriteOps.createGroupRule,
      updateGroupRule: ruleWriteOps.updateGroupRule,
      deleteGroupRule: ruleWriteOps.deleteGroupRule,
      activateGroupRule: ruleWriteOps.activateGroupRule,
      deactivateGroupRule: ruleWriteOps.deactivateGroupRule,
    }),
    [
      isCancelled,
      cancelOperation,
      coreApi,
      groupMemberOps,
      groupDiscoveryOps,
      groupBulkOps,
      userOps,
      profileOps,
      passwordOps,
      appOps,
      appDetailOps,
      activityOps,
      appProfileOps,
      samlOps,
      policyOps,
      exportEngineOps,
      groupAnalysisOps,
      ruleImpactOps,
      ruleWriteOps,
      qualificationSubjectOps,
      groupCleanupOps,
    ],
  );
}
