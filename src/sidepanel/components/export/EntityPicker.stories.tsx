import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { z } from 'zod';
import EntityPicker from './EntityPicker';
import type { EntityExport } from '../../export/types';

/** Fake descriptors spanning a whole-org and a search-to-select entity. */
const descriptors: EntityExport[] = [
  {
    id: 'users',
    displayName: 'Users',
    icon: 'user',
    description: 'All users in the org with identity and profile attributes.',
    context: { kind: 'whole-org' },
    endpoint: '/api/v1/users',
    defaultQuery: {},
    schema: z.unknown(),
    columnCatalog: [],
    filter: { kind: 'none' },
  },
  {
    id: 'group-memberships',
    displayName: 'Group Memberships',
    icon: 'users',
    description: 'Members of a specific group you choose.',
    context: {
      kind: 'search-to-select',
      label: 'Group',
      placeholder: 'Search groups…',
      endpoint: (id) => `/api/v1/groups/${id}/users`,
    },
    defaultQuery: {},
    schema: z.unknown(),
    columnCatalog: [],
    filter: { kind: 'none' },
  },
];

/**
 * The Export tab's entity hub — a scrollable list of selectable entity cards
 * (icon + name + description), one per registered descriptor.
 */
const meta = {
  title: 'Export/EntityPicker',
  component: EntityPicker,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          "The Export tab's entity hub: one selectable card (icon + name + description) per " +
          'registered entity descriptor. Selecting a card hands its id back to the tab, which ' +
          'enters the `configure` phase; with no descriptors it renders the shared `EmptyState`.',
      },
    },
  },
  argTypes: {
    descriptors: { description: 'Ordered descriptors to offer, one selectable row each.' },
    onSelect: { description: 'Invoked with the chosen descriptor id when a row is clicked.' },
  },
  args: {
    descriptors,
    onSelect: fn(),
  },
} satisfies Meta<typeof EntityPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The populated hub. */
export const Default: Story = {};

/** Choosing an entity reports its descriptor id — the tab's cue to start configuring. */
export const Selecting: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getAllByRole('button')[0]);
    await expect(args.onSelect).toHaveBeenCalledWith('users');
  },
};

/** No descriptors registered — the empty state. */
export const Empty: Story = {
  args: { descriptors: [] },
};
