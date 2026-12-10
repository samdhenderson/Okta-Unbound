import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import ActivityQueryView from './ActivityQueryView';
import { FIXTURE_NOW, MARCUS, readActivityOf, USER_EVENTS } from './entityActivity.fixtures';

/** Answers every read with Marcus's events from the user fixture. */
const marcusPage = fn(readActivityOf(USER_EVENTS.filter((event) => event.actor?.id === MARCUS.id)));

/**
 * An investigation view, opened from an event's pivot: the events of one actor, one
 * request or one session, over a preset or exact window, at the range of the pane it
 * was opened from.
 */
const meta = {
  title: 'Components/App screens/Activity/ActivityQueryView',
  component: ActivityQueryView,
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
  },
  args: {
    pivot: { by: 'actor', id: MARCUS.id, label: MARCUS.displayName, actorType: 'User' },
    onBack: fn(),
    onPivot: fn(),
    readActivity: marcusPage,
    connected: true,
    isActive: true,
    backLabel: 'Priya Natarajan',
    now: () => FIXTURE_NOW,
  },
} satisfies Meta<typeof ActivityQueryView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One person's events, opened on the histogram. */
export const ByActor: Story = {
  play: async ({ canvas, args }) => {
    await expect(await canvas.findByTestId('activity-status-line')).toHaveTextContent(/^5 events/);
    await expect(canvas.getByRole('heading', { name: "Marcus Lee's events" })).toBeVisible();
    await expect(canvas.getByRole('slider', { name: 'Events over time' })).toBeVisible();
    // The actor is who acted, not the subject: none of their events reads as "Self".
    await expect(canvas.queryByText('Self')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Back to Priya Natarajan' }));
    await expect(args.onBack).toHaveBeenCalledTimes(1);
  },
};

/** An exact window: its offset and the 90-day floor are stated; a reversed window is refused. */
export const ExactWindow: Story = {
  play: async ({ canvas }) => {
    await canvas.findByTestId('activity-status-line');
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Time range' }), 'custom');
    await expect(canvas.getByText(/^Times in UTC/)).toBeVisible();
    const from = canvas.getByLabelText('From');
    await userEvent.clear(from);
    await userEvent.type(from, '2026-12-04T09:00');
    await expect(canvas.getByText('The start must be before the end.')).toBeVisible();
    await expect(canvas.getByLabelText('To')).toBeInvalid();
    await expect(canvas.getByRole('button', { name: 'Read this window' })).toBeDisabled();
  },
};

/** One request's events; its raw id is small, truncated and carries the whole id in `title`. */
export const ByRequest: Story = {
  args: { pivot: { by: 'transaction', id: 'YFAKEwf02', label: 'the request' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: "This request's events" })).toBeVisible();
    await expect(canvas.getByText('YFAKEwf02')).toHaveAttribute('title', 'YFAKEwf02');
  },
};

/** Opened from a pane on 7 days, it reads 7 days, not 90. */
export const AtThePanesRange: Story = {
  args: { initialRange: { kind: 'preset', preset: '7d' } },
  play: async ({ canvas, args }) => {
    await canvas.findByTestId('activity-status-line');
    await expect(canvas.getByRole('combobox', { name: 'Time range' })).toHaveValue('7d');
    const [{ window }] = (args.readActivity as ReturnType<typeof fn>).mock.calls[0];
    const days = (Date.parse(window.until) - Date.parse(window.since)) / 86_400_000;
    await expect(days).toBeCloseTo(7, 1);
  },
};

/**
 * A kind pressed on the histogram narrows what is already read: no new read, the other kind
 * pills stay, and pressing the kind again widens the list.
 */
export const KindPillNarrowsInMemory: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId('activity-status-line')).toHaveTextContent(/^5 events/);
    const kinds = within(canvas.getByRole('group', { name: 'Kinds' }));
    const names = () => kinds.getAllByRole('button').map((button) => button.textContent);
    const before = names();
    expect(before.length).toBeGreaterThan(1);
    const reads = marcusPage.mock.calls.length;
    await userEvent.click(kinds.getAllByRole('button')[0]);
    await waitFor(() =>
      expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/^\d of 5 events/),
    );
    await expect(marcusPage.mock.calls.length).toBe(reads);
    await expect(names()).toEqual(before);
    await userEvent.click(kinds.getAllByRole('button')[0]);
    await waitFor(() =>
      expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/^5 events/),
    );
    await expect(marcusPage.mock.calls.length).toBe(reads);
  },
};
