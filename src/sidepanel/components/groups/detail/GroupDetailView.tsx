/**
 * @module sidepanel/components/groups/detail/GroupDetailView
 * @description The Group Detail view pushed onto the Groups tab's view stack:
 * where a group's members come from, and what depends on it.
 *
 * A `Tabs` shell splits the body into five panes, none gated behind another —
 * Overview ({@link GroupOverviewPane}), Members ({@link GroupMembersSection}),
 * Access ({@link GroupAccessSection} + {@link GroupPushSection}), Rules
 * ({@link GroupRulesSection}) and Health ({@link GroupInsightsPane}).
 * `activeTab` is page-local state, not sub-navigation.
 *
 * Rendered as a **sibling** of the hidden, still-mounted groups list, so the
 * list's filters, selection, loaded window and row expansion survive the round
 * trip ({@link sidepanel/hooks/useViewStack.useViewStack}).
 *
 * This is the container half: it owns the read-only loads (`useGroupSource`,
 * `useGroupRuleReferences`, `useGroupAccessGrants`, `useMemberMfaScan`) and
 * hands their state to pure sections. It also owns the mutating surfaces —
 * export, add member, the More tier's bulk deprovisioned cleanup, its
 * filter-scoped bulk profile write, and per-member add/remove. *Create feeding
 * rule* hands off to the Rules tab's builder ({@link useFeedingRuleHandoff}).
 *
 * It owns the Members pane's {@link useMemberCohort} rather than letting the
 * explorer hold it, because the strip above the tabs offers a verb scoped to
 * exactly what that pane's filters selected, and a strip cannot read state held
 * inside the pane below it.
 *
 * The rung's own `useOktaApi` client is the one this view mounts itself. It is
 * handed to every hook that writes through a tracked operation — the members
 * section's remove, the bulk cleanup, the cohort verb. A second client for such
 * a write would be a second `wrapOperation` island, and the ActivityBar's one
 * cancel control could then target the wrong operation. One client takes one
 * `onResult`, so operation messages are fanned out through
 * {@link sidepanel/hooks/useOperationResultBus.useOperationResultBus}.
 *
 * That invariant governs those operation paths only. It does **not** mean the
 * rung runs on one client. Four hooks mounted here each call `useOktaApi`
 * themselves, and none of them runs a `runOperation` task, so none is an
 * operation island the ActivityBar could mis-target:
 *
 * - `useGroupSource` — the feeding-rules read and the member walk, both
 *   cache-backed plain reads. It passes no `onResult`; its outcome is its own
 *   `rulesStatus`/`memberStatus`/`rulesError`/`memberError`.
 * - `useGroupRuleReferences` — one org-wide rules listing through
 *   `ensureGroupRulesLoaded`, read-only, reported through its own `status`.
 * - `useGroupAccessGrants` — the app-assignment and admin-role reads through
 *   `makeApiRequest`, read-only, each axis with its own status.
 * - `useAddGroupMember` — a single `PUT` through `makeApiRequest`, not a
 *   `runOperation` task; a failure reaches the caller's own `onResult`, not the
 *   operation result bus.
 *
 * None of those four files states why it holds its own client; the exemption is
 * a lifecycle one, and moving them onto the rung's client is `D-154b`.
 *
 * Four more hooks reached from this view also mount a client of their own, each
 * read in its own file. One is an operation path, so the invariant above does not
 * hold for it: `useMemberMfaScan` runs `scanGroupMfa` as a `runOperation` on its
 * own client and drives the activity bar itself — a second operation island beside
 * the rung's. The other three are reads: `useGroupNameResolver` (`getGroupById`,
 * with its own `oktaOrigin`), `useGroupComparison` (holds none itself; it delegates
 * to `useGroupLiveSearch`, which mounts one and states no reason for it) and
 * `useDebouncedUserSearch` (`makeApiRequest`, reached here through
 * `useAddGroupMember`'s search).
 *
 * There is one `useAddGroupMember` instance, held here; it routes its `onAdded`
 * through `membersSection.onMemberAdded`, so the cache-write and `resummarize`
 * logic exists once.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import GroupOverviewPane from './GroupOverviewPane';
import GroupMembersSection from './GroupMembersSection';
import GroupAccessSection from './GroupAccessSection';
import GroupRulesSection from './GroupRulesSection';
import GroupPushSection from './GroupPushSection';
import GroupInsightsPane from './GroupInsightsPane';
import type { MemberFilter } from '../../members/memberAnalytics';
import { useMemberCohort } from '../../members/useMemberCohort';
import { toMemberSourceContext } from '../../members/memberSourceContext';
import VerbRunner from '../../selection/run/VerbRunner';
import { useGroupCohortVerb } from './useGroupCohortVerb';
import GroupActionBar from './GroupActionBar';
import GroupUserCheckSection from './GroupUserCheckSection';
import UserPickerModal from '../../qualification/UserPickerModal';
import { useGroupUserCheck } from '../../../hooks/useGroupUserCheck';
import AddGroupMemberModal from './AddGroupMemberModal';
import CompareGroupModal from './CompareGroupModal';
import GroupComparisonModal from '../GroupComparisonModal';
import { Tabs, type TabItem } from '../../shared';
import { useGroupSource } from '../../../hooks/useGroupSource';
import { useOktaApi } from '../../../hooks/useOktaApi';
import { useOperationResultBus } from '../../../hooks/useOperationResultBus';
import { useOwedLoad } from '../../../hooks/useOwedLoad';
import { useGroupRuleReferences } from '../../../hooks/useGroupRuleReferences';
import { useGroupNameResolver } from '../../../hooks/useGroupNameResolver';
import { extractReferencedGroupIds } from '../../../../shared/rules/groupRuleIndex';
import { useGroupAccessGrants } from '../../../hooks/useGroupAccessGrants';
import { useGroupComparison } from '../../../hooks/useGroupComparison';
import { useMemberMfaScan } from '../../../hooks/useMemberMfaScan';
import { useGroupMembersSection } from './useGroupMembersSection';
import { useRemoveDeprovisioned } from './useRemoveDeprovisioned';
import { useAddGroupMember } from '../../../hooks/useAddGroupMember';
import { useFeedingRuleHandoff } from './useFeedingRuleHandoff';
import { useWorkingSetEntry } from '../../../hooks/useWorkingSetEntry';
import { useRefreshSubject } from '../../../hooks/useRefreshSubject';
import { invalidate } from '../../../cache/entityCache';
import { cacheKeys } from '../../../cache/keys';
import { invalidateGroupDetail } from '../../../cache/rungInvalidation';
import { OKTA_PAGE_SIZE } from '../../../../shared/utils/oktaPagination';
import type { GroupSummary } from '../../../../shared/types';
import type { GroupDetailTab } from './groupDetailTab';

/**
 * The auto-load/manual-gate boundary for the Members roster: 5 pages of the
 * group-members walk. A group at or under this auto-populates on open; a larger
 * one keeps the explicit Analyze button, since its walk exceeds the 1–5 request
 * budget the rest of the page loads within.
 */
