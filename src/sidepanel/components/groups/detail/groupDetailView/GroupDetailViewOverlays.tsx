/**
 * @module sidepanel/components/groups/detail/groupDetailView/GroupDetailViewOverlays
 * @description The group rung's page-level overlays: the Add-member and Compare dialogs, the
 * run surfaces of its bulk verbs, and the user-check picker.
 * @see docs/action-bars.md
 */
import React from 'react';
import AddGroupMemberModal from '../AddGroupMemberModal';
import CompareGroupModal from '../CompareGroupModal';
import UserPickerModal from '../../../qualification/UserPickerModal';
import VerbRunner from '../../../selection/run/VerbRunner';
import { EMPTY_BASKET } from '../../../../selection/selectionStore';
import type { useGroupAddMemberFlow } from './useGroupAddMemberFlow';
import type { UseGroupComparisonReturn } from '../../../../hooks/useGroupComparison';
import type { UseGroupUserCheckReturn } from '../../../../hooks/useGroupUserCheck';
import type { GroupCohortVerb } from '../useGroupCohortVerb';
import type { GroupSelectionActions } from '../useGroupSelectionActions';
import type { UseRemoveDeprovisionedReturn } from '../useRemoveDeprovisioned';
import type { GroupPasteAdd } from '../useGroupPasteAdd';
import type { GroupSummary } from '../../../../../shared/types';

interface GroupDetailViewOverlaysProps {
  group: GroupSummary;
  targetTabId: number | null;
  addMemberFlow: ReturnType<typeof useGroupAddMemberFlow>;
  comparison: UseGroupComparisonReturn;
  cohortVerb: GroupCohortVerb;
  selectionActions: GroupSelectionActions;
  pasteAdd: GroupPasteAdd;
  removeDeprovisioned: UseRemoveDeprovisionedReturn;
  userCheck: UseGroupUserCheckReturn;
}

const GroupDetailViewOverlays: React.FC<GroupDetailViewOverlaysProps> = ({
  group,
  targetTabId,
  addMemberFlow,
  comparison,
  cohortVerb,
  selectionActions,
  pasteAdd,
  removeDeprovisioned,
  userCheck,
}) => {
  const {
    addMember,
    addMemberFailure,
    setAddMemberFailure,
    pastedList,
    closeAddMemberModal,
    addPastedMembers,
  } = addMemberFlow;

  return (
    <>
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

export default GroupDetailViewOverlays;
