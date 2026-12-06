import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import GroupName from './GroupName';
import { G_EMEA, resolveProfilesGroupName } from './profiles.fixtures';

/** A group named as the snapshot names it, or its id in mono. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/GroupName',
  component: GroupName,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: { groupId: G_EMEA, resolveGroupName: resolveProfilesGroupName },
} satisfies Meta<typeof GroupName>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The snapshot holds the name. */
export const Named: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Sales EMEA')).toBeVisible();
  },
};

/** The snapshot holds no name: the id, never dressed up as one. */
export const IdOnly: Story = {
  args: { groupId: '00gFAKE0000000000099' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('00gFAKE0000000000099')).toBeVisible();
  },
};
