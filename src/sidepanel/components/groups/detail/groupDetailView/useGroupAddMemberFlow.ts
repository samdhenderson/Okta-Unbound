/**
 * @module sidepanel/components/groups/detail/groupDetailView/useGroupAddMemberFlow
 * @description The Add-member dialog's two modes on the group rung: one searched person, and a
 * pasted list added through the house run flow.
 * @see docs/state-management.md
 */
import { useMemo, useState } from 'react';
import { useAddGroupMember } from '../../../../hooks/useAddGroupMember';
import { useBulkTargetList } from '../../../../hooks/useBulkTargetList';
import { useGroupPasteAdd } from '../useGroupPasteAdd';
import type { useOktaApi } from '../../../../hooks/useOktaApi';
import type { UseGroupMembersSectionReturn } from '../useGroupMembersSection';
import type { ReadFailure } from '../../../../../shared/readFailure';
import type { GroupSummary } from '../../../../../shared/types';

interface UseGroupAddMemberFlowOptions {
  group: GroupSummary;
  api: ReturnType<typeof useOktaApi>;
  oktaOrigin?: string | null;
  targetTabId: number | null;
  membersSection: UseGroupMembersSectionReturn;
  isActive: boolean;
}

export function useGroupAddMemberFlow({
  group,
  api,
  oktaOrigin,
  targetTabId,
  membersSection,
  isActive,
}: UseGroupAddMemberFlowOptions) {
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

  return {
    addMember,
    addMemberFailure,
    setAddMemberFailure,
    pastedList,
    pasteAdd,
    openAddMemberModal,
    closeAddMemberModal,
    addPastedMembers,
  };
}
