/**
 * @module sidepanel/components/groups/detail/GroupDetailView
 * @description The Group Detail view pushed onto the Groups tab's view stack:
 * where a group's members come from, and what depends on it.
 *
 * A `Tabs` shell splits the body into four panes, none gated behind another —
 * Members ({@link GroupMembersSection}), the one a group lands on, Access
 * ({@link GroupAccessSection} + {@link GroupPushSection}), Rules
 * ({@link GroupRulesSection}) and Insights ({@link GroupInsightsPane}).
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
 *   `rulesStatus`/`memberStatus`/`rulesFailure`/`memberFailure`.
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
import GroupMembersSection from './GroupMembersSection';
import GroupAccessSection from './GroupAccessSection';
import GroupRulesSection from './GroupRulesSection';
import GroupPushSection from './GroupPushSection';
import GroupInsightsPane from './GroupInsightsPane';
import {
  useInsightsSectionArrival,
  type InsightsSectionArrival,
} from './useInsightsSectionArrival';
import type { MemberFilter } from '../../members/memberAnalytics';
import { useMemberCohort } from '../../members/useMemberCohort';
import { toMemberSourceContext } from '../../members/memberSourceContext';
import VerbRunner from '../../selection/run/VerbRunner';
import { EMPTY_BASKET } from '../../../selection/selectionStore';
import { useGroupCohortVerb } from './useGroupCohortVerb';
import { useGroupPasteAdd } from './useGroupPasteAdd';
import { useGroupSelectionActions } from './useGroupSelectionActions';
import { useBulkTargetList } from '../../../hooks/useBulkTargetList';
import GroupActionBar from './GroupActionBar';
import GroupUserCheckSection from './GroupUserCheckSection';
import UserPickerModal from '../../qualification/UserPickerModal';
import { useGroupUserCheck } from '../../../hooks/useGroupUserCheck';
import AddGroupMemberModal from './AddGroupMemberModal';
import CompareGroupModal from './CompareGroupModal';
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
import { useReloadAfterSignIn } from '../../../hooks/useReloadAfterSignIn';
import { invalidate } from '../../../cache/entityCache';
import { cacheKeys } from '../../../cache/keys';
import { invalidateGroupDetail } from '../../../cache/rungInvalidation';
import type { ReadFailure } from '../../../../shared/readFailure';
import type { GroupSummary } from '../../../../shared/types';
import type { GroupDetailTab } from './groupDetailTab';
import EntityActivitySection from '../../entityActivity/EntityActivitySection';
import GroupFlowPicture from '../../entityActivity/groupFlow/GroupFlowPicture';
import { AUTO_LOAD_MEMBER_CAP } from './memberLoadBudget';

/** Tab strip for the body — every pane one tap away, none gated behind another. */
const GROUP_DETAIL_TABS: TabItem[] = [
  { key: 'members', label: 'Members' },
  { key: 'access', label: 'Access' },
  { key: 'rules', label: 'Rules' },
  { key: 'insights', label: 'Insights' },
  // No count: the System Log has no total until a window is read to its end.
  { key: 'activity', label: 'Activity' },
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
   * opens on `'members'`.
   *
   * Naming `'members'` additionally runs the gated member-source analysis once
   * per group, even over the auto-load budget; a plain drill-in loads the
   * roster only within it. No other pane reads anything — `'insights'` leaves its MFA scan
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
   * An arrival at one Insights section — today MFA coverage: the pane opens
   * there, the section opens and scrolls into view, and once the roster the
   * rung auto-loads is in hand the scan's confirm is showing. The roster is
   * never read beyond `AUTO_LOAD_MEMBER_CAP`, and the scan never runs.
   *
   * Identified by **object reference**: each navigation hands a fresh object,
   * spent on first sight, so re-navigating with the same destination lands
   * again — including on the rung already open.
   */
  sectionArrival?: InsightsSectionArrival | null;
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
  /**
   * Push the comparison rung for these groups — this one and the one its picker
   * chose. The tab owns the rung (ADR-0024); this view only names the operands.
   */
  onCompareGroups: (groups: GroupSummary[]) => void;
}

