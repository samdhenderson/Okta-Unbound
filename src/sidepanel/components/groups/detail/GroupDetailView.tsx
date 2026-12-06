/**
 * @module sidepanel/components/groups/detail/GroupDetailView
 * @description The Group Detail view pushed onto the Groups tab's view stack:
 * where a group's members come from, and what depends on it.
 *
 * @remarks
 * - A `Tabs` shell splits the body into panes, none gated behind another: Members
 *   ({@link GroupMembersSection}), the one a group lands on, Access
 *   ({@link GroupAccessSection} + {@link GroupPushSection}), Rules
 *   ({@link GroupRulesSection}), Insights ({@link GroupInsightsPane}) and Activity.
 *   `activeTab` is page-local state, not sub-navigation.
 * - Rendered as a **sibling** of the hidden, still-mounted groups list, so the list's
 *   filters, selection, loaded window and row expansion survive the round trip
 *   ({@link sidepanel/hooks/useViewStack.useViewStack}).
 * - This is the container half: it owns the read-only loads (`useGroupSource`,
 *   `useGroupRuleReferences`, `useGroupAccessGrants`, `useMemberMfaScan`) and hands their
 *   state to pure sections. It also owns the mutating surfaces: export, add member, the
 *   More tier's bulk deprovisioned cleanup, its filter-scoped bulk profile write, and
 *   per-member add/remove. *Create feeding rule* hands off to the Rules tab's builder
 *   ({@link useFeedingRuleHandoff}).
 * - It owns the Members pane's {@link useMemberCohort} rather than letting the explorer hold
 *   it, because the strip above the tabs offers a verb scoped to exactly what that pane's
 *   filters selected, and a strip cannot read state held inside the pane below it.
 * - The rung's own `useOktaApi` client, mounted here, is handed to every hook that writes
 *   through a tracked operation: the members section's remove, the bulk cleanup, the cohort
 *   verb. A second client for such a write would be a second `wrapOperation` island, and the
 *   ActivityBar's one cancel control could then target the wrong operation. One client takes
 *   one `onResult`, so operation messages are fanned out through
 *   {@link sidepanel/hooks/useOperationResultBus.useOperationResultBus}.
 * - That invariant governs operation paths only; other hooks reached from this view mount a
 *   client of their own; see the remarks on {@link GroupDetailView}.
 */
import React, { useCallback, useMemo } from 'react';
import GroupDetailViewBody from './groupDetailView/GroupDetailViewBody';
import GroupDetailViewOverlays from './groupDetailView/GroupDetailViewOverlays';
import type { GroupDetailViewProps } from './groupDetailView/groupDetailViewConfig';
import { useGroupDetailPane } from './groupDetailView/useGroupDetailPane';
import { useGroupAddMemberFlow } from './groupDetailView/useGroupAddMemberFlow';
import { useGroupMemberExplorer } from './groupDetailView/useGroupMemberExplorer';
import { useGroupRungLoads } from './groupDetailView/useGroupRungLoads';
import { useGroupRungRefresh } from './groupDetailView/useGroupRungRefresh';
import { useRuleGroupNames } from './groupDetailView/useRuleGroupNames';
import { useGroupCohortVerb } from './useGroupCohortVerb';
import { useGroupSelectionActions } from './useGroupSelectionActions';
import GroupActionBar from './GroupActionBar';
import GroupUserCheckSection from './GroupUserCheckSection';
import { useGroupUserCheck } from '../../../hooks/useGroupUserCheck';
import { useGroupSource } from '../../../hooks/useGroupSource';
import { useOktaApi } from '../../../hooks/useOktaApi';
import { useOperationResultBus } from '../../../hooks/useOperationResultBus';
import { useGroupRuleReferences } from '../../../hooks/useGroupRuleReferences';
import { useGroupAccessGrants } from '../../../hooks/useGroupAccessGrants';
import { useGroupComparison } from '../../../hooks/useGroupComparison';
import { useMemberMfaScan } from '../../../hooks/useMemberMfaScan';
import { useGroupMembersSection } from './useGroupMembersSection';
import { useRemoveDeprovisioned } from './useRemoveDeprovisioned';
import { useFeedingRuleHandoff } from './useFeedingRuleHandoff';
import { invalidate } from '../../../cache/entityCache';
import { cacheKeys } from '../../../cache/keys';

