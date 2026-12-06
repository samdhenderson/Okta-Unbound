/**
 * @module sidepanel/components/groups/detail/AddGroupMemberModal
 * @description Presentational Add-member modal for the Group Detail view.
 *
 * @remarks
 * - The group-side mirror of `AddToGroupModal.tsx`: a pure view over the
 *   {@link useAddGroupMember} state machine, which owns all state.
 * - A failed *search* and a failed *add* render as two distinct inline alerts. The search
 *   failure rides `SearchDropdown`'s own `failure` slot because it belongs to the field; the
 *   add failure sits below the picker because it describes the pending action.
 * - Both failures are reason codes (`shared/readFailure`) rendered as fixed sentences.
 *   Okta's own error text never reaches this dialog.
 * - **Paste a list** is the dialog's second mode, offered when the rung passes
 *   {@link AddGroupMemberModalProps.paste}: the shared `BulkTargetList`, where pasted logins
 *   are looked up at one request each, misses are offered a separately priced search by
 *   email, and every unresolved entry is flagged.
 * - The paste footer moves through the list's phases: *Look up* (with the exact request
 *   count), then *Edit list* and *Add N people*. Adding closes this dialog and opens the
 *   house run flow, whose confirm measures before it writes.
 * - The mode resets to *Search* on close, and the pasted text is dropped with it.
 */
import React, { useState } from 'react';
import { AlertMessage, BulkTargetList, Button, Modal, SearchDropdown, Tabs } from '../../shared';
import { readFailureText } from '../../shared/readFailureText';
import type { ReadFailure } from '../../../../shared/readFailure';
import type { OktaUser } from '../../../../shared/types';
import { pluralize } from '../../../../shared/utils/plural';
import { userDisplayName } from '../../../../shared/utils/userDisplay';
import type { BulkTargetList as BulkTargetListState } from '../../../hooks/useBulkTargetList';

/** The paste mode's state and what *Add* does with the resolved people. */
export interface AddGroupMemberPaste {
  /** The paste, from `useBulkTargetList`. */
  list: BulkTargetListState;
  /** Close this dialog and open the add's run flow over `list.users`. */
  onAdd: () => void;
}

type Mode = 'search' | 'paste';

const MODES = [
  { key: 'search', label: 'Search' },
  { key: 'paste', label: 'Paste a list' },
];

/** Props for {@link AddGroupMemberModal}. */
interface AddGroupMemberModalProps {
  /** Whether the modal is open. */
  isOpen: boolean;
  /** Name of the group members are being added to; the title falls back to "Group" when absent. */
  groupName?: string;
  /** Controlled user type-ahead query. */
  addQuery: string;
  /** Called with the new query string on each keystroke. */
  onAddQueryChange: (value: string) => void;
  /** Current user search results shown in the dropdown, with existing members already excluded. */
  addResults: OktaUser[];
  /** True while a debounced user search is in flight (shows the inline spinner). */
  isSearchingToAdd: boolean;
  /** Why the debounced search failed, as a reason code; `null`/omitted when it has not. */
  addSearchFailure?: ReadFailure | null;
  /** Re-runs the search; offered as Retry when a retry can change the answer. */
  onRetrySearch?: () => void;
  /** The chosen user, or null when none is selected yet. */
  selectedUser: OktaUser | null;
  /** Choose a user from the dropdown. */
  onSelectUser: (user: OktaUser) => void;
  /** Clear the chosen user (the selected-user clear affordance). */
  onClearSelectedUser: () => void;
  /** True while the add request is in flight (drives the confirm button spinner). */
  isAddingMember: boolean;
  /** Close the modal (Cancel, Escape, overlay click, or header close). */
  onClose: () => void;
  /** Confirm the add of the selected user. */
  onConfirm: () => void;
  /**
   * Why a failed add attempt failed (the mutation, not the search), distinct
   * from {@link AddGroupMemberModalProps.addSearchFailure}, which reports a
   * failed type-ahead. A reason code, rendered as its fixed sentence: Okta's own
   * error text never reaches this dialog. `null`/omitted when the last attempt
   * succeeded or none has run yet.
   */
  addMemberFailure?: ReadFailure | null;
  /**
   * The paste mode. Omitted, the dialog is the one-person search alone, with no
   * paste tab.
   */
  paste?: AddGroupMemberPaste;
}

