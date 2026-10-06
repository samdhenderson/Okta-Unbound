import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import PreviewImpact from './PreviewImpact';
import { NavigationProvider } from '../../../../contexts/NavigationContext';
import { FAKE_GROUP, fakeGroupName, fakeImpact } from './previewFixtures';

const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

/** What rides on each target group, one hop out, from the org snapshot. */
const meta = {
  title: 'Rules/PreviewImpact',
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