/**
 * Detail view for one group: membership source and a member roster with
 * add/remove (Members tab, where it lands), what membership
 * grants plus app push (Access tab), the two rule relationships (Rules tab),
 * and attribute health, a gated MFA scan, and the group's own reference facts
 * (Insights tab). Its identity is the header's job. Export and membership
 * writes (the action bar's Add-member modal, and per-member add/remove) are
 * its only mutations; everything else here still just reads, including the
 * group comparison: a picker names the second operand ({@link useGroupComparison})
 * and the tab pushes the same comparison rung the list's Compare does.
 *
 * @remarks
 * The rung does not run on one client. Four hooks mounted here each call `useOktaApi`
 * themselves, and none of them runs a `runOperation` task, so none is an operation island
 * the ActivityBar could mis-target:
 * - `useGroupSource`: the feeding-rules read and the member walk, both cache-backed plain
 *   reads. It passes no `onResult`; its outcome is its own
 *   `rulesStatus`/`memberStatus`/`rulesFailure`/`memberFailure`.
 * - `useGroupRuleReferences`: one org-wide rules listing through `ensureGroupRulesLoaded`,
 *   read-only, reported through its own `status`.
 * - `useGroupAccessGrants`: the app-assignment and admin-role reads through
 *   `makeApiRequest`, read-only, each axis with its own status.
 * - `useAddGroupMember`: a single `PUT` through `makeApiRequest`, not a `runOperation` task.
 *   A failure reaches the caller's own `onResult`, not the operation result bus. There is
 *   one instance, held here; it routes its `onAdded` through
 *   `membersSection.onMemberAdded`, so the cache-write and `resummarize` logic exists once.
 *
 * Four more hooks reached from this view also mount a client of their own. One is an
 * operation path, so the invariant above does not hold for it: `useMemberMfaScan` runs
 * `scanGroupMfa` as a `runOperation` on its own client and drives the activity bar itself,
 * a second operation island beside the rung's. The other three are reads:
 * `useGroupNameResolver` (`getGroupById`, with its own `oktaOrigin`), `useGroupComparison`
 * (holds none itself; it delegates to `useGroupLiveSearch`, which mounts one) and
 * `useDebouncedUserSearch` (`makeApiRequest`, reached here through `useAddGroupMember`'s
 * search).
 */
