import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import OktaContext from './OktaContext';
import { resolveOktaContext, type OktaContextInput } from './resolveOktaContext';
import { FAKE_OFFER, OKTA_AT_REST } from './storyFixtures';

/** The context resolved from `input` over the live, quiet tab. */
const stateOf = (input: Partial<OktaContextInput>) =>
  resolveOktaContext({ ...OKTA_AT_REST, ...input });

/** The chrome bar's Okta context: the live Okta tab, in words, on a blue pill. */
const meta = {
  title: 'Components/App screens/Sidepanel/PanelTop/OktaContext',
  component: OktaContext,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The live Okta tab, stated in words beside its ring: Live, Connecting, No Okta tab, ' +
          'Not connected, Signed out, Rate limited, Throttled, Sync failed. No state is carried ' +
          'by colour alone, and the pill carries no action: the connection banner under the ' +
          'panel top holds the sentence and the one action.\n\n' +
          'When the Okta tab lands on an entity the panel is not showing, the pill grows the ' +
          'offer — "Okta tab: name", Show here and a dismiss — and keeps it until one is ' +
          'pressed or the Okta tab moves on. There is no countdown.',
      },
    },
  },
  argTypes: {
    state: { description: 'The resolved status and ring.' },
    offer: { description: 'The Okta tab’s entity, offered for the panel; omitted otherwise.' },
  },
  args: { state: stateOf({}) },
} satisfies Meta<typeof OktaContext>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The Okta tab is live. */
export const Live: Story = {};

/** The first probe is still running. */
export const Connecting: Story = { args: { state: stateOf({ session: 'connecting' }) } };

/** No Okta tab in this window. */
export const NoOktaTab: Story = { args: { state: stateOf({ session: 'no-tab' }) } };

/** The Okta tab exists but does not answer: the remedy is the link. */
export const Unreachable: Story = { args: { state: stateOf({ session: 'unreachable' }) } };

/** Okta answered a request with a 401. */
export const SignedOut: Story = { args: { state: stateOf({ session: 'signed-out' }) } };

/** The scheduler is waiting out a 429. */
export const RateLimited: Story = { args: { state: stateOf({ traffic: 'cooldown' }) } };

/** The scheduler is holding requests back on a low budget. */
export const Throttled: Story = { args: { state: stateOf({ traffic: 'throttled' }) } };

/** The org snapshot's last sync failed. */
export const SyncFailed: Story = { args: { state: stateOf({ syncFailed: true }) } };

/** The Okta tab moved: the offer stands in for "Live", until it is acted on. */
export const Offer: Story = {
  args: { offer: { name: FAKE_OFFER.name, onShowHere: fn(), onDismiss: fn() } },
  play: async ({ canvasElement, args }) => {
    const offer = within(canvasElement).getByRole('group', { name: 'Okta tab offer' });
    await expect(offer).toHaveTextContent(`Okta tab: ${FAKE_OFFER.name}`);
    await userEvent.click(within(offer).getByRole('button', { name: 'Show here' }));
    await expect(args.offer?.onShowHere).toHaveBeenCalledOnce();
    await userEvent.click(within(offer).getByRole('button', { name: 'Dismiss the offer' }));
    await expect(args.offer?.onDismiss).toHaveBeenCalledOnce();
  },
};

/** A long offer at the 360px floor: the name truncates first, and Show here shrinks to fit. */
export const OfferNarrow: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
  args: {
    offer: {
      name: 'engineering.platform.infrastructure.on-call',
      onShowHere: fn(),
      onDismiss: fn(),
    },
  },
};

/** An offer while signed out: the problem keeps its words, and the name truncates. */
export const OfferWhileSignedOut: Story = {
  args: {
    state: stateOf({ session: 'signed-out' }),
    offer: {
      name: 'engineering.platform.infrastructure.on-call',
      onShowHere: fn(),
      onDismiss: fn(),
    },
  },
};
