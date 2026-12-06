import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ConnectionBanner from './ConnectionBanner';

/** The one band under the panel top that says what to do about the Okta connection. */
const meta = {
  title: 'Components/App screens/Sidepanel/PanelTop/ConnectionBanner',
  component: ConnectionBanner,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'One sentence and at most one action per connection state, under the panel top. The Okta pill states the status word; this band carries the sentence and the action. Renders nothing while the connection is live or connecting.',
      },
    },
  },
  args: { session: 'signed-out', onReload: fn(), onSignIn: fn() },
} satisfies Meta<typeof ConnectionBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The session ended: Sign in reloads the Okta tab and brings it to the front. */
export const SignedOut: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Your Okta session ended/)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }));
    await expect(args.onSignIn).toHaveBeenCalledTimes(1);
    await expect(args.onReload).not.toHaveBeenCalled();
  },
};

/** The Okta tab stopped answering: one action, reload it. */
export const Unreachable: Story = {
  args: { session: 'unreachable' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Reload Okta tab' }));
    await expect(args.onReload).toHaveBeenCalledTimes(1);
  },
};

/** No Okta tab: the sentence is the instruction, so there is no button. */
export const NoTab: Story = {
  args: { session: 'no-tab' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/No Okta admin tab in this window/)).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

/** Live: nothing to say, so nothing renders. */
export const Live: Story = {
  args: { session: 'live' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('status')).toBeNull();
  },
};
