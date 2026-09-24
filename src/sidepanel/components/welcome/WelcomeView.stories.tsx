import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { useEffect, useState } from 'react';
import WelcomeView from './WelcomeView';

/** How long the `Connects` story waits before the panel connects: a beat, not a duration token. */
const CONNECT_AFTER = 900;

/** The side panel's first-run welcome: one card on the canvas, in place of the shell. */
const meta = {
  title: 'Sidepanel/Welcome/WelcomeView',
  component: WelcomeView,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Shown instead of the shell until the reader presses one of its two buttons. ' +
          'Pure render: `useWelcomeGate` decides whether it shows and records the press. ' +
          'The line at the foot has exactly two states, driven by `connectionStatus` and ' +
          '`oktaOrigin`: not connected, or connected to a named hostname.',
      },
    },
  },
  argTypes: {
    connectionStatus: {
      description: 'Whether the panel has a live Okta tab. Only `connected` names a host.',
    },
    oktaOrigin: {
      description: 'Origin of the connected org. Its hostname is parsed with the URL API.',
    },
    onOpenGuide: { description: 'Pressed "Open the user guide".' },
    onDismiss: { description: 'Pressed "Start using it".' },
  },
  args: {
    connectionStatus: 'connected',
    oktaOrigin: 'https://example.okta.com',
    onOpenGuide: fn(),
    onDismiss: fn(),
  },
} satisfies Meta<typeof WelcomeView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A live Okta tab: the foot names the org. "Start using it" reports the dismissal. */
export const Connected: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("Connected to example.okta.com. You're set.")).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Start using it' }));
    await expect(args.onDismiss).toHaveBeenCalledTimes(1);
    await expect(args.onOpenGuide).not.toHaveBeenCalled();
  },
};

/** No Okta tab yet: the foot says what to open. */
export const NotConnected: Story = {
  args: {
    connectionStatus: 'connecting',
    oktaOrigin: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Open an Okta admin tab to connect.')).toBeVisible();
  },
};

/**
 * The arrival, with motion on: the icon's disc settles from small, then the
 * heading, sentence, buttons and connection line rise in one after another.
 * Stories run motion-off by default, so this is the one place the cascade
 * plays. The assertion is the same as `Connected`; the order is the subject.
 */
export const Arrival: Story = {
  parameters: { motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Welcome to Okta Unbound' })).toBeVisible();
    await expect(canvas.getByText("Connected to example.okta.com. You're set.")).toBeVisible();
  },
};

/**
 * The panel connects while the welcome is up. Starts with no Okta tab, then
 * flips to a connected org one beat later: the dot fills and grows on the affirm
 * curve, and the new line rises in where the old one stood. Motion on, so the
 * change is visible rather than a cut.
 */
export const Connects: Story = {
  parameters: { motion: 'on' },
  args: {
    connectionStatus: 'connecting',
    oktaOrigin: null,
  },
  render: function ConnectsHarness(args) {
    const [connected, setConnected] = useState(false);
    useEffect(() => {
      const timer = setTimeout(() => setConnected(true), CONNECT_AFTER);
      return () => clearTimeout(timer);
    }, []);
    return (
      <WelcomeView
        {...args}
        connectionStatus={connected ? 'connected' : args.connectionStatus}
        oktaOrigin={connected ? 'https://example.okta.com' : args.oktaOrigin}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Open an Okta admin tab to connect.')).toBeVisible();
    await expect(
      await canvas.findByText("Connected to example.okta.com. You're set.", undefined, {
        timeout: CONNECT_AFTER * 4,
      }),
    ).toBeVisible();
  },
};