const GroupDetailView: React.FC<GroupDetailViewProps> = ({
  group,
  targetTabId,
  oktaOrigin,
  onNavigateToRule,
  initialPane,
  initialMemberFilter,
  sectionArrival,
  isActive = true,
  onExportGroup,
  onCompareGroups,
}) => {
  const { activeTab, setActiveTab, pendingMemberFilter, filterMembersBy, openInsights } =
    useGroupDetailPane({ group, oktaOrigin, initialPane, initialMemberFilter, isActive });

  const source = useGroupSource(targetTabId ?? undefined);
  const references = useGroupRuleReferences(group.id, targetTabId ?? undefined, isActive);
  const accessGrants = useGroupAccessGrants(group.id, targetTabId ?? undefined, isActive);

  const resolveRuleGroupName = useRuleGroupNames({
    feedingRules: source.feedingRules,
    referencingRules: references.rules,
    targetTabId,
    oktaOrigin,
    isActive,
  });
  // `resummarize` keeps the membership-source meter honest after a write: the
  // cache invalidation fixes the *next* read, but the meter is React state and
  // would otherwise show pre-mutation counts for as long as the view stayed open.
  /*
    One client for the rung, and one result channel for it. Every hook below
    that writes is handed this instance rather than mounting its own: a second
    would be a second `wrapOperation` island, and the ActivityBar's one cancel
    control could then target the wrong operation.

    `useOktaApi` accepts a single `onResult`, so the bus is what lets more than
    one surface hear results without a second client. Its `onResult` identity
    never changes, which is what keeps every operation the facade memoises
    stable across renders.

    `oktaOrigin` lets the operations that read the org snapshot do so instead of
    re-walking — it changes cost, never an answer.
  */
  const results = useOperationResultBus();
  const api = useOktaApi({
    targetTabId: targetTabId ?? null,
    oktaOrigin: oktaOrigin ?? null,
    onResult: results.onResult,
  });

  const membersSection = useGroupMembersSection(
    group,
    api,
    source.memberStatus,
    source.resummarize,
  );

  // The opt-in MFA-coverage scan, shared by the Insights coverage card and the
  // Members explorer — one scan, one cache entry, whichever tab triggers it.
  // Scoped to the roster the Members gate loads rather than fetching its own;
  // `[]` before that roster exists is inert, since neither surface wires a
  // trigger until it has loaded. Owned here so the two tabs cannot each start
  // their own.
  const mfaScan = useMemberMfaScan({
    groupId: group.id,
    members: membersSection.members ?? [],
    targetTabId: targetTabId ?? undefined,
  });

  // The action bar's bulk cleanup. The count is derived from the already-loaded
  // roster — no extra read — and stays `undefined` until the gated member
  // analysis lands, which keeps the verb absent rather than claiming an unpaid-for
  // count.
  const deprovisionedCount = useMemo(
    () => membersSection.members?.filter((user) => user.status === 'DEPROVISIONED').length,
    [membersSection.members],
  );
  // Re-walk rather than filter locally: the run stops at the first 403, so only
  // Okta knows who is actually left. The MFA scan is keyed to a roster that just
  // changed, so it goes with it.
  const onCleanupDone = useCallback(() => {
    invalidate(cacheKeys.mfaScan(group.id));
    source.analyzeMembers();
  }, [group.id, source]);

  useGroupRungRefresh({ group, source, references, accessGrants, isActive });
  // The bulk cleanup runs on the shared write flow: measure, confirm, running,
  // outcome — its own `VerbRunner` below, driven by the rung's one client.
  const removeDeprovisioned = useRemoveDeprovisioned({
    group,
    api,
    oktaOrigin,
    onDone: onCleanupDone,
  });

  const { getMembershipRuleProof } = api;
  const { proveMemberSource, memberCohort } = useGroupMemberExplorer({
    group,
    getMembershipRuleProof,
    targetTabId,
    source,
    membersSection,
    mfaScan,
    pendingMemberFilter,
  });

  /*
    The strip's filter-scoped bulk profile write. `enabled` is the whole absence
    rule: the Members pane is the one on screen, the gated roster read has
    landed, and a tab is connected. Anything else leaves the count `undefined`,
    which omits the descriptor rather than greying it.
  */
  const cohortVerb = useGroupCohortVerb({
    cohort: memberCohort.sorted,
    api,
    oktaOrigin,
    enabled: activeTab === 'members' && membersSection.members !== null && targetTabId !== null,
  });

  /*
    The strip's selection bar: the rows ticked in this group's Members list, and
    Set attribute / Remove from this group over exactly those, on the shared
    write flow. Shown only while the Members pane is on screen with a tab
    connected; a run's outcome re-reads the roster rather than filtering it.
  */
  const selectionActions = useGroupSelectionActions({
    group,
    api,
    oktaOrigin,
    roster: membersSection.members,
    enabled: activeTab === 'members' && targetTabId !== null,
    onDone: onCleanupDone,
  });

  const addMemberFlow = useGroupAddMemberFlow({
    group,
    api,
    oktaOrigin,
    targetTabId,
    membersSection,
    isActive,
  });
  const { pasteAdd, openAddMemberModal } = addMemberFlow;

  // The strip's disclosure tier: a hand-off to the Rules tab's builder, seeded with
  // this group as the new rule's target. The builder confirms the create.
  const createFeedingRule = useFeedingRuleHandoff({
    groupId: group.id,
    isActive,
    refreshRules: source.refreshRules,
  });

  // Compare with another group: a picker supplies the second operand, then the tab
  // pushes the comparison rung the Groups list's multi-select opens. This rung owns
  // no second implementation of overlap analysis.
  const comparison = useGroupComparison({
    group,
    targetTabId,
    enabled: isActive,
    onConfirm: (other) => onCompareGroups([group, other]),
  });

  const mfaCoverageLanding = useGroupRungLoads({
    group,
    source,
    membersSection,
    mfaScan,
    initialPane,
    sectionArrival,
    activeTab,
    openInsights,
    targetTabId,
    isActive,
  });

  // A subject chosen ad hoc for this group — fetched whole, dropped on a group
  // change; the feeding rules are the rung's own.
  const userCheck = useGroupUserCheck({
    group,
    feedingRules: source.feedingRules,
    rulesStatus: source.rulesStatus,
    targetTabId,
    enabled: isActive,
  });

  return (
    // A fragment: the Add-member modal below is a page-level overlay, mounted
    // once and controlled by `addMember.isOpen` rather than sitting inside the
    // stack's vertical rhythm.
    <>
      <div className="space-y-(--sp-rung)" data-testid="group-detail-view">
        <GroupActionBar
          group={group}
          targetTabId={targetTabId}
          onExportGroup={onExportGroup}
          onAddMember={openAddMemberModal}
          onCompare={comparison.openPicker}
          onWhyNotMember={userCheck.openPicker}
          deprovisionedCount={deprovisionedCount}
          onRemoveDeprovisioned={removeDeprovisioned.start}
          filteredMemberCount={cohortVerb.count}
          onSetProfileAttribute={cohortVerb.start}
          onCreateFeedingRule={createFeedingRule}
          selection={{
            active: selectionActions.active,
            count: selectionActions.here.length,
            elsewhere: selectionActions.elsewhere,
            onClear: selectionActions.untickHere,
            onSetAttribute: selectionActions.setAttribute,
            onRemove: selectionActions.remove,
          }}
        />

        {/* Between the strip and the tabs: the panes are conditionally rendered,
            so a pane-local mount would die on a tab switch. */}
        {userCheck.subject.status !== 'idle' && (
          <GroupUserCheckSection
            subject={userCheck.subject}
            check={userCheck.check}
            groupName={group.name}
            resolveGroupName={resolveRuleGroupName}
            onClear={userCheck.clear}
            onRetry={userCheck.retry}
          />
        )}

        <GroupDetailViewBody
          group={group}
          targetTabId={targetTabId}
          oktaOrigin={oktaOrigin}
          isActive={isActive}
          onNavigateToRule={onNavigateToRule}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          source={source}
          references={references}
          accessGrants={accessGrants}
          membersSection={membersSection}
          mfaScan={mfaScan}
          memberCohort={memberCohort}
          proveMemberSource={proveMemberSource}
          resolveRuleGroupName={resolveRuleGroupName}
          filterMembersBy={filterMembersBy}
          openInsights={openInsights}
          mfaCoverageLanding={mfaCoverageLanding}
        />
      </div>

      <GroupDetailViewOverlays
        group={group}
        targetTabId={targetTabId}
        addMemberFlow={addMemberFlow}
        comparison={comparison}
        cohortVerb={cohortVerb}
        selectionActions={selectionActions}
        pasteAdd={pasteAdd}
        removeDeprovisioned={removeDeprovisioned}
        userCheck={userCheck}
      />
    </>
  );
};

export default GroupDetailView;
