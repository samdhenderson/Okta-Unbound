import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupAccessSection from './GroupAccessSection';
import type { AppGrant, RoleGrant } from '../../../hooks/useGroupAccessGrants';
import type { PushGroupMapping } from '../../../../shared/types';

/** Two apps this group is assigned to. */
const apps: AppGrant[] = [
  {
    id: '0oaFAKEAPP1',
    label: 'Salesforce',
    status: 'ACTIVE',
    signOnMode: 'SAML_2_0',
    lastUpdated: new Date('2025-11-14T09:30:00Z'),
  },
  { id: '0oaFAKEAPP2', label: 'Slack', status: 'INACTIVE', signOnMode: 'BOOKMARK' },
];

/** This group's membership is pushed into a group inside Salesforce. */
const pushMappings: PushGroupMapping[] = [
  {
    mappingId: '0pgFAKE1',
    sourceUserGroupId: '00gFAKEgroup00001',
    appId: '0oaFAKEAPP1',
    appName: 'Salesforce',
    targetGroupName: 'eng-team',
    priority: 2,
  },
];

/** Two admin roles this group grants — never rendered with a resource scope. */
const roles: RoleGrant[] = [
  { id: 'raFAKEROLE1', label: 'Application Administrator' },
  { id: 'raFAKEROLE2', label: 'Help Desk Administrator' },
];

const meta = {
  title: 'Components/App screens/Groups/GroupAccessSection',
  component: GroupAccessSection,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'What membership in this group buys: the apps it is assigned to, plus any admin roles it grants every member. Each role carries a "scope not shown" caveat badge, because the roles endpoint reports the role type without the resources it is scoped to.\n\n' +
          "A failed roles read (`rolesStatus: 'unavailable'`, commonly a 403) hides the subsection; a confirmed empty list (`'available'` with `roles: []`) states that no admin role is granted. Those two are never collapsed into one rendering.",
      },
    },
  },
  argTypes: {
    apps: { description: 'Apps this group is assigned to.' },
    pushMappings: {
      description:
        'Joined onto the app rows; `undefined` means the enrichment never ran, `[]` that the group is pushed nowhere.',
    },
    appsStatus: { description: "Status of the app-assignment read ('loading'/'done'/'error')." },
    appsFailure: { description: 'Why the app-assignment read failed, as a reason code.' },
    onRetry: { description: 'The section’s own reload, offered as Retry for a retryable failure.' },
    roles: { description: 'Admin roles granted to every member of this group.' },
    rolesStatus: {
      description:
        "'loading' while in flight, 'available' once the read succeeds, 'unavailable' when it failed.",
    },
  },
  args: {
    apps: [],
    appsStatus: 'loading',
    appsFailure: null,
    onRetry: fn(),
    roles: [],
    rolesStatus: 'loading',
  },
} satisfies Meta<typeof GroupAccessSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Both the app-assignment and admin-roles reads are still in flight. */
export const Loading: Story = {};

/** Confirmed: no app assignment and no admin role — a real "grants nothing" answer. */
export const Empty: Story = {
  args: { appsStatus: 'done', apps: [], rolesStatus: 'available', roles: [] },
};

/** The app-assignment read failed with a 5xx: the reason and a Retry wired to the reload. */
export const ErrorState: Story = {
  args: {
    appsStatus: 'error',
    appsFailure: { code: 'server', status: 503 },
    rolesStatus: 'available',
    roles: [],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

/** A 403 on the app-assignment read: the role cannot read it, so no Retry. */
export const ForbiddenState: Story = {
  args: {
    appsStatus: 'error',
    appsFailure: { code: 'forbidden' },
    rolesStatus: 'available',
    roles: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Your admin role does not allow this.')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Retry' })).toBeNull();
  },
};

/** Assigned to two apps and carries two admin roles, each with its scope caveat. */
export const AppsAndRoles: Story = {
  args: { appsStatus: 'done', apps, rolesStatus: 'available', roles },
};

/** The roles read 403'd for this session, so the subsection is hidden rather than shown empty. */
export const RolesUnavailable: Story = {
  args: { appsStatus: 'done', apps, rolesStatus: 'unavailable', roles: [] },
};

/** One of the assigned apps is a push target, so its row carries a `Pushed` badge. */
export const WithPushMappings: Story = {
  args: { appsStatus: 'done', apps, rolesStatus: 'available', roles, pushMappings },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Pushed')).toBeVisible();
  },
};

/** The push enrichment never ran, so no row claims anything about push. */
export const PushNeverLoaded: Story = {
  args: { appsStatus: 'done', apps, rolesStatus: 'available', roles, pushMappings: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Pushed')).toBeNull();
  },
};
