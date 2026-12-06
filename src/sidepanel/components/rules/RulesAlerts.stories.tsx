import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RulesAlerts from './RulesAlerts';

const ERROR_TEXT = 'Could not load group rules from Okta.';
const ACTOR_TEXT =
  'The rule change was made, but the audit entry could not name the admin who made it.';

/** The Rules tab's two alerts, reachable here because they are prop-driven. */
const meta = {
  title: 'Components/App screens/Rules/RulesAlerts',
  component: RulesAlerts,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    error: null,
    actorNotice: null,
    onDismissError: fn(),
    onDismissActorNotice: fn(),
  },
} satisfies Meta<typeof RulesAlerts>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The tab's error banner, with its dismiss control. */
export const ErrorBanner: Story = {
  args: { error: ERROR_TEXT },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(ERROR_TEXT);
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss message' }));
    await expect(args.onDismissError).toHaveBeenCalledTimes(1);
  },
};

/** The informational notice shown when a lifecycle write was audited without an actor. */
export const ActorUnavailableNotice: Story = {
  args: { actorNotice: { text: ACTOR_TEXT, type: 'info' } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(ACTOR_TEXT);
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss message' }));
    await expect(args.onDismissActorNotice).toHaveBeenCalledTimes(1);
  },
};

/** Both at once, stacked error first. */
export const Both: Story = {
  args: { error: ERROR_TEXT, actorNotice: { text: ACTOR_TEXT, type: 'info' } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const alerts = canvas.getAllByRole('alert');
    await expect(alerts).toHaveLength(2);
    await expect(alerts[0]).toHaveTextContent(ERROR_TEXT);
    await expect(alerts[1]).toHaveTextContent(ACTOR_TEXT);
    const dismiss = canvas.getAllByRole('button', { name: 'Dismiss message' });
    await userEvent.click(dismiss[0]);
    await userEvent.click(dismiss[1]);
    await expect(args.onDismissError).toHaveBeenCalledTimes(1);
    await expect(args.onDismissActorNotice).toHaveBeenCalledTimes(1);
  },
};

/** The rules load failed on a 5xx: the reason, and Retry wired to the tab's reload. */
export const LoadFailed: Story = {
  args: { loadFailure: { code: 'server', status: 503 }, onRetryLoad: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('The rules did not load.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.onRetryLoad).toHaveBeenCalledTimes(1);
  },
};
