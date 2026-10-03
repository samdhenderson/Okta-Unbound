import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import Sentence from './Sentence';

const joe = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };
const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };

const meta = {
  title: 'Home/Ask/Sentence',
  component: Sentence,
  tags: ['autodocs'],
  // The tray renders the picker region a pill names; a stand-in keeps that reference real here.
  decorators: [
    (Story) => (
      <>
        <Story />
        <div id="picker" />
      </>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'The Ask question as a sentence, read straight off the verb’s grammar: fixed words, and ' +
          'a control for every hole. A user, group or app hole is its own type-ahead (`SlotField`) ' +
          'until it holds a value, then a `SlotPill`. Keyed on the verb, so a verb change re-forms ' +
          'it word by word.',
      },
    },
  },
  args: {
    verb: 'compare',
    slots: {},
    activeSlot: 'u1',
    pickerId: 'picker',
    onToggleSlot: fn(),
    fields: {
      suggestions: [],
      searchers: {},
      searchEnabled: true,
      takeFocus: false,
      listOpen: true,
      onPick: fn(),
      onClear: fn(),
      onFocusSlot: fn(),
    },
  },
} satisfies Meta<typeof Sentence>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Compare, nothing chosen yet: both users are fields, their placeholder the slot's noun. */
export const CompareEmpty: Story = {
  play: async ({ canvasElement }) => {
    const fields = within(canvasElement).getAllByRole('combobox', { name: /Search users/ });
    await expect(fields).toHaveLength(2);
  },
};

/** Compare with the page’s user filled; the counterpart is the reader’s to type. */
export const CompareCounterpartOpen: Story = {
  args: { slots: { u1: joe }, activeSlot: 'u2' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Joe Park')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('combobox', { name: 'Search users: someone else' }));
    await expect(args.fields.onFocusSlot).toHaveBeenCalledWith('u2');
  },
};

/** Both filled: a filled slot is a pill, and tapping it reopens it. */
export const Filled: Story = {
  args: { slots: { u1: joe, u2: jon }, activeSlot: null },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('combobox', { name: /Search users/ })).not.toBeInTheDocument();
    await userEvent.click(canvas.getAllByRole('button', { name: /Change user/ })[1]);
    await expect(args.onToggleSlot).toHaveBeenCalledWith('u2');
  },
};

/** Access, the user filled and the app open. */
export const Access: Story = {
  args: { verb: 'access', slots: { u1: joe }, activeSlot: 'tgt' },
};
