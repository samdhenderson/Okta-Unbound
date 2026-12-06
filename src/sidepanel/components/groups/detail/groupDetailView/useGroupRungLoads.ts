/**
 * @module sidepanel/components/groups/detail/groupDetailView/useGroupRungLoads
 * @description The loads the group rung runs on open: the group itself, the budget-gated
 * member analysis, and the landing on an Insights section a link names.
 * @see docs/state-management.md
 */
import { useOwedLoad } from '../../../../hooks/useOwedLoad';
import {
  useInsightsSectionArrival,
  type InsightsSectionArrival,
} from '../useInsightsSectionArrival';
import { AUTO_LOAD_MEMBER_CAP } from '../memberLoadBudget';
import type { UseGroupSourceReturn } from '../../../../hooks/useGroupSource';
import type { UseMemberMfaScanResult } from '../../../../hooks/useMemberMfaScan';
import type { UseGroupMembersSectionReturn } from '../useGroupMembersSection';
import type { GroupSummary } from '../../../../../shared/types';
import type { GroupDetailTab } from '../groupDetailTab';

interface UseGroupRungLoadsOptions {
  group: GroupSummary;
  source: UseGroupSourceReturn;
  membersSection: UseGroupMembersSectionReturn;
  mfaScan: UseMemberMfaScanResult;
  initialPane?: GroupDetailTab;
  sectionArrival?: InsightsSectionArrival | null;
  activeTab: GroupDetailTab;
  openInsights: () => void;
  targetTabId: number | null;
  isActive: boolean;
}

export function useGroupRungLoads({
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
}: UseGroupRungLoadsOptions) {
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
  return useInsightsSectionArrival({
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
}
