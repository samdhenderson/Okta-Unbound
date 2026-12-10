import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import ActivityStatusLine from './ActivityStatusLine';
import { readyState, USER_ITEMS } from './entityActivity.fixtures';

const OLDER = { available: true, reading: false, failed: false, onReadMore: fn() };

/**
 * What an Activity read holds, in one line: a count and since when once the window is read to
 * its start; while older events remain, the count read and how far back it reaches, never a
 * total; while a read runs, which page it is on (never of how many: later pages may not exist).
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

/** The opening read is on its second page: no total of pages promised, no press yet. */
export const Reading: Story = {
  args: {
    older: OLDER,
    state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE', {
      reading: { pages: 1, maxPages: 3, opening: true },
      stopped: null,
    }),
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent('14 events · reading page 2');
    await expect(line(canvasElement)).not.toHaveTextContent('of 3');
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

/** Reading with nothing landed: only the reading text, no zero count; one announced status. */
export const ReadingNothingLanded: Story = {
  args: {
    shown: 0,
    older: OLDER,
    state: readyState([], '/api/v1/logs?after=FAKE', {
      reading: { pages: 0, maxPages: 3, opening: true },
      stopped: null,
    }),
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent(/^Reading page 1$/);
    await expect(canvasElement).not.toHaveTextContent('0 events');
    await expect(canvas.getAllByRole('status')).toHaveLength(1);
    await expect(canvas.getByRole('status')).toHaveTextContent(/^Reading page 1$/);
  },
};

/** Nothing read and nothing reading: the empty state speaks; the status region stays mounted, empty. */
export const QuietWhenEmpty: Story = {
  args: { shown: 0, state: readyState([]) },
  play: async ({ canvas, canvasElement }) => {
    await expect(line(canvasElement)).toBeNull();
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
  },
};

/** The read stopped short of the window's start: how far back it reached, no total, the press. */
export const ReachesBackTo: Story = {
  args: {
    older: OLDER,
    offersRead: true,
    state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE'),
  },
  play: async ({ canvas, canvasElement, args }) => {
    await expect(line(canvasElement)).toHaveTextContent(/^14 events read · back to .+/);
    await userEvent.click(canvas.getByRole('button', { name: 'Read 3 more pages' }));
    await expect(args.older.onReadMore).toHaveBeenCalledTimes(1);
  },
};

/** The list's foot offers the press (no rows hidden): the line does not repeat it. */
export const PressLivesInTheFoot: Story = {
  args: { older: OLDER, state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE') },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Read 3 more pages' })).toBeNull();
  },
};

/** The count is read once: the visible line is hidden from assistive tech, the status speaks. */
export const AnnouncedOnce: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(line(canvasElement)).toHaveAttribute('aria-hidden', 'true');
    await expect(canvas.getByRole('status')).toHaveTextContent(/^14 events since /);
  },
};

/** Filtered while older events remain: the count is of what was read, and the reach stays. */
export const FilteredPartlyRead: Story = {
  args: { older: OLDER, shown: 3, state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE') },
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent(/^3 of 14 events read · back to .+/);
  },
};
