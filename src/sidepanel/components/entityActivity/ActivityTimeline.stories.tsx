import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import ActivityTimeline from './ActivityTimeline';
import { FIXTURE_WINDOW, GROUP_ITEMS, USER_ITEMS } from './entityActivity.fixtures';

/** The events read, per time bucket, in one lane per kind of actor, with a brush. */
const meta = {
  title: 'Components/App screens/Activity/ActivityTimeline',
  component: ActivityTimeline,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    items: USER_ITEMS,
    window: FIXTURE_WINDOW,
    unreadBefore: null,
    brush: null,
    onBrush: fn(),
    marker: null,
    older: { available: false, reading: false, failed: false, onReadMore: fn() },
  },
} satisfies Meta<typeof ActivityTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The whole window read. The arrow keys choose a window; Escape clears it. */
export const Complete: Story = {
  play: async ({ canvas, args }) => {
    const plot = canvas.getByRole('group', { name: /^Timeline\./ });
    plot.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(args.onBrush).toHaveBeenCalledTimes(1);
    const [brush] = (args.onBrush as ReturnType<typeof fn>).mock.calls[0] as [
      { from: number; to: number },
    ];
    // One bucket — a day, on the 90-day window — ending before the window does.
    await expect(brush.to - brush.from).toBe(86_400_000 - 1);
  },
};

/** Older events remain: the part not read is hatched and offered as *Read 3 more pages*. */
export const PartlyRead: Story = {
  args: {
    items: USER_ITEMS.slice(0, 9),
    unreadBefore: Date.parse(USER_ITEMS[8].published),
    older: { available: true, reading: false, failed: false, onReadMore: fn() },
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Read 3 more pages' }));
    await expect(args.older.onReadMore).toHaveBeenCalledTimes(1);
  },
};

/** A window brushed, and a row's time marked. */
export const Brushed: Story = {
  args: {
    items: GROUP_ITEMS,
    brush: {
      from: Date.parse(FIXTURE_WINDOW.until) - 3 * 86_400_000,
      to: Date.parse(FIXTURE_WINDOW.until),
    },
    marker: GROUP_ITEMS[0].published,
  },
};
