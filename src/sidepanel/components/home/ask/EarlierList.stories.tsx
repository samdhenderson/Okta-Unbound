import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import EarlierList from './EarlierList';

const joe = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };
const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };
const HOUR = 60 * 60 * 1000;

const meta = {
  title: 'Home/Ask/EarlierList',
  component: EarlierList,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Questions recently asked in this org. Only the question is kept, never its answer, so ' +
          'asking again reads again.',
      },
    },
  },
  args: {
    entries: [
      { verb: 'compare', slots: { u1: joe, u2: jon }, askedAt: Date.now() - 2 * HOUR },
      { verb: 'compare', slots: { u1: jon, u2: joe }, askedAt: Date.now() - 50 * HOUR },
    ],
    onAsk: fn(),
  },
} satisfies Meta<typeof EarlierList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two questions from earlier. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getAllByRole('button', { name: 'Ask again' })[0] as HTMLElement,
    );
    await expect(args.onAsk).toHaveBeenCalledWith(args.entries[0]);
  },
};
