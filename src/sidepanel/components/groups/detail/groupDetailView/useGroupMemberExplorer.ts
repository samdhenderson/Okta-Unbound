/**
 * @module sidepanel/components/groups/detail/groupDetailView/useGroupMemberExplorer
 * @description What the Members pane and the action strip share: the per-row membership proof
 * and the pane's search, facets and sort.
 * @see docs/state-management.md
 */
import { useMemo } from 'react';
import { useMemberCohort } from '../../../members/useMemberCohort';
import { toMemberSourceContext } from '../../../members/memberSourceContext';
import type { MemberFilter } from '../../../members/memberAnalytics';
import type { useOktaApi } from '../../../../hooks/useOktaApi';
import type { UseGroupSourceReturn } from '../../../../hooks/useGroupSource';
import type { UseMemberMfaScanResult } from '../../../../hooks/useMemberMfaScan';
import type { UseGroupMembersSectionReturn } from '../useGroupMembersSection';
import type { GroupSummary } from '../../../../../shared/types';

interface UseGroupMemberExplorerOptions {
  group: GroupSummary;
  getMembershipRuleProof: ReturnType<typeof useOktaApi>['getMembershipRuleProof'];
  targetTabId: number | null;
  source: UseGroupSourceReturn;
  membersSection: UseGroupMembersSectionReturn;
  mfaScan: UseMemberMfaScanResult;
  pendingMemberFilter: MemberFilter | null;
}

export function useGroupMemberExplorer({
  group,
  getMembershipRuleProof,
  targetTabId,
  source,
  membersSection,
  mfaScan,
  pendingMemberFilter,
}: UseGroupMemberExplorerOptions) {
  // The Members tab's per-row membership proof: one call about one membership,
  // behind a click on an already-open row — nothing is issued on mount. Most
  // rows never offer it, because the roster read already carries Okta's own
  // attribution via `expand=group-rules`.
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

  return { proveMemberSource, memberCohort };
}
