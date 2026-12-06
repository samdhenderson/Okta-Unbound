import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { ComponentProps, FC } from 'react';
import AddGroupMemberModal from './AddGroupMemberModal';
import { useBulkTargetList } from '../../../hooks/useBulkTargetList';
import type { TargetLookupApi } from '../../../hooks/bulkTargets';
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
  title: 'Components/App screens/Groups/AddGroupMemberModal',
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
    addSearchFailure: null,
    selectedUser: null,
    onSelectUser: fn(),
    onClearSelectedUser: fn(),
    isAddingMember: false,
    onClose: fn(),
    onConfirm: fn(),
    addMemberFailure: null,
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
    addSearchFailure: {
      description: 'Why the debounced search failed, as a reason code, if it did.',
    },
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
    addMemberFailure: {
      description:
        'Why a failed add attempt failed, as a reason code (the mutation, not the search).',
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
    addSearchFailure: { code: 'transport' },
  },
};

/** The add mutation itself failed after confirming — a distinct alert from a search failure. */
export const AddError: Story = {
  args: {
    selectedUser: users[0],
    addMemberFailure: { code: 'forbidden' },
  },
};

/** Canned `search=` answers for the paste stories — placeholders only. */
const PASTE_ANSWERS: Record<string, OktaUser[]> = {
  'profile.login eq "ada@example.com"': [makeUser('00uFAKEP1', 'Ada', 'Lovelace')],
  'profile.login eq "grace@example.com"': [makeUser('00uFAKEP2', 'Grace', 'Hopper')],
  'profile.email eq "shared@example.com"': [
    makeUser('00uFAKEP3', 'Twin', 'One'),
    makeUser('00uFAKEP4', 'Twin', 'Two'),
  ],
};

/** A fake scheduler client: one answer per request, nothing leaves the story. */
const pasteApi: TargetLookupApi = {
  makeApiRequest: (async (endpoint: string) => {
    const expression = decodeURIComponent(endpoint.split('search=')[1].split('&')[0]);
    return { success: true, data: PASTE_ANSWERS[expression] ?? [] };
  }) as unknown as TargetLookupApi['makeApiRequest'],
  runOperation: (async (
    _name: string,
    items: unknown[],
    task: (item: unknown, index: number) => Promise<unknown>,
  ) => {
    for (let index = 0; index < items.length; index += 1) await task(items[index], index);
    return {
      results: [],
      total: items.length,
      completed: items.length,
      failed: 0,
      skipped: 0,
      stoppedByError: false,
      cancelled: false,
    };
  }) as unknown as TargetLookupApi['runOperation'],
};

/** The dialog with its paste mode wired to a live `useBulkTargetList`. */
const PasteHarness: FC<ComponentProps<typeof AddGroupMemberModal>> = (args) => {
  const list = useBulkTargetList({ api: pasteApi, memberIds: new Set() });
  return <AddGroupMemberModal {...args} paste={{ list, onAdd: fn() }} />;
};

/**
 * Paste a list: logins looked up at one request each; the misses offered a
 * separately priced search by email, which finds two people sharing one —
 * flagged, never picked.
 */
export const PasteAList: Story = {
  render: (args) => <PasteHarness {...args} />,
  play: async () => {
    const body = within(document.body);
    await userEvent.click(body.getByRole('tab', { name: 'Paste a list' }));
    await userEvent.type(
      body.getByLabelText('Logins or emails, one per line'),
      'ada@example.com{enter}grace@example.com{enter}shared@example.com{enter}j.doe@example.com',
    );
    await expect(body.getByText(/Looking them up by login takes 4 requests\./)).toBeInTheDocument();
    await userEvent.click(body.getByRole('button', { name: 'Look up' }));
    await expect(await body.findByText('To add · 2')).toBeInTheDocument();
    await userEvent.click(body.getByRole('button', { name: 'Search 2 emails' }));
    await expect(
      await body.findByText('Email shared by more than one person · 1'),
    ).toBeInTheDocument();
  },
};

/** The same, at the 360px floor. */
export const PasteAListAt360: Story = {
  ...PasteAList,
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
