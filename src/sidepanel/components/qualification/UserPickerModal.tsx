/**
 * @module sidepanel/components/qualification/UserPickerModal
 * @description Pick one user by type-ahead and hand them back. A pure view over
 * {@link useUserPicker}.
 *
 * @remarks
 * - Selecting a row is the whole action, so there is no confirm button and no
 *   selected-user chip.
 */
import React from 'react';
import { Modal, SearchDropdown } from '../shared';
import type { OktaUser } from '../../../shared/types';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import type { UseUserPickerReturn } from '../../hooks/useUserPicker';

/** Props for {@link UserPickerModal}. */
export interface UserPickerModalProps {
  /** The hook's state and controls. */
  picker: UseUserPickerReturn;
  /** Dialog title. */
  title: string;
  /** One sentence under the field saying what picking does and what it costs. */
  hint?: string;
}

/** One user as a two-line row: display name over login. */
const userRow = (user: OktaUser) => (
  <>
    <div className="text-sm font-medium text-neutral-900">{userDisplayName(user)}</div>
    <div className="text-xs text-neutral-500">{user.profile.login}</div>
  </>
);

/** A modal that picks one user. */
const UserPickerModal: React.FC<UserPickerModalProps> = ({ picker, title, hint }) => (
  <Modal isOpen={picker.isOpen} onClose={picker.close} title={title} size="md">
    <SearchDropdown<OktaUser>
      label="Search for a user"
      placeholder="Search users..."
      query={picker.query}
      onQueryChange={picker.setQuery}
      isSearching={picker.isSearching}
      results={picker.results}
      showDropdown={picker.results.length > 0}
      onSelect={picker.pick}
      getKey={(user) => user.id}
      renderResult={userRow}
      hint={hint}
      failure={picker.searchFailure}
      onRetry={picker.retrySearch}
    />
  </Modal>
);

export default UserPickerModal;
