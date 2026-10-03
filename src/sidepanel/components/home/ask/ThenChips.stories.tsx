import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ThenChips from './ThenChips';

const joe = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };

const meta = {
  title: 'Home/Ask/ThenChips',
  component: ThenChips,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The follow-ups a settled answer offers. Each reads as the question it asks, with `…` ' +
          'where the reader still chooses: a chip carries only what the answer established, never ' +
          'a counterpart picked for the reader.',
      },
    },
  },
  args: {
    chips: [
      { verb: 'compare', slots: { u1: joe }, activeSlot: 'u2' },
      { verb: 'access', slots: { u1: joe }, activeSlot: 'tgt' },
    ],
    onAsk: fn(),
  },
} satisfies Meta<typeof ThenChips>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two follow-ups, each leaving its counterpart open. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Compare Joe Park with …' }),
    );
    await expect(args.onAsk).toHaveBeenCalledWith(args.chips[0]);
  },
};
