import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import ActivityStatusLine from './ActivityStatusLine';
import { readyState, USER_ITEMS } from './entityActivity.fixtures';

const OLDER = { available: true, reading: false, failed: false, onReadMore: fn() };

/**
 * What an Activity read holds, in one line: a count and since when once the window is read to
 * its start; while older events remain, the count read and how far back it reaches, never a
 * total; while a read runs, which page of how many.
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityStatusLine',
  component: ActivityStatusLine,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    state: readyState(USER_ITEMS),
    shown: USER_ITEMS.length,
    older: { ...OLDER, available: false },
  },
} satisfies Meta<typeof ActivityStatusLine>;

export default meta;
type Story = StoryObj<typeof meta>;

const line = (canvasElement: HTMLElement) =>
  canvasElement.querySelector('[data-testid="activity-status-line"]');

/** The window read to its start: a count and since when. */
export const Whole: Story = {
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent(/^14 events since /);
  },
};

/** Narrowed by filters: how many of how many. */
export const Narrowed: Story = {
  args: { shown: 3 },
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent(/^3 of 14 events since /);
  },
};

/** The opening read is on its second page: no press yet. */
export const Reading: Story = {
  args: {
    older: OLDER,
    state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE', {
      reading: { pages: 1, maxPages: 3, opening: true },
      stopped: null,
    }),
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent('14 events · reading page 2 of 3');
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

/** The read stopped short of the window's start: how far back it reached, no total, the press. */
export const ReachesBackTo: Story = {
  args: { older: OLDER, state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE') },
  play: async ({ canvas, canvasElement, args }) => {
    await expect(line(canvasElement)).toHaveTextContent(/^14 events read · back to .+/);
    await userEvent.click(canvas.getByRole('button', { name: 'Read 3 more pages' }));
    await expect(args.older.onReadMore).toHaveBeenCalledTimes(1);
  },
};

/** Filtered while older events remain: the count is of what was read, and the reach stays. */
export const FilteredPartlyRead: Story = {
  args: { older: OLDER, shown: 3, state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE') },
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent(/^3 of 14 events read · back to .+/);
  },
};