const AUTO_LOAD_MEMBER_CAP = OKTA_PAGE_SIZE * 5;

/** Tab strip for the body — every pane one tap away, none gated behind another. */
const GROUP_DETAIL_TABS: TabItem[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'members', label: 'Members' },
  { key: 'access', label: 'Access' },
  { key: 'rules', label: 'Rules' },
  { key: 'insights', label: 'Insights' },
];

/** Props for {@link GroupDetailView}. */
interface GroupDetailViewProps {
  /** The group to explain. Re-opens the loads when its identity changes. */
  group: GroupSummary;
  /** Connected Okta tab id; reads are disabled and the gate button greys out when null. */
  targetTabId: number | null;
  /**
   * Okta org origin, from the connected tab. Every "View in Okta" affordance on
   * this page is built from it plus a validated entity id; without it the links
   * are absent rather than broken.
   */
  oktaOrigin?: string | null;
  /** Deep-links a rule in the Rules tab (from either rule list, or a contribution). */
  onNavigateToRule?: (ruleId: string) => void;
  /**
   * Which pane the caller asked to land on; omitted by a plain drill-in, which
   * opens on `'overview'`.
   *
   * `'members'` additionally runs the gated member-source analysis once per
   * group. No other pane reads anything — `'insights'` leaves its MFA scan
   * armed and un-run, since that walk is per-member and nothing may spend it
   * unasked.
   */
  initialPane?: GroupDetailTab;
  /**
   * With {@link GroupDetailViewProps.initialPane} `'members'`, a filter the
   * Members pane arrives with — the same seam the Insights → Members jump uses,
   * so a forwarded answer and an in-page jump land identically.
   */
  initialMemberFilter?: MemberFilter;
  /**
   * Whether the Groups tab is the visible top-level tab. The view stays mounted
   * while another tab is selected, so its two read-only loads are deferred rather
   * than issued from a hidden tab. Defaults to `true`.
   */
  isActive?: boolean;
  /**
   * Opens the Export tab pre-scoped to this group's members. Omitting it omits
   * the action from {@link GroupActionBar} entirely rather than shipping it
   * disabled.
   */
  onExportGroup?: (groupId: string, groupName: string) => void;
}

