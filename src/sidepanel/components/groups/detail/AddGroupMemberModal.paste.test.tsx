/**
 * The Add dialog's paste mode, end to end against a fake scheduler client:
 * exact quotes, chips, the separately priced email pass, an ambiguous email
 * that is never picked, and Add handing over exactly the resolved people.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AddGroupMemberModal from './AddGroupMemberModal';
import { useBulkTargetList } from '../../../hooks/useBulkTargetList';
import type { TargetLookupApi } from '../../../hooks/bulkTargets';
import type { OktaUser } from '../../../../shared/types';

const user = (id: string, login: string, first: string): OktaUser => ({
  id,
  status: 'ACTIVE',
  profile: { firstName: first, lastName: 'Example', email: login, login },
});
const ADA = user('00uFAKEADA000000001', 'ada@example.com', 'Ada');
const MEMBER = user('00uFAKEMEMBER000001', 'member@example.com', 'Already');
const TWIN_A = user('00uFAKETWINA000001', 'twin.a@example.com', 'TwinA');
const TWIN_B = user('00uFAKETWINB000001', 'twin.b@example.com', 'TwinB');

const ANSWERS: Record<string, OktaUser[]> = {
  'profile.login eq "ada@example.com"': [ADA],
  'profile.login eq "member@example.com"': [MEMBER],
  'profile.email eq "shared@example.com"': [TWIN_A, TWIN_B],
};

function fakeApi() {
  const requests: string[] = [];
  const api: TargetLookupApi = {
    makeApiRequest: (async (endpoint: string) => {
      requests.push(endpoint);
      const expression = decodeURIComponent(endpoint.split('search=')[1].split('&')[0]);
      return { success: true, data: ANSWERS[expression] ?? [] };
    }) as unknown as TargetLookupApi['makeApiRequest'],
    runOperation: (async (
      _n: string,
      items: unknown[],
      task: (i: unknown, x: number) => Promise<unknown>,
    ) => {
      for (let x = 0; x < items.length; x += 1) await task(items[x], x);
      return {
        results: [],
        total: items.length,
        completed: items.length,
        failed: 0,
        skipped: 0,
        stoppedByError: false,
        cancelled: false,
      };
    }) as unknown as TargetLookupApi['runOperation'],
  };
  return { api, requests };
}

const Harness: React.FC<{ api: TargetLookupApi; onAdd: (users: OktaUser[]) => void }> = ({
  api,
  onAdd,
}) => {
  const list = useBulkTargetList({ api, memberIds: new Set([MEMBER.id]) });
  return (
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
      paste={{ list, onAdd: () => onAdd(list.users) }}
    />
  );
};

describe('AddGroupMemberModal — paste a list', () => {
  it('quotes, looks up, offers the priced email pass, flags what did not resolve, and adds exactly the resolved', async () => {
    const ue = userEvent.setup();
    const { api, requests } = fakeApi();
    const onAdd = vi.fn();
    render(<Harness api={api} onAdd={onAdd} />);

    await ue.click(screen.getByRole('tab', { name: 'Paste a list' }));
    expect(
      screen.getByRole('dialog', { name: 'Add members to Engineering - All' }),
    ).toBeInTheDocument();

    await ue.type(
      screen.getByLabelText('Logins or emails, one per line'),
      'ada@example.com{enter}member@example.com{enter}shared@example.com{enter}ADA@example.com',
    );
    // Exact before anything is sent: three distinct, one repeat, three requests.
    expect(
      screen.getByText(
        /3 distinct entries \(1 repeated, counted once\)\. Looking them up by login takes 3 requests\./,
      ),
    ).toBeInTheDocument();
    expect(requests).toHaveLength(0);

    await ue.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText('To add · 1')).toBeInTheDocument();
    expect(requests).toHaveLength(3);
    expect(screen.getByText('Already in the group · 1')).toBeInTheDocument();
    expect(screen.getByText('Not found · 1')).toBeInTheDocument();

    // The second pass is offered with its own count, and costs exactly that.
    await ue.click(screen.getByRole('button', { name: 'Search 1 email' }));
    expect(await screen.findByText('Email shared by more than one person · 1')).toBeInTheDocument();
    expect(requests).toHaveLength(4);

    await ue.click(screen.getByRole('button', { name: 'Add 1 person' }));
    expect(onAdd).toHaveBeenCalledWith([ADA]);
  });

  it('never offers a paste tab without the paste mode wired', () => {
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
      />,
    );
    expect(within(screen.getByRole('dialog')).queryByRole('tab')).toBeNull();
  });
});
