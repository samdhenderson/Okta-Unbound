import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import GroupMetadataSection from './GroupMetadataSection';

const meta = {
  title: 'Components/App screens/Groups/GroupMetadataSection',
  component: GroupMetadataSection,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          "The group's own reference facts: description, id, and Okta's `created`, `lastUpdated` " +
          'and `lastMembershipUpdated` timestamps, the two update clocks with how long ago. ' +
          'The page header states no timestamps; this is where they live. Body-only — no section chrome of its own — so its one caller, ' +
          '`GroupInsightsPane`, folds it into a `CollapsibleSection` titled "About this group" ' +
          '(default closed) rather than rendering an always-visible card.',
      },
    },
  },
  argTypes: {
    groupId: { description: "The group's Okta id." },
    description: { description: "The group's Okta description, if it has one." },
    created: { description: 'When Okta created the group, if the payload carried it.' },
    lastUpdated: {
      description: 'When Okta last updated the group profile, if the payload carried it.',
    },
    lastMembershipUpdated: {
      description: "When the group's membership last changed, if the payload carried it.",
    },
  },
  args: {
    groupId: '00gFAKEgroup00001',
    description: 'Engineering team — full-time and contract.',
    created: new Date('2022-03-01T12:00:00Z'),
    lastUpdated: new Date('2025-11-14T09:30:00Z'),
  },
} satisfies Meta<typeof GroupMetadataSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every field populated by Okta: the update clocks say how long ago as well as when. */
export const Default: Story = {
  args: { lastMembershipUpdated: new Date('2024-02-20T08:00:00Z') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Membership changed')).toBeInTheDocument();
    await expect(canvas.getAllByText(/· .+ ago$/)).toHaveLength(2);
  },
};

/** No description, and no timestamp reported by Okta. */
export const Minimal: Story = {
  args: {
    description: undefined,
    created: undefined,
    lastUpdated: undefined,
    lastMembershipUpdated: undefined,
  },
};
