/**
 * @module sidepanel/components/qualification/GroupPickerModal
 * @description Pick one group by type-ahead and hand it back. A pure view
 * over {@link useGroupPicker}; selecting a row is the whole action.
 */
import React from 'react';
import { Modal, SearchDropdown } from '../shared';
import type { GroupSearchResult } from '../../hooks/useAddToGroup';
import type { UseGroupPickerReturn } from '../../hooks/useGroupPicker';

/** Props for {@link GroupPickerModal}. */
export interface GroupPickerModalProps {
  /** The hook's state and controls. */
  picker: UseGroupPickerReturn;
  /** Dialog title. */
  title: string;
  /** One sentence under the field saying what picking does. */
  hint?: string;
}

/** One group as a two-line row — name over its type. */
const groupRow = (group: GroupSearchResult) => (
  <>
    <div className="text-sm font-medium text-neutral-900">{group.name}</div>
    <div className="text-xs text-neutral-500">{group.type}</div>
  </>
);

/** A modal that picks one group. */
const GroupPickerModal: React.FC<GroupPickerModalProps> = ({ picker, title, hint }) => (
  <Modal isOpen={picker.isOpen} onClose={picker.close} title={title} size="md">
    <SearchDropdown<GroupSearchResult>
      label="Search for a group"
      placeholder="Search groups..."
      query={picker.query}
      onQueryChange={picker.setQuery}
      isSearching={picker.isSearching}
      results={picker.results}
      showDropdown={picker.results.length > 0}
      onSelect={picker.pick}
      getKey={(group) => group.id}
      renderResult={groupRow}
      hint={hint}
      failure={picker.searchFailure}
      onRetry={picker.retrySearch}
    />
  </Modal>
);

export default GroupPickerModal;
