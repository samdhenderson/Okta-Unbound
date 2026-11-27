/**
 * The Add dialog never prints Okta's own error text: a failed add reaches the
 * screen as a reason code's fixed sentence (`shared/readFailure`), whatever
 * `errorSummary`, thrown message or response body the failure carried.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import AddGroupMemberModal from './AddGroupMemberModal';
import { useAddGroupMember } from '../../../hooks/useAddGroupMember';
import { OktaRequestError } from '../../../../shared/scheduler/requestResult';
import type { ReadFailure } from '../../../../shared/readFailure';
import type { OktaUser } from '../../../../shared/types';

const OKTA_TEXT = 'Api validation failed: login. errorCode E0000001 for 00uFAKEROW00000001';

const api = vi.hoisted(() => ({ addUserToGroup: vi.fn() }));
vi.mock('../../../hooks/useOktaApi', () => ({ useOktaApi: () => api }));
vi.mock('../../../hooks/useDebouncedUserSearch', () => ({
  useDebouncedUserSearch: () => ({
    searchQuery: '',
    setSearchQuery: vi.fn(),
    searchResults: [],
    setSearchResults: vi.fn(),
    isSearching: false,
    resultsTruncated: false,
    retrySearch: vi.fn(),
  }),
}));

const candidate: OktaUser = {
  id: '00uFAKEROW00000001',
  status: 'ACTIVE',
  profile: {
    firstName: 'Row',
    lastName: 'One',
    email: 'row1@example.com',
    login: 'row1@example.com',
  },
};
const group = { id: '00gFAKEGROUP0000001', name: 'Engineering - All' } as never;

/** Run an add that fails with `failure`, then render the dialog on what the hook reported. */
async function failedAddRendered(): Promise<void> {
  let reported: ReadFailure | null = null;
  const { result } = renderHook(() =>
    useAddGroupMember({
      targetTabId: 1,
      group,
      members: [],
      onFailure: (failure) => {
        reported = failure;
      },
      onAdded: vi.fn(),
    }),
  );
  await act(async () => {
    await result.current.addMemberDirect(candidate);
  });
  render(
    <AddGroupMemberModal
      isOpen
      groupName="Engineering - All"
      addQuery=""
      onAddQueryChange={() => undefined}
      addResults={[]}
      isSearchingToAdd={false}
      selectedUser={null}
      onSelectUser={() => undefined}
      onClearSelectedUser={() => undefined}
      isAddingMember={false}
      onClose={() => undefined}
      onConfirm={() => undefined}
      addMemberFailure={reported}
    />,
  );
}

describe('Add-member dialog failure copy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a fixed sentence for a refused add, not Okta’s errorSummary', async () => {
    api.addUserToGroup.mockResolvedValue({ success: false, status: 403, error: OKTA_TEXT });
    await failedAddRendered();
    expect(screen.getByText('Your admin role does not allow this.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Api validation failed');
    expect(document.body.textContent).not.toContain('E0000001');
  });

  it('shows a fixed sentence for a thrown error, not its message', async () => {
    api.addUserToGroup.mockRejectedValue(new OktaRequestError(500, OKTA_TEXT));
    await failedAddRendered();
    expect(screen.getByText('Okta returned a server error (500).')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Api validation failed');
  });

  it('names an unclassified failure as unreported rather than echoing its message', async () => {
    api.addUserToGroup.mockRejectedValue(new Error(OKTA_TEXT));
    await failedAddRendered();
    expect(screen.getByText('No reason was reported.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(OKTA_TEXT);
  });
});

/** The hook and the dialog wired as the group page wires them. */
const Wired: React.FC = () => {
  const [failure, setFailure] = useState<ReadFailure | null>(null);
  const add = useAddGroupMember({
    targetTabId: 1,
    group,
    members: [],
    onFailure: setFailure,
    onAdded: vi.fn(),
  });
  return (
    <>
      <button type="button" onClick={() => add.openModal()}>
        Open
      </button>
      <button type="button" onClick={() => add.selectUser(candidate)}>
        Pick
      </button>
      <AddGroupMemberModal
        isOpen={add.isOpen}
        groupName="Engineering - All"
        addQuery=""
        onAddQueryChange={() => undefined}
        addResults={[]}
        isSearchingToAdd={false}
        selectedUser={add.selectedUser}
        onSelectUser={add.selectUser}
        onClearSelectedUser={add.clearSelectedUser}
        isAddingMember={add.isAddingMember}
        onClose={add.closeModal}
        onConfirm={() => {
          setFailure(null);
          void add.confirmAddMember();
        }}
        addMemberFailure={failure}
      />
    </>
  );
};

describe('Add-member dialog after a failed add', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('stays open showing the reason; a successful retry closes it', async () => {
    const reader = userEvent.setup();
    api.addUserToGroup.mockResolvedValue({ success: false, status: 403, error: OKTA_TEXT });
    render(<Wired />);
    await reader.click(screen.getByRole('button', { name: 'Open' }));
    await reader.click(screen.getByRole('button', { name: 'Pick' }));

    await reader.click(screen.getByRole('button', { name: 'Add member' }));
    expect(await screen.findByText('Your admin role does not allow this.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    api.addUserToGroup.mockResolvedValue({ success: true });
    await reader.click(screen.getByRole('button', { name: 'Add member' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
