import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import AppActivityPane from './AppActivityPane';
import { ACTIVITY_ITEMS, ACTIVITY_SINCE } from './appDetail.fixtures';

const ready = {
  kind: 'ready' as const,
  items: ACTIVITY_ITEMS,
  next: null,
  since: ACTIVITY_SINCE,
  loadingMore: false,
  moreFailed: false,
};

/** The app detail rung's Activity pane. */
const meta = {
  title: 'Apps/Detail/AppActivityPane',
  component: AppActivityPane,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'Who changed the app, from the System Log, over its 90 days. The first page is read ' +
          'when the pane is first opened; older pages only on request, with the cost stated.\n\n' +
          'Counts are stated as totals only once the window is exhausted. A role that cannot ' +
          'read the System Log gets an empty state that says so — not an error.',
      },
    },
  },
  args: {
    appLabel: 'Acme CRM',
    state: ready,
    connected: true,
    onLoadMore: fn(),
    onRetry: fn(),
  },
} satisfies Meta<typeof AppActivityPane>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The whole window, read: totals and per-kind filter counts. */
export const Complete: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('activity-count-line')).toHaveTextContent(/^4 events since/);
    await userEvent.click(canvas.getByRole('button', { name: 'Assignments 2' }));
    await expect(canvas.getByTestId('activity-count-line')).toHaveTextContent(/^2 events since/);
  },
};

/** More pages exist: no totals, and the next page offered with its cost. */
export const MorePages: Story = {
  args: { state: { ...ready, next: '/api/v1/logs?after=FAKEcursor' } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByTestId('activity-count-line')).toHaveTextContent(
      '4 events read so far, newest first. Older events are on the next page.',
    );
    await expect(canvas.getByRole('button', { name: 'All' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Show older events' }));
    await expect(args.onLoadMore).toHaveBeenCalledTimes(1);
  },
};

/** Reading the first page. */
export const Loading: Story = { args: { state: { kind: 'loading' } } };

/** Nothing changed in the window. */
export const NoChanges: Story = {
  args: { state: { ...ready, items: [] } },
};

/** The admin role cannot read the System Log. */
export const Forbidden: Story = {
  args: { state: { kind: 'forbidden' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Your admin role can't read the System Log")).toBeVisible();
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
};

/** The read failed. */
export const Failed: Story = { args: { state: { kind: 'failed' } } };

/** No Okta tab connected. */
export const NoTab: Story = { args: { state: { kind: 'idle' }, connected: false } };
