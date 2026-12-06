import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import UsersListActionBar from './UsersListActionBar';
import UserSearchBar from './UserSearchBar';

/** The Users search rung's action strip. */
const meta = {
  title: 'Components/App screens/Users/UsersListActionBar',
  component: UsersListActionBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The Users search rung’s strip. The search box is the band’s sub-row, as on every other ' +
          'list rung, and the row holds one verb: **View refusals and lockouts**, which pushes ' +
          'the org-wide report’s own rung. It navigates and reads nothing, so it is `secondary` ' +
          'and the rung has no `primary` — the strip’s module doc enumerates why.\n\n' +
          'The verb is declared only when the host wires a handler; with none, the band is the ' +
          'search and nothing else.',
      },
    },
  },
  args: {
    onOpenReport: fn(),
    search: (
      <UserSearchBar
        searchQuery=""
        onSearchChange={fn()}
        onClear={fn()}
        isSearching={false}
        showClearButton={false}
      />
    ),
  },
  argTypes: {
    search: { description: 'The rung’s search field, rendered as the band’s sub-row.' },
    onOpenReport: {
      description:
        'Push the report of who was refused or locked out today. Omitted, the verb is omitted.',
    },
  },
} satisfies Meta<typeof UsersListActionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The rung as the Users tab renders it: the verb in the row, the search beneath it. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const band = within(within(canvasElement).getByTestId('users-list-action-bar'));

    await expect(band.getByRole('textbox', { name: 'Search users' })).toBeInTheDocument();
    await userEvent.click(band.getByRole('button', { name: 'View refusals and lockouts' }));
    await expect(args.onOpenReport).toHaveBeenCalledOnce();
  },
};

/** The row holds the one verb: no export, no refresh, and no **More** tier to open. */
export const OneVerb: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('button')).toHaveLength(1);
    await expect(canvas.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
  },
};

/** With no handler wired the verb is not declared; the band is the search alone. */
export const SearchOnly: Story = {
  args: { onOpenReport: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole('textbox', { name: 'Search users' })).toBeInTheDocument();
    await expect(canvas.queryAllByRole('button')).toHaveLength(0);
  },
};

/** The 360px floor, the narrowest the side panel opens. */
export const Compact: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
