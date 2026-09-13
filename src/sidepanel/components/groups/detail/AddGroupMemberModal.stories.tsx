import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import AddGroupMemberModal from './AddGroupMemberModal';
import type { OktaUser } from '../../../../shared/types';

function makeUser(id: string, firstName: string, lastName: string): OktaUser {
  return {
    id,
    status: 'ACTIVE',
    profile: {
      login: `${firstName.toLowerCase()}@example.com`,
      email: `${firstName.toLowerCase()}@example.com`,
      firstName,
      lastName,
    },
  };
}

const users: OktaUser[] = [
  makeUser('00uFAKE1', 'Ada', 'Lovelace'),
  makeUser('00uFAKE2', 'Grace', 'Hopper'),
  makeUser('00uFAKE3', 'Katherine', 'Johnson'),
];

/** The Group Detail view's Add-member modal: a debounced user type-ahead over the shared Modal. */
const meta = {
  title: 'Groups/AddGroupMemberModal',
  component: AddGroupMemberModal,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          "The Group Detail view's Add-member modal: a debounced user type-ahead over the shared Modal — the group-side mirror of the Users tab's AddToGroupModal.\n\n" +
          'Fully controlled: the parent (via `useAddGroupMember`) owns the query, the debounced results with the current roster already excluded, the searching flags, and the selected user. The confirm button stays disabled until a user is picked.',
      },
    },
  },
  args: {
    isOpen: true,
    groupName: 'Engineering',
    addQuery: '',
    onAddQueryChange: fn(),
    addResults: [],
    isSearchingToAdd: false,
    addSearchError: null,
    selectedUser: null,
    onSelectUser: fn(),
    onClearSelectedUser: fn(),
    isAddingMember: false,
    onClose: fn(),
    onConfirm: fn(),
    addMemberError: null,
  },
  argTypes: {
    isOpen: { description: 'Whether the modal is open.' },
    groupName: {
      description:
        'Name of the group members are being added to; the title falls back to "Group" when absent.',
    },
    addQuery: { description: 'Controlled user type-ahead query.' },
    onAddQueryChange: {
      description: 'Called with the new query string on each keystroke.',
    },
    addResults: {
      description:
        'Current user search results shown in the dropdown, with existing members already excluded.',
    },
    isSearchingToAdd: {
      description: 'True while a debounced user search is in flight (shows the inline spinner).',
    },
    addSearchError: { description: 'Error message from the debounced search, if any.' },
    selectedUser: { description: 'The chosen user, or null when none is selected yet.' },
    onSelectUser: { description: 'Choose a user from the dropdown.' },
    onClearSelectedUser: {
      description: 'Clear the chosen user (the selected-user clear affordance).',
    },
    isAddingMember: {
      description: 'True while the add request is in flight (drives the confirm button spinner).',
    },
    onClose: { description: 'Close the modal (Cancel, Escape, overlay click, or header close).' },
    onConfirm: { description: 'Confirm the add of the selected user.' },
    addMemberError: {
      description: 'Error from a failed add attempt (the mutation, not the search).',
    },
  },
} satisfies Meta<typeof AddGroupMemberModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty type-ahead; the confirm button is disabled until a user is chosen. */
export const Default: Story = {};

/** A query with an open results list; the play function picks the last row, which must be reachable. */
export const WithResults: Story = {
  args: {
    addQuery: 'a',
    addResults: users,
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = await canvas.findByRole('dialog');
    const lastResult = within(dialog).getByRole('button', { name: /Katherine Johnson/ });

    await userEvent.click(lastResult);
    await expect(args.onSelectUser).toHaveBeenCalledWith(users[2]);
  },
};

/** The debounced search is in flight — the inline spinner shows. */
export const Searching: Story = {
  args: {
    addQuery: 'ada',
    isSearchingToAdd: true,
  },
};

/** A user has been chosen; the confirm button is enabled and shows the chip. */
export const UserSelected: Story = {
  args: {
    selectedUser: users[0],
  },
};

/** The add request is in flight — the confirm button shows its loading spinner. */
export const Adding: Story = {
  args: {
    selectedUser: users[0],
    isAddingMember: true,
  },
};

/** The debounced search failed — an inline danger alert shows below the field. */
export const SearchError: Story = {
  args: {
    addQuery: 'ada',
    addSearchError: 'Failed to search users. Please try again.',
  },
};

/** The add mutation itself failed after confirming — a distinct alert from a search failure. */
export const AddError: Story = {
  args: {
    selectedUser: users[0],
    addMemberError: 'Failed to add member.',
  },
};