/**
 * Detail view for one group: membership source and a member roster with
 * add/remove (Members tab, where it lands), what membership
 * grants plus app push (Access tab), the two rule relationships (Rules tab),
 * and attribute health, a gated MFA scan, and the group's own reference facts
 * (Insights tab). Its identity is the header's job. Export and membership
 * writes (the action bar's Add-member modal, and per-member add/remove) are
 * its only mutations; everything else here still just reads — including the
 * group comparison: a picker names the second operand ({@link useGroupComparison})
 * and the tab pushes the same comparison rung the list's Compare does.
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
  // The initializer runs once, so a later `initialPane` change does not
  // retroactively move a reader who is already looking at a tab.
  const [activeTab, setActiveTab] = useState<GroupDetailTab>(initialPane ?? 'members');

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
  // Reads the 401 interrupted reload once when the session is back (ADR-0028).
  useReloadAfterSignIn(source.rulesFailure, source.refreshRules, isActive);
  useReloadAfterSignIn(source.memberFailure, source.analyzeMembers, isActive);
  // The bulk cleanup runs on the shared write flow: measure, confirm, running,
  // outcome — its own `VerbRunner` below, driven by the rung's one client.
  const removeDeprovisioned = useRemoveDeprovisioned({
    group,
    api,
    oktaOrigin,
    onDone: onCleanupDone,
  });

  // The Members tab's per-row membership proof: one call about one membership,
  // behind a click on an already-open row — nothing is issued on mount. Most
  // rows never offer it, because the roster read already carries Okta's own
  // attribution via `expand=group-rules`.
  const { getMembershipRuleProof } = api;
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

  // The action bar's Add-member modal — the rung's one `useAddGroupMember`
  // instance. `onAdded` routes through `membersSection.onMemberAdded` so the
  // roster, the cache entry and the source meter all move together.
  const [addMemberFailure, setAddMemberFailure] = useState<ReadFailure | null>(null);
  const addMember = useAddGroupMember({
    targetTabId,
    group,
    members: membersSection.members,
    onFailure: setAddMemberFailure,
    onAdded: membersSection.onMemberAdded,
    enabled: isActive,
  });
  /*
    The Add dialog's second mode: a pasted list, looked up through the rung's one
    client and added through the house run flow over a basket of this group and
    the resolved people. "Already in the group" is stated only once the roster
    has loaded.
  */
  const memberIds = useMemo(
    () => (membersSection.members ? new Set(membersSection.members.map((m) => m.id)) : null),
    [membersSection.members],
  );
  const pastedList = useBulkTargetList({ api, memberIds });
  const pasteAdd = useGroupPasteAdd({
    group,
    api,
    oktaOrigin,
    onMembersAdded: membersSection.onMembersAdded,
  });

  const openAddMemberModal = (): void => {
    setAddMemberFailure(null);
    addMember.openModal();
  };
  const closeAddMemberModal = (): void => {
    setAddMemberFailure(null);
    pastedList.reset();
    addMember.closeModal();
  };
  const addPastedMembers = (): void => {
    const people = pastedList.users;
    closeAddMemberModal();
    pasteAdd.start(people);
  };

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

  // A link that names an Insights section lands on it: open, in view, and — once
  // the auto-load above has the roster — the scan's confirm showing. It loads
  // nothing itself, so a group over the cap lands on "Load members".
  const mfaCoverageLanding = useInsightsSectionArrival({
    arrival: sectionArrival,
    groupId: group.id,
    isActive,
    insightsShown: activeTab === 'insights',
    showInsights: openInsights,
    memberStatus: source.memberStatus,
    rosterSize: membersSection.members?.length ?? null,
    rosterAutoLoads: withinAutoLoadBudget && targetTabId !== null,
    scanStatus: mfaScan.scanStatus,
    requestConfirm: mfaScan.requestConfirm,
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

        <div>
          <Tabs
            tabs={GROUP_DETAIL_TABS}
            activeKey={activeTab}
            onChange={(key) => setActiveTab(key as GroupDetailTab)}
            variant="underline"
            ariaLabel="Group detail sections"
          />

          <div className="mt-(--sp-rung)">
            {/* Hidden, not unmounted: the read and any open investigation
                survive a tab switch, and are discarded with the rung. */}
            <div
              role="tabpanel"
              aria-label="Activity"
              hidden={activeTab !== 'activity'}
              className={activeTab === 'activity' ? undefined : 'hidden'}
            >
              <EntityActivitySection
                key={group.id}
                scope={{ by: 'group', id: group.id }}
                viewpoint="group"
                subjectLabel={group.name}
                targetTabId={targetTabId}
                oktaOrigin={oktaOrigin}
                isActive={isActive && activeTab === 'activity'}
                emptyTitle={(since) => `No changes to ${group.name} since ${since}`}
                scopeNote="Membership, app assignment and group changes."
                picture={({ state, ruleNames }) => (
                  <GroupFlowPicture
                    groupId={group.id}
                    name={group.name}
                    state={state}
                    ruleNames={ruleNames}
                  />
                )}
              />
            </div>

            {activeTab === 'members' && (
              <div role="tabpanel" aria-label="Members">
                <GroupMembersSection
                  oktaOrigin={oktaOrigin}
                  groupType={group.type}
                  groupName={group.name}
                  memberCount={group.memberCount}
                  members={membersSection.members}
                  provisional={source.provisionalRoster}
                  status={source.memberStatus}
                  failure={source.memberFailure}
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
                  removeFailure={membersSection.removeFailure}
                  onDismissRemoveFailure={membersSection.dismissRemoveFailure}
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
                  appsFailure={accessGrants.appsFailure}
                  onRetry={accessGrants.reload}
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
                  assigningFailure={source.rulesFailure}
                  onRetryAssigning={source.refreshRules}
                  referencingRules={references.rules}
                  referencingStatus={references.status}
                  referencingFailure={references.failure}
                  onRetryReferencing={references.reload}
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
                  failure={source.memberFailure}
                  onAnalyzeMembers={source.analyzeMembers}
                  canAnalyze={targetTabId !== null}
                  feedingRules={source.feedingRules}
                  onNavigateToRule={onNavigateToRule}
                  mfaResults={mfaScan.mfaResults}
                  scanStatus={mfaScan.scanStatus}
                  scanFailure={mfaScan.scanFailure}
                  onRunScan={mfaScan.runScan}
                  onRequestConfirm={mfaScan.requestConfirm}
                  onCancelConfirm={mfaScan.cancelConfirm}
                  description={group.description}
                  created={group.created}
                  lastUpdated={group.lastUpdated}
                  lastMembershipUpdated={group.lastMembershipUpdated}
                  mfaCoverageLanding={mfaCoverageLanding}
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
        addSearchFailure={addMember.addSearchFailure}
        onRetrySearch={addMember.retrySearch}
        selectedUser={addMember.selectedUser}
        onSelectUser={addMember.selectUser}
        onClearSelectedUser={addMember.clearSelectedUser}
        isAddingMember={addMember.isAddingMember}
        onClose={closeAddMemberModal}
        onConfirm={() => {
          // A retry starts clean: the last attempt's reason is not this one's.
          setAddMemberFailure(null);
          void addMember.confirmAddMember();
        }}
        addMemberFailure={addMemberFailure}
        {...(targetTabId !== null ? { paste: { list: pastedList, onAdd: addPastedMembers } } : {})}
      />

      <CompareGroupModal
        isOpen={comparison.isPicking}
        group={group}
        query={comparison.query}
        onQueryChange={comparison.setQuery}
        results={comparison.results}
        isSearching={comparison.isSearching}
        searchFailure={comparison.searchFailure}
        onRetrySearch={comparison.retrySearch}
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
      {/* The selection bar's run: Set attribute or Remove over the ticked members. */}
      <VerbRunner run={selectionActions.run} basket={selectionActions.basket} />
      {/* The pasted-list add's run: the add verb's own measure and confirm. */}
      <VerbRunner run={pasteAdd.run} basket={pasteAdd.basket} />
      {/* The bulk deprovisioned cleanup's run surface — the same write flow. */}
      <VerbRunner run={removeDeprovisioned.run} basket={EMPTY_BASKET} />

      <UserPickerModal
        picker={userCheck.picker}
        title="Check user"
        hint="Reads the user and their groups — two requests, writes nothing."
      />
    </>
  );
};

export default GroupDetailView;
