/**
 * The detail rung's gate on the Groups pane's automatic proof. Tabs stay mounted,
 * so a Users tab that is off screen must not let its Groups pane ask Okta.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import UserDetailPanel from './UserDetailPanel';
import { NavigationProvider } from '../../contexts/NavigationContext';
import { DEFAULT_PROFILE_DISPLAY_CONFIG } from '../../../shared/storage/profileDisplayStore';
import type { MemberRuleAttribution } from '../../../shared/membership/memberRuleAttribution';
import type { GroupMembership, OktaUser } from '../../../shared/types';
import type { UserDetailPane } from './userDetailPane';

const handlers = { rule: vi.fn(), group: vi.fn(), user: vi.fn(), app: vi.fn(), policy: vi.fn() };

const user: OktaUser = {
  id: '00uFAKE1',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
  },
};

/** A membership the classifier could not settle, so the pane wants Okta's answer. */
const unsettled: GroupMembership = {
  group: { id: '00gFAKE1', type: 'OKTA_GROUP', profile: { name: 'Engineering' } },
  membershipType: 'RULE_BASED',
  attribution: 'ambiguous',
  rules: [
    {
      id: '0prFAKE1',
      name: 'Auto-add Engineers',
      status: 'ACTIVE',
      conditionExpression: 'user.department == "Engineering"',
    },
  ],
};

type ProveAll = (groupIds: string[]) => Promise<Map<string, MemberRuleAttribution>>;

const panel = (subject: OktaUser, isActive: boolean, pane: UserDetailPane, proveAll: ProveAll) => (
  <NavigationProvider handlers={handlers}>
    <UserDetailPanel
      user={subject}
      pane={pane}
      onPaneChange={vi.fn()}
      memberships={[unsettled]}
      isLoadingMemberships={false}
      onProveMembershipSource={vi.fn()}
      onProveMembershipSources={proveAll}
      apps={[]}
      isLoadingApps={false}
      appsComplete
      appsByGroupId={{}}
      attributes={[]}
      isLoadingProfile={false}
      profileConfig={DEFAULT_PROFILE_DISPLAY_CONFIG}
      onProfileConfigChange={vi.fn()}
      ruleReads={undefined}
      isActive={isActive}
    />
  </NavigationProvider>
);

const renderPanel = (isActive: boolean, pane: UserDetailPane) => {
  const proveAll = vi.fn<ProveAll>().mockResolvedValue(new Map());
  const view = render(panel(user, isActive, pane, proveAll));
  return { proveAll, ...view };
};

describe('UserDetailPanel: the Groups pane asks Okta only on screen', () => {
  it('asks about an unsettled membership when the tab and the pane are both showing', async () => {
    const { proveAll } = renderPanel(true, 'groups');

    await waitFor(() => expect(proveAll).toHaveBeenCalledWith(['00gFAKE1']));
  });

  it('asks nothing while the Users tab is off screen', async () => {
    const { proveAll, findByText } = renderPanel(false, 'groups');

    // The pane has rendered its row, so the effect has had its turn.
    await findByText('Engineering');
    expect(proveAll).not.toHaveBeenCalled();
  });

  it('asks nothing while another pane is showing', async () => {
    const { proveAll, findAllByText } = renderPanel(true, 'profile');

    await findAllByText('Engineering');
    expect(proveAll).not.toHaveBeenCalled();
  });
});

/**
 * Proof state is keyed by group id, and two users can share a group. One user's
 * answer must not be read as the next user's.
 */
describe('UserDetailPanel: a proof belongs to the user it was asked about', () => {
  it('asks again for the next user and shows none of the previous answers', async () => {
    const other: OktaUser = { ...user, id: '00uFAKE2' };
    // Okta answers for the first user and says nothing for the second.
    const proveAll = vi
      .fn<ProveAll>()
      .mockResolvedValueOnce(new Map([['00gFAKE1', { state: 'no-rules' }]]))
      .mockResolvedValue(new Map());
    const view = render(panel(user, true, 'groups', proveAll));
    expect(await view.findByText('Okta confirms: added directly')).toBeInTheDocument();

    view.rerender(panel(other, true, 'groups', proveAll));

    await waitFor(() => expect(proveAll).toHaveBeenCalledTimes(2));
    expect(view.queryByText('Okta confirms: added directly')).not.toBeInTheDocument();
  });
});
