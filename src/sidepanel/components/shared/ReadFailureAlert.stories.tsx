import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ReadFailureAlert from './ReadFailureAlert';

/** A failed read: what failed, why, and one recovery wired to the pane's own reload. */
const meta = {
  title: 'Components/Design system/ReadFailureAlert',
  component: ReadFailureAlert,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The one shape a failed read renders in. The second line and whether **Retry** appears both come from a `ReadFailure` reason code (`shared/readFailure`), never from an error message. A reason a retry cannot change (403, 404, another 4xx, an unreadable answer) ships no button. A session that ended shows a quiet wait line; a missing Okta tab shows nothing — the shell states both once.',
      },
    },
  },
  args: {
    subject: 'The app assignments did not load.',
    failure: { code: 'server', status: 503 },
    onRetry: fn(),
  },
} satisfies Meta<typeof ReadFailureAlert>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A 5xx: the reason names the status, and Retry calls the pane's reload. */
export const ServerErrorWithRetry: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Okta returned a server error (503).')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

/** A 429 after the scheduler's own retries: retrying later can succeed. */
export const RateLimited: Story = {
  args: { failure: { code: 'rate-limited' } },
};

/** A 403: the admin role cannot read it, so no Retry is offered. */
export const ForbiddenHasNoRetry: Story = {
  args: { failure: { code: 'forbidden' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Your admin role does not allow this.')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Retry' })).toBeNull();
  },
};

/** Okta answered, but not in a shape the panel reads: a retry gets the same answer. */
export const UnreadableHasNoRetry: Story = {
  args: { failure: { code: 'unreadable' } },
};

/** A 401: the pane waits quietly; the shell carries the sign-in. */
export const SessionEnded: Story = {
  args: { failure: { code: 'session-expired' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Waits for sign-in.')).toBeVisible();
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
};
