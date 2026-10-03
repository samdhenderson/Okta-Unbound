import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import SessionSegment from './SessionSegment';

/** The address bar's trailing session word. */
const meta = {
  title: 'Sidepanel/PanelTop/SessionSegment',
  component: SessionSegment,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The panel’s link to the Okta tab: "Connecting" while the first probe runs, ' +
          '"No Okta tab" with none in the window, a "Reconnect" control when the tab does not ' +
          'answer, a "Sign in" control after a 401, and otherwise "Live".\n\n' +
          'Only states the panel has evidence for. Read-only and a minutes-left countdown are ' +
          'not rendered: nothing reports a role or an expiry time.',
      },
    },
  },
  argTypes: {
    state: { description: 'The session as last reported.' },
    onSignIn: { description: 'Start sign-in on the Okta tab.' },
    onReconnect: { description: 'Reload the Okta tab to re-establish the connection.' },
  },
  args: { state: 'live', onSignIn: fn(), onReconnect: fn() },
} satisfies Meta<typeof SessionSegment>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The session is live. */
export const Live: Story = {};

/** The session ended. */
export const SignedOut: Story = { args: { state: 'signed-out' } };

/** The first probe is still running. */
export const Connecting: Story = { args: { state: 'connecting' } };

/** No Okta tab in this window. */
export const NoOktaTab: Story = { args: { state: 'no-tab' } };

/** The Okta tab exists but does not answer: the remedy is the control. */
export const Unreachable: Story = { args: { state: 'unreachable' } };
