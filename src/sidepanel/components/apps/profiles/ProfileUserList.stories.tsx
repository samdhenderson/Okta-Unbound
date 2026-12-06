import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent } from 'storybook/test';
import ProfileUserList from './ProfileUserList';
import { PROFILES_RESULTS } from './profiles.fixtures';

const fits = PROFILES_RESULTS.kind === 'asserted' ? PROFILES_RESULTS.fits : [];

/** The people a Profiles section names: three, then *Show all* in place. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/ProfileUserList',
  component: ProfileUserList,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    users: fits[0]?.users ?? [],
    label: 'Users Sales EMEA fits',
  },
} satisfies Meta<typeof ProfileUserList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three people: all shown, no *Show all*. */
export const Few: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
    await expect(canvas.queryByRole('button', { name: /Show all/ })).toBeNull();
  },
};

/** More than three: the rest on request. */
export const Many: Story = {
  args: {
    users: Array.from({ length: 5 }, (_, index) => ({
      id: `00uFAKE00000000000${10 + index}`,
      person: {
        login: `person${index}@example.com`,
        firstName: 'Person',
        lastName: String(index + 1),
        email: `person${index}@example.com`,
      },
    })),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
    await userEvent.click(canvas.getByRole('button', { name: 'Show all 5 users' }));
    await expect(canvas.getAllByRole('listitem')).toHaveLength(5);
    // The control unmounted itself; focus lands on the list it opened.
    await expect(canvas.getByRole('list')).toHaveFocus();
  },
};

/** A person the scan has no name for shows their id, in mono. */
export const Unnamed: Story = {
  args: { users: [{ id: '00uFAKE0000000000042', person: null }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('00uFAKE0000000000042')).toBeVisible();
  },
};
