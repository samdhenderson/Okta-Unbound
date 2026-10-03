import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import Sentence from './Sentence';

const joe = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };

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
          'a `SlotPill` for every hole. Keyed on the verb, so a verb change re-forms it word by word.',
      },
    },
  },
  args: {
    verb: 'compare',
    slots: {},
    activeSlot: 'u1',
    pickerId: 'picker',
    onToggleSlot: fn(),
  },
} satisfies Meta<typeof Sentence>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Compare, nothing chosen yet. */
export const CompareEmpty: Story = {};

/** Compare with the page’s user filled; the counterpart is the reader’s to choose. */
export const CompareCounterpartOpen: Story = {
  args: { slots: { u1: joe }, activeSlot: 'u2' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Joe Park')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: /Choose user/ }));
    await expect(args.onToggleSlot).toHaveBeenCalledWith('u2');
  },
};

/** Access, the user filled and the app open. */
export const Access: Story = {
  args: { verb: 'access', slots: { u1: joe }, activeSlot: 'tgt' },
};