/**
 * Detail view for one group: a landing Overview of verdict tiles, membership
 * source and a member roster with add/remove (Members tab), what membership
 * grants plus app push (Access tab), the two rule relationships (Rules tab),
 * and attribute health, a gated MFA scan, and the group's own reference facts
 * (Insights tab). Its identity is the header's job. Export and membership
 * writes (the action bar's Add-member modal, and per-member add/remove) are
 * its only mutations; everything else here still just reads — including the
 * group comparison, which reuses the Groups list's `GroupComparisonModal`
 * behind a picker for the second operand ({@link useGroupComparison}).
 */
const GroupDetailView: React.FC<GroupDetailViewProps> = ({
  group,
  targetTabId,
  oktaOrigin,
  onNavigateToRule,
  initialPane,
  initialMemberFilter,
  isActive = true,
  onExportGroup,
}) => {
  // The initializer runs once, so a later `initialPane` change does not
  // retroactively move a reader who is already looking at a tab.
  const [activeTab, setActiveTab] = useState<GroupDetailTab>(initialPane ?? 'overview');

  /*
    The Insights → Members jump: picking an attribute row switches pane and
    arrives with the filter applied. Held here because this is the only place
    that owns both panes.

    Identified by **object reference**, not by value: `useMemberFilters` applies
    a new reference once and forgets it, so re-picking the same dimension and
    value is a fresh request rather than a no-op. Not `initialFilters` — the
    explorer stays mounted, so an initial value would be read once and silently
    dropped.
  */
  const [pendingMemberFilter, setPendingMemberFilter] = useState<MemberFilter | null>(
    initialPane === 'members' ? (initialMemberFilter ?? null) : null,
  );

  const filterMembersBy = useCallback((filter: MemberFilter) => {
    setPendingMemberFilter(filter);
    setActiveTab('members');
  }, []);

  const openInsights = useCallback(() => setActiveTab('insights'), []);

  // Here rather than in the navigation machinery: this rung is the only surface
  // that knows kind, id, name and open pane at once. Gated on `isActive` so a
  // rung hidden behind another top-level tab does not keep re-asserting itself
  // as the most recent thing the reader looked at.
  useWorkingSetEntry({
    origin: oktaOrigin,
    kind: 'group',
    id: group.id,
    name: group.name,
    pane: GROUP_DETAIL_TABS.find((tab) => tab.key === activeTab)?.label,
    enabled: isActive,
  });

  const source = useGroupSource(targetTabId ?? undefined);
  const references = useGroupRuleReferences(group.id, targetTabId ?? undefined, isActive);
  const accessGrants = useGroupAccessGrants(group.id, targetTabId ?? undefined, isActive);

  /*
    Names for the group ids inside the rule conditions this rung prints. Rules
    reaching this view are formatted by `formatRuleForDisplay`, which never
    populates `allGroupNamesMap`, so without this resolver every referenced
    group reads as a raw id.
  */
  const rulesOnScreen = useMemo(
    () => [...source.feedingRules, ...references.rules],
    [source.feedingRules, references.rules],
  );
  const { resolveGroupName: resolveRuleGroupName, request: requestGroupNames } =
    useGroupNameResolver({ targetTabId, oktaOrigin, enabled: isActive });

  const referencedGroupIds = useMemo(
    () => [
      ...new Set(
        rulesOnScreen.flatMap((rule) =>
          extractReferencedGroupIds(rule.conditionExpression || rule.condition),
        ),
      ),
    ],
    [rulesOnScreen],
  );

  useEffect(() => {
    if (referencedGroupIds.length > 0) requestGroupNames(referencedGroupIds);
  }, [referencedGroupIds, requestGroupNames]);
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

  /*
    The app-level refresh control: drop the group's cache entries
    (`invalidateGroupDetail` holds the exact key set), then re-run every load the
    rung performs on open.

    The member walk is re-run conditionally. It is the only expensive read here,
    and re-walking it unasked would spend exactly the budget
    `AUTO_LOAD_MEMBER_CAP`'s gate exists to withhold. `memberStatus === 'idle'`
    is precisely "never paid for".
  */
  const membersLoaded = source.memberStatus !== 'idle';
  const refreshRung = useCallback(() => {
    invalidateGroupDetail(group.id);
    source.refreshRules();
    references.reload();
    accessGrants.reload();
    if (membersLoaded) source.analyzeMembers();
  }, [group.id, source, references, accessGrants, membersLoaded]);

  // Named by the group, not deictically: the chrome band describes the live Okta
  // tab, which may be on a different entity, so "Refresh this group" would be
  // ambiguous. The name reaches the tooltip and accessible name only.
  useRefreshSubject(group.name, refreshRung, isActive);
  // The bulk cleanup reports its outcomes only through `onResult`, so it reads
  // them off the rung's channel — subscribing for the length of its own run, so
  // another operation's failure is never shown as this verb's.
  const removeDeprovisioned = useRemoveDeprovisioned({
    groupId: group.id,
    api,
    subscribeToResults: results.subscribe,
    onDone: onCleanupDone,
  });

  // The Members tab's per-row membership proof: one call about one membership,
  // behind a click on an already-open row — nothing is issued on mount. Most
  // rows never offer it, because the roster read already carries Okta's own
  // attribution via `expand=group-rules`.
  const { getMembershipRuleProof, compareGroups } = api;
  const proveMemberSource = useMemo(
    () =>
      targetTabId !== null
        ? (userId: string) => getMembershipRuleProof(group.id, userId)
        : undefined,
    [targetTabId, group.id, getMembershipRuleProof],
  );

  /*
    The Members pane's search, facets and sort — owned here so the strip can see
    what the reader narrowed to. The explorer renders this rather than deriving
    its own.
  */
  const memberSource = useMemo(
    () => toMemberSourceContext(source.breakdown, source.memberSourceIndex),
    [source.breakdown, source.memberSourceIndex],
  );
  const memberCohort = useMemberCohort({
    members: membersSection.members,
    mfaResults: mfaScan.mfaResults,
    memberSource,
    pendingFilter: pendingMemberFilter,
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

  // The action bar's Add-member modal — the rung's one `useAddGroupMember`
  // instance. `onAdded` routes through `membersSection.onMemberAdded` so the
  // roster, the cache entry and the source meter all move together.
  const [addMemberError, setAddMemberError] = useState<string | null>(null);
  const addMember = useAddGroupMember({
    targetTabId,
    group,
    members: membersSection.members,
    onResult: (result) => setAddMemberError(result.text),
    onAdded: membersSection.onMemberAdded,
    enabled: isActive,
  });
  const openAddMemberModal = (): void => {
    setAddMemberError(null);
    addMember.openModal();
  };
  const closeAddMemberModal = (): void => {
    setAddMemberError(null);
    addMember.closeModal();
  };

  // The strip's disclosure tier: a hand-off to the Rules tab's builder, seeded with
  // this group as the new rule's target. The builder confirms the create.
  const createFeedingRule = useFeedingRuleHandoff({
    groupId: group.id,
    isActive,
    refreshRules: source.refreshRules,
  });

  // Compare with another group: a picker supplies the second operand, then the
  // same `GroupComparisonModal` the Groups list opens from a multi-select. This
  // rung owns no second implementation of overlap analysis.
  const comparison = useGroupComparison({ group, targetTabId, enabled: isActive });

  // Runs once per group. While the Groups tab is hidden the open is *owed*
  // rather than run: it reaches Okta, and re-running it on every return to the
  // tab would discard a member analysis the admin already paid for.
  const { open, analyzeMembers } = source;
  useOwedLoad(group.id, isActive, () => {
    open(group);
  });

  // Waits for `open` to land (`analyzeMembers` no-ops until the hook holds the
  // group) and latches on the id so it fires once. Fires whenever the roster is
  // cheap enough to auto-load, not just when a caller named the Members pane.
  // Not gated on `isActive` directly: `openedGroupId` is only truthy once
  // `open()` has run, and that owed-load already carries the gate.
  const openedGroupId = source.group?.id;
  // An unread count (`null`) is not known to fit the budget, so it never auto-loads.
  const withinAutoLoadBudget =
    group.memberCount !== null && group.memberCount <= AUTO_LOAD_MEMBER_CAP;
  const shouldAnalyze = initialPane === 'members' || withinAutoLoadBudget;
  useOwedLoad(group.id, shouldAnalyze && openedGroupId === group.id, () => {
    analyzeMembers();
  });

  // A subject chosen ad hoc for this group — fetched whole, dropped on a group
  // change; the feeding rules are the rung's own (ADR-0010).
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
          onRemoveDeprovisioned={removeDeprovisioned.run}
          isRemoving={removeDeprovisioned.isRemoving}
          removeError={removeDeprovisioned.error}
          filteredMemberCount={cohortVerb.count}
          onSetProfileAttribute={cohortVerb.start}
          onCreateFeedingRule={createFeedingRule}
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
          />
        )}

        <div>
          <Tabs
            tabs={GROUP_DETAIL_TABS}
            activeKey={activeTab}
            onChange={(key) => setActiveTab(key as GroupDetailTab)}
            variant="underline"
            ariaLabel="Group detail sections"
          />

          <div className="mt-(--sp-rung)">
            {activeTab === 'overview' && (
              <GroupOverviewPane
                group={group}
                breakdown={source.breakdown}
                memberStatus={source.memberStatus}
                feedingRulesCount={source.feedingRules.length}
                rulesStatus={source.rulesStatus}
                appsCount={accessGrants.apps.length}
                appsStatus={accessGrants.appsStatus}
                rolesCount={accessGrants.roles.length}
                rolesStatus={accessGrants.rolesStatus}
                referencingRulesCount={references.rules.length}
                referencingStatus={references.status}
                onNavigate={setActiveTab}
              />
            )}

            {activeTab === 'members' && (
              <div role="tabpanel" aria-label="Members">
                <GroupMembersSection
                  oktaOrigin={oktaOrigin}
                  groupType={group.type}
                  memberCount={group.memberCount}
                  members={membersSection.members}
                  provisional={source.provisionalRoster}
                  status={source.memberStatus}
                  error={source.memberError}
                  onAnalyze={source.analyzeMembers}
                  canAnalyze={targetTabId !== null}
                  breakdown={source.breakdown}
                  memberSourceIndex={source.memberSourceIndex}
                  onNavigateToRule={onNavigateToRule}
                  onProveMemberSource={proveMemberSource}
                  mfaResults={mfaScan.mfaResults}
                  scanStatus={mfaScan.scanStatus}
                  onRunScan={mfaScan.runScan}
                  onRequestConfirm={mfaScan.requestConfirm}
                  onCancelConfirm={mfaScan.cancelConfirm}
                  removeTarget={membersSection.removeTarget}
                  onRequestRemove={membersSection.requestRemove}
                  onCancelRemove={membersSection.cancelRemove}
                  onConfirmRemove={membersSection.confirmRemove}
                  removeStatus={membersSection.removeStatus}
                  removeError={membersSection.removeError}
                  onOpenInsights={openInsights}
                  cohort={memberCohort}
                />
              </div>
            )}

            {activeTab === 'access' && (
              <div className="space-y-(--sp-rung)" role="tabpanel" aria-label="Access">
                <GroupAccessSection
                  oktaOrigin={oktaOrigin}
                  apps={accessGrants.apps}
                  appsStatus={accessGrants.appsStatus}
                  appsError={accessGrants.appsError}
                  roles={accessGrants.roles}
                  rolesStatus={accessGrants.rolesStatus}
                  pushMappings={group.pushMappings}
                />

                <GroupPushSection mappings={group.pushMappings} />
              </div>
            )}

            {activeTab === 'rules' && (
              <div role="tabpanel" aria-label="Rules">
                <GroupRulesSection
                  assigningRules={source.feedingRules}
                  assigningStatus={source.rulesStatus}
                  assigningError={source.rulesError}
                  referencingRules={references.rules}
                  referencingStatus={references.status}
                  referencingError={references.error}
                  onNavigateToRule={onNavigateToRule}
                  resolveGroupName={resolveRuleGroupName}
                />
              </div>
            )}

            {activeTab === 'insights' && (
              <div role="tabpanel" aria-label="Insights">
                <GroupInsightsPane
                  onFilterMembers={filterMembersBy}
                  groupId={group.id}
                  memberCount={group.memberCount}
                  members={membersSection.members}
                  memberStatus={source.memberStatus}
                  error={source.memberError}
                  onAnalyzeMembers={source.analyzeMembers}
                  canAnalyze={targetTabId !== null}
                  feedingRules={source.feedingRules}
                  onNavigateToRule={onNavigateToRule}
                  mfaResults={mfaScan.mfaResults}
                  scanStatus={mfaScan.scanStatus}
                  onRunScan={mfaScan.runScan}
                  onRequestConfirm={mfaScan.requestConfirm}
                  onCancelConfirm={mfaScan.cancelConfirm}
                  description={group.description}
                  created={group.created}
                  lastUpdated={group.lastUpdated}
                  lastMembershipUpdated={group.lastMembershipUpdated}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <AddGroupMemberModal
        isOpen={addMember.isOpen}
        groupName={group.name}
        addQuery={addMember.addQuery}
        onAddQueryChange={addMember.setAddQuery}
        addResults={addMember.addResults}
        isSearchingToAdd={addMember.isSearchingToAdd}
        addSearchError={addMember.addSearchError}
        selectedUser={addMember.selectedUser}
        onSelectUser={addMember.selectUser}
        onClearSelectedUser={addMember.clearSelectedUser}
        isAddingMember={addMember.isAddingMember}
        onClose={closeAddMemberModal}
        onConfirm={addMember.confirmAddMember}
        addMemberError={addMemberError}
      />

      <CompareGroupModal
        isOpen={comparison.isPicking}
        group={group}
        query={comparison.query}
        onQueryChange={comparison.setQuery}
        results={comparison.results}
        isSearching={comparison.isSearching}
        searchError={comparison.searchError}
        selected={comparison.selected}
        onSelect={comparison.select}
        onClearSelected={comparison.clearSelected}
        canSearch={targetTabId !== null}
        onClose={comparison.closePicker}
        onConfirm={comparison.confirm}
      />

      {/* The run surface for the strip's filter-scoped verb. Returns `null`
          while idle, and is a page-level overlay for the same reason the
          Add-member modal is. */}
      <VerbRunner run={cohortVerb.run} basket={cohortVerb.basket} />

      <UserPickerModal
        picker={userCheck.picker}
        title="Check membership"
        hint="Reads the user and their groups — two requests, writes nothing."
      />

      <GroupComparisonModal
        isOpen={comparison.comparedWith !== null}
        onClose={comparison.closeComparison}
        groups={comparison.comparedWith ? [group, comparison.comparedWith] : []}
        compareGroups={compareGroups}
        memberCache={comparison.memberCache}
      />
    </>
  );
};

export default GroupDetailView;
