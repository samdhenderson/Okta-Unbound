import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import DoneByPicture from './DoneByPicture';
import { toActivityItems } from '../../../activity/activityItems';
import { ALEX, fakeEvent, JORDAN, SLACK_APP } from '../../../activity/digest/digest.fixtures';
import { orgSnapshotStore } from '../../../../shared/snapshot/orgSnapshotStore';
import { PARSE_VERSIONS } from '../../../../shared/snapshot/parseVersions';
import type { EntityActivityState } from '../useEntityActivity';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { selectionStore } from '../../../selection/selectionStore';

/** The org these stories render against; the snapshot is scoped by origin. */
const ORIGIN = 'https://example.okta.com';
const WINDOW = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const FINANCE = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };
const SAM = {
  id: '00uFAKEsam',
  type: 'User',
  displayName: 'Sam Okafor',
  alternateId: 'sam@example.com',
};
const RULE = { id: '0prFAKErule', type: 'PolicyRule', displayName: 'Require MFA off-network' };

const act = (published: string, eventType: string, target: object[], result = 'SUCCESS') =>
  fakeEvent({ published, eventType, actor: JORDAN, outcome: { result }, target });

const state: EntityActivityState = {
  kind: 'ready',
  items: toActivityItems(
    [
      act('2026-12-03T10:00:00.000Z', 'group.user_membership.add', [ALEX, FINANCE]),
      act('2026-12-03T09:10:00.000Z', 'group.user_membership.add', [SAM, FINANCE]),
      act('2026-12-02T15:00:00.000Z', 'application.user_membership.remove', [SAM, SLACK_APP]),
      act('2026-12-01T11:00:00.000Z', 'policy.rule.update', [RULE]),
      act('2026-11-30T09:00:00.000Z', 'user.lifecycle.suspend', [ALEX], 'FAILURE'),
    ],
    { viewpoint: 'actor', subjectId: JORDAN.id },
  ),
  next: null,
  window: WINDOW,
  readFrom: WINDOW.since,
  reading: null,
  stopped: null,
  leftOut: null,
  category: null,
};

/** Put Finance – AP in the org snapshot with its member count, as a walk would. */
async function seedGroups(): Promise<void> {
  await orgSnapshotStore.clearOrigin(ORIGIN);
  await orgSnapshotStore.upsertMany(
    'groups',
    ORIGIN,
    [
      {
        id: FINANCE.id,
        entity: {
          id: FINANCE.id,
          type: 'OKTA_GROUP',
          profile: { name: 'Finance – AP' },
          _embedded: { stats: { usersCount: 42 } },
        },
      },
    ],
    Date.parse('2026-12-03T06:00:00.000Z'),
  );
  await orgSnapshotStore.patchMeta('groups', ORIGIN, {
    complete: true,
    lastFullWalkAt: Date.parse('2026-12-03T06:00:00.000Z'),
    parseVersion: PARSE_VERSIONS.groups,
    itemCount: 1,
  });
}

/**
 * What a person changed, by what it changed, and what it reached. Sample
 * people and placeholder ids.
 */
const meta = {
  title: 'Components/App screens/Activity/DoneByPicture',
  component: DoneByPicture,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  decorators: [
    (Story) => (
      <NavigationProvider
        handlers={{ group: fn(), app: fn(), user: fn(), rule: fn(), policy: fn() }}
      >
        <Story />
      </NavigationProvider>
    ),
  ],
  beforeEach: async () => {
    await seedGroups();
    // The basket is a module singleton that outlives one story.
    selectionStore.clearAll();
    return () => selectionStore.clearAll();
  },
  args: {
    userId: JORDAN.id,
    name: 'Jordan Lee',
    state,
    oktaOrigin: ORIGIN,
    listGroupApps: fn(async () => ({
      kind: 'read' as const,
      apps: [
        { id: '0oaFAKEnetsuite', label: 'NetSuite' },
        { id: '0oaFAKEexpensify', label: 'Expensify' },
      ],
    })),
  },
} satisfies Meta<typeof DoneByPicture>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The region one of the picture's lists draws in. */
const list = (canvasElement: HTMLElement, heading: string) =>
  within(within(canvasElement).getByRole('region', { name: heading }));

/**
 * The latest action adds Alex to Finance – AP: each kind named is a list, the
 * stop's own first; Finance – AP has 42 members, and one read names its apps.
 */
export const Reach: Story = {
  play: async ({ canvasElement, args }) => {
    // Every kind named in what was read, one list each, counted.
    await expect(
      list(canvasElement, 'People').getByText(/^2 people named in what was read/),
    ).toBeInTheDocument();
    const groups = list(canvasElement, 'Groups');
    await expect(groups.getByText(/^1 group named in what was read, 1 here$/)).toBeInTheDocument();
    await expect(
      list(canvasElement, 'Apps').getByText(/^1 app named in what was read/),
    ).toBeInTheDocument();
    const rules = list(canvasElement, 'Rules, policies and settings');
    await expect(
      rules.getByText(/^1 rule, policy or setting named in what was read/),
    ).toBeInTheDocument();
    // A policy rule has no page: its name is plain, and nothing ticks it.
    await expect(rules.getByText('Require MFA off-network')).toBeInTheDocument();
    await expect(rules.queryByRole('button', { name: /Require MFA/ })).toBeNull();
    // A person the stop names opens their page.
    await expect(
      list(canvasElement, 'People').getByRole('button', { name: 'Open user Alex Rivera' }),
    ).toBeInTheDocument();
    await expect(rules.queryByRole('button', { name: 'Select' })).toBeNull();
    // Finance – AP: its two adds, and its members as the snapshot read them.
    await expect(groups.getByText(/^2 changes, latest /)).toBeInTheDocument();
    await waitFor(() =>
      expect(
        groups.getByText(/^42 members when the org snapshot read every group, /),
      ).toBeInTheDocument(),
    );
    await userEvent.click(groups.getByRole('button', { name: 'Read apps Finance – AP grants' }));
    await expect(args.listGroupApps).toHaveBeenCalledWith(FINANCE.id);
    await expect(await groups.findByText('Today it grants')).toBeInTheDocument();
    await expect(groups.getByRole('button', { name: 'Open app NetSuite' })).toBeInTheDocument();
    await expect(groups.getByRole('button', { name: 'Open app Expensify' })).toBeInTheDocument();
  },
};

/** No Okta tab: the counts still show, and the read is not offered. */
export const NotConnected: Story = {
  args: { listGroupApps: undefined },
  play: async ({ canvasElement }) => {
    const groups = list(canvasElement, 'Groups');
    await waitFor(() =>
      expect(groups.getByText(/^42 members when the org snapshot read/)).toBeInTheDocument(),
    );
    await expect(groups.queryByRole('button', { name: /Read apps/ })).toBeNull();
  },
};

/** Select mode ticks a group the stop names into the selection, ready for *Add to groups*. */
export const TickAGroup: Story = {
  play: async ({ canvasElement }) => {
    const groups = list(canvasElement, 'Groups');
    await userEvent.click(groups.getByRole('button', { name: 'Select' }));
    await userEvent.click(groups.getByRole('checkbox', { name: 'Select Finance – AP' }));
    await expect(groups.getByRole('checkbox', { name: 'Select Finance – AP' })).toBeChecked();
  },
};
