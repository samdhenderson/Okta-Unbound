import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import ActivityQueryView from './ActivityQueryView';
import { FIXTURE_NOW, MARCUS, readActivityOf, USER_EVENTS } from './entityActivity.fixtures';

/** Answers every read with Marcus's events from the user fixture. */
const marcusPage = fn(readActivityOf(USER_EVENTS.filter((event) => event.actor?.id === MARCUS.id)));

/**
 * An investigation view, opened from an event's pivot: every event by one
 * actor, in one request, or in one session, over a preset or exact window.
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

/** Everything one person did, opened on the timeline. */
export const ByActor: Story = {
  play: async ({ canvas, args }) => {
    await expect(await canvas.findByTestId('activity-count-line')).toHaveTextContent(/^5 events/);
    await expect(canvas.getByRole('group', { name: /^Timeline\./ })).toBeVisible();
    // The actor is who acted, not the subject: none of their events reads as "Self".
    await expect(canvas.queryByText('Self')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Back to Priya Natarajan' }));
    await expect(args.onBack).toHaveBeenCalledTimes(1);
  },
};

/** An exact window: its offset and the 90-day floor are stated; a reversed window is refused. */
export const ExactWindow: Story = {
  play: async ({ canvas }) => {
    await canvas.findByTestId('activity-count-line');
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Time range' }), 'custom');
    await expect(canvas.getByText(/^Times in UTC/)).toBeVisible();
    const from = canvas.getByLabelText('From');
    await userEvent.clear(from);
    await userEvent.type(from, '2026-12-04T09:00');
    await expect(canvas.getByText('The start must be before the end.')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Read this window' })).toBeDisabled();
  },
};

/** Everything in one request. */
export const ByRequest: Story = {
  args: { pivot: { by: 'transaction', id: 'YFAKEwf02', label: 'the request' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Everything in this request')).toBeVisible();
  },
};
