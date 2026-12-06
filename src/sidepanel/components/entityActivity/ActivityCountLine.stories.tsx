import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import ActivityCountLine from './ActivityCountLine';
import { readyState, USER_ITEMS } from './entityActivity.fixtures';

/**
 * What an Activity read holds: a total once the window is read to its start,
 * else how far back it reaches — and, while a read runs, which page of how many.
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityCountLine',
  component: ActivityCountLine,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    state: readyState(USER_ITEMS),
    shown: USER_ITEMS.length,
    scopeNote: 'Group, app, status, account and factor changes.',
  },
} satisfies Meta<typeof ActivityCountLine>;

export default meta;
type Story = StoryObj<typeof meta>;

const line = (canvasElement: HTMLElement) =>
  canvasElement.querySelector('[data-testid="activity-count-line"]');

/** The window read to its start: a total. */
export const Whole: Story = {
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent(/^14 events since /);
  },
};

/** Narrowed by who acted: how many of how many. */
export const Narrowed: Story = {
  args: { shown: 3 },
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent(/^3 of 14 events since /);
  },
};

/** The opening read is on its second page. */
export const Reading: Story = {
  args: {
    state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE', {
      reading: { pages: 1, maxPages: 3, opening: true },
      stopped: null,
    }),
  },
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent(
      '14 events read so far, newest first. Reading page 2 of up to 3.',
    );
  },
};

/** The read stopped short of the window's start: how far back it reached. */
export const ReachesBackTo: Story = {
  args: { state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE') },
  play: async ({ canvasElement }) => {
    await expect(line(canvasElement)).toHaveTextContent(
      /^14 events read, newest first, back to .+\. Older events were not read\.$/,
    );
  },
};

/** Okta refused the kind's filter: the kind was picked out of everything read, and that is said. */
export const KindRefused: Story = {
  args: {
    state: readyState(USER_ITEMS, '/api/v1/logs?after=FAKE', {
      category: { kind: 'membership', at: 'panel', reason: 'refused' },
    }),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        'Okta refused the Memberships filter, so those events were picked out of every event read.',
      ),
    ).toBeVisible();
  },
};