/**
 * One user as a two-line row: display name over email. Shared by the dropdown
 * results and the selected-user summary so the chosen row does not restyle
 * itself the moment it is picked.
 */
const userRow = (user: OktaUser) => (
  <>
    <div className="text-sm font-medium text-neutral-900">{userDisplayName(user)}</div>
    <div className="text-xs text-neutral-500">{user.profile.email}</div>
  </>
);

/**
 * The Group Detail view's Add-member modal. Renders the user type-ahead, the
 * selected-user chip, and the confirm/cancel actions; all logic lives in
 * `useAddGroupMember`.
 */
const AddGroupMemberModal: React.FC<AddGroupMemberModalProps> = ({
  isOpen,
  groupName,
  addQuery,
  onAddQueryChange,
  addResults,
  isSearchingToAdd,
  addSearchFailure,
  onRetrySearch,
  selectedUser,
  onSelectUser,
  onClearSelectedUser,
  isAddingMember,
  onClose,
  onConfirm,
  addMemberFailure,
  paste,
}) => {
  const [mode, setMode] = useState<Mode>('search');
  // Back to Search whenever the dialog closes, so the next open starts where
  // the one-person add always has. Derived during render, not in an effect.
  if (!isOpen && mode !== 'search') setMode('search');
  const pasting = paste !== undefined && mode === 'paste';
  const name = groupName || 'Group';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={pasting ? `Add members to ${name}` : `Add member to ${name}`}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          {pasting && paste ? (
            <PasteFooter paste={paste} onClose={onClose} />
          ) : (
            <>
              <Button variant="secondary" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={onConfirm}
                disabled={!selectedUser || isAddingMember}
                loading={isAddingMember}
              >
                Add member
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {paste && <Tabs tabs={MODES} activeKey={mode} onChange={(key) => setMode(key as Mode)} />}
        {pasting && paste ? (
          <BulkTargetList list={paste.list} />
        ) : (
          <SearchDropdown<OktaUser>
            label="Search for a user"
            placeholder="Search users..."
            query={addQuery}
            onQueryChange={onAddQueryChange}
            isSearching={isSearchingToAdd}
            results={addResults}
            showDropdown={addResults.length > 0}
            onSelect={onSelectUser}
            getKey={(user) => user.id}
            renderResult={userRow}
            selectedItem={selectedUser}
            renderSelected={userRow}
            onClear={onClearSelectedUser}
            failure={addSearchFailure}
            onRetry={onRetrySearch}
          />
        )}

        {!pasting && addMemberFailure && (
          <AlertMessage
            message={{
              text: 'Okta did not confirm the add.',
              detail: readFailureText(addMemberFailure),
              type: 'danger',
            }}
          />
        )}
      </div>
    </Modal>
  );
};

/**
 * The paste mode's footer, by phase: *Look up* quoting its request count, then
 * *Edit list* and *Add N people*. An add with nobody to add is omitted, not
 * disabled.
 */
const PasteFooter: React.FC<{ paste: AddGroupMemberPaste; onClose: () => void }> = ({
  paste,
  onClose,
}) => {
  const { list } = paste;
  if (list.phase === 'edit') {
    const nothing = list.loginCost === 0 || list.overCap;
    return (
      <>
        <Button variant="secondary" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={() => void list.lookUp()}
          disabled={nothing}
          title={
            nothing
              ? undefined
              : `Looks up ${pluralize(list.loginCost, 'login')}: ${pluralize(list.loginCost, 'request')}, writes nothing`
          }
        >
          Look up
        </Button>
      </>
    );
  }
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={list.edit}
        disabled={list.phase === 'looking-up'}
      >
        Edit list
      </Button>
      {list.phase === 'resolved' && list.users.length > 0 && (
        <Button
          variant="primary"
          size="sm"
          onClick={paste.onAdd}
          title={`Opens the add confirm, which checks the ${pluralize(list.users.length, { one: 'person', other: 'people' })} again — ${pluralize(list.users.length, 'request')} — before anything is written`}
        >
          Add {pluralize(list.users.length, { one: 'person', other: 'people' })}
        </Button>
      )}
    </>
  );
};

export default AddGroupMemberModal;
