import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import PreviewImpact from './PreviewImpact';
import { NavigationProvider } from '../../../../contexts/NavigationContext';
import { FAKE_GROUP, FAKE_OTHER_GROUP, fakeGroupName, fakeImpact } from './previewFixtures';

const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

/** What rides on each target group, one hop out, from the org snapshot. */
const meta = {
  title: 'Components/App screens/Rules/PreviewImpact',
  component: PreviewImpact,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'One hop, stated as one hop: the Group Push apps the snapshot holds as assigned each ' +
          'target group, and the other rules assigning into it, with the snapshot’s age. A ' +
          'collection whose walk has not finished is withheld, never shown as empty.',
      },
    },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={navigationHandlers}>
        <div className="w-[360px]">
          <Story />
        </div>
      </NavigationProvider>
    ),
  ],
  argTypes: {
    impact: { description: 'The one-hop facts per target group.' },
    resolveGroupName: { description: 'Names the group ids.' },
  },
  args: { impact: fakeImpact, resolveGroupName: fakeGroupName },
} satisfies Meta<typeof PreviewImpact>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Apps and another rule on the target group. */
export const Default: Story = {};

/** The snapshot's walks have not finished: both lists withheld. */
export const SnapshotIncomplete: Story = {
  args: {
    impact: {
      groups: [
        {
          groupId: FAKE_GROUP,
          pushApps: { state: 'withheld', reason: 'apps-incomplete' },
          otherRules: { state: 'withheld', reason: 'rules-incomplete' },
        },
      ],
      snapshotAt: null,
    },
  },
};

/** Settled empty: no push app and no other rule. */
export const Empty: Story = {
  args: {
    impact: {
      groups: [
        {
          groupId: FAKE_GROUP,
          pushApps: { state: 'known', items: [] },
          otherRules: { state: 'known', items: [] },
        },
      ],
      snapshotAt: fakeImpact.snapshotAt,
    },
  },
};

/** Beyond the snapshot's Group Push apps, the reader can read every assigned app. */
export const OffersAllApps: Story = {
  args: {
    appsRead: {
      kind: 'offer',
      quote: { requests: 0, walks: [{ count: 1, kind: 'app-assignment' }], writes: 0 },
      retry: false,
    },
    onReadApps: fn(),
  },
};

/** The read is running. */
export const ReadingAllApps: Story = {
  args: { appsRead: { kind: 'running' }, onReadApps: fn() },
};

/** Every assigned app, once read: the Group Push list gives way to the whole list. */
export const AllAppsRead: Story = {
  args: {
    appsRead: { kind: 'done' },
    impact: {
      ...fakeImpact,
      groups: fakeImpact.groups.map((group) => ({
        ...group,
        assignedApps: [
          { id: '0oaFAKE0000000000001', name: 'Slack' },
          { id: '0oaFAKE0000000000002', name: 'GitHub Enterprise' },
          { id: '0oaFAKE0000000000003', name: 'Fake Wiki' },
        ],
      })),
    },
  },
};

/** A read left a target group's apps unread: the offer says it is a retry. */
export const OffersRetry: Story = {
  args: {
    appsRead: {
      kind: 'offer',
      quote: { requests: 0, walks: [{ count: 1, kind: 'app-assignment' }], writes: 0 },
      retry: true,
    },
    onReadApps: fn(),
  },
};

/**
 * One target group's apps were read and another's were not: the read group lists
 * "Apps assigned this group", the unread one keeps its Group Push row, and the
 * scope sentence still says what that row covers.
 */
export const OneGroupReadOneUnread: Story = {
  args: {
    appsRead: {
      kind: 'offer',
      quote: { requests: 0, walks: [{ count: 1, kind: 'app-assignment' }], writes: 0 },
      retry: false,
    },
    onReadApps: fn(),
    impact: {
      ...fakeImpact,
      groups: [
        {
          ...fakeImpact.groups[0],
          assignedApps: [
            { id: '0oaFAKE0000000000001', name: 'Slack' },
            { id: '0oaFAKE0000000000003', name: 'Fake Wiki' },
          ],
        },
        {
          groupId: FAKE_OTHER_GROUP,
          pushApps: {
            state: 'known',
            items: [{ id: '0oaFAKE0000000000002', name: 'GitHub Enterprise' }],
          },
          otherRules: { state: 'known', items: [] },
        },
      ],
    },
  },
};
