import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SlotPicker from './SlotPicker';

const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };
const ana = { kind: 'user' as const, id: '00uFAKE0000000000003', name: 'Ana Silva' };

const meta = {
  title: 'Home/Ask/SlotPicker',
  component: SlotPicker,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The picker for one entity slot. It suggests what the reader has been near — the open ' +
          'page, pins, recents — and never fills the slot itself: the reader taps, or types to ' +
          'search with the same type-ahead the jump bar uses.',
      },
    },
  },
  args: {
    id: 'picker',
    kind: 'user',
    suggestions: [
      { ref: jon, source: 'pin' },
      { ref: ana, source: 'recent' },
    ],
    enabled: true,
    autoFocus: true,
    filled: false,
    onPick: fn(),
    onClear: fn(),
  },
} satisfies Meta<typeof SlotPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Pins and recents offered as taps. */
export const Suggestions: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Jon Ruiz/ }));
    await expect(args.onPick).toHaveBeenCalledWith(jon);
  },
};

/** Nothing to suggest yet. */
export const NothingToSuggest: Story = {
  args: { suggestions: [] },
};

/** A typed search, answered. */
export const SearchResults: Story = {
  args: {
    suggestions: [],
    search: async () => [
      { kind: 'user', id: ana.id, name: ana.name, secondary: 'ana@example.com' },
    ],
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search users' }), 'ana');
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Ana Silva' }, { timeout: 3000 }),
    );
    await expect(args.onPick).toHaveBeenCalledWith(ana);
  },
};

/** A filled slot can be cleared from here. */
export const Filled: Story = {
  args: { filled: true },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Clear user' }));
    await expect(args.onClear).toHaveBeenCalledTimes(1);
  },
};
