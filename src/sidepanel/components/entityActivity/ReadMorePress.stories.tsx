import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import ReadMorePress from './ReadMorePress';

/**
 * The one press that reads past where an Activity read stopped, with its cost
 * beside it — offered by the list's foot, the picture's readout and About's
 * withheld lists alike.
 */
const meta = {
  title: 'Components/App screens/Activity/ReadMorePress',
  component: ReadMorePress,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: { older: { available: true, reading: false, failed: false, onReadMore: fn() } },
} satisfies Meta<typeof ReadMorePress>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Older events remain: the press and what it costs. */
export const Offered: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('≤ 3 requests')).toHaveAttribute(
      'title',
      'Up to 3,000 events. Stoppable in the activity bar.',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Read 3 more pages' }));
    await expect(args.older.onReadMore).toHaveBeenCalledTimes(1);
  },
};

/** A read is running: the press waits. */
export const Reading: Story = {
  args: { older: { available: true, reading: true, failed: false, onReadMore: fn() } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: /Read 3 more pages/ })).toBeDisabled();
  },
};

/** The last read failed: said before the cost. */
export const AfterAFailure: Story = {
  args: { older: { available: true, reading: false, failed: true, onReadMore: fn() } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Last read failed. ≤ 3 requests')).toBeVisible();
  },
};

/** Nothing older remains: no press. */
export const NothingOlder: Story = {
  args: { older: { available: false, reading: false, failed: false, onReadMore: fn() } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};
