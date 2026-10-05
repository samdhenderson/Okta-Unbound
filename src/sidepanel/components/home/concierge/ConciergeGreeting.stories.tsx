import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ConciergeGreeting from './ConciergeGreeting';
import { conciergeCards } from '../../../ask/concierge';
import { askText, cardHowText, greetingText, pageLineText } from '../../../ask/copy';
import type { EntityRef } from '../../../ask/slots';
import type { Concierge } from '../../../hooks/useConcierge';

const ENGINEERING: EntityRef = { kind: 'group', id: '00gFAKE0000000000001', name: 'Engineering' };
const JOE: EntityRef = { kind: 'user', id: '00uFAKE0000000000001', name: 'Joe Park' };

/** What `useConcierge` would say for `page`, with a fixed cost sentence. */
function conciergeFor(page: EntityRef | null, memberCount: number | null = null): Concierge {
  return {
    greeting: greetingText(9),
    line: pageLineText(page, page !== null, memberCount),
    settled: true,
    cards: conciergeCards(page).map((card, i) =>
      card.kind === 'pin'
        ? {
            key: `pin:${card.entity.id}`,
            card,
            text: `Pin ${card.entity.name}`,
            how: 'Keeps it on Home until you unpin it. Takes no requests.',
          }
        : {
            key: `${card.ask.verb}:${i}`,
            card,
            text: askText(card.ask),
            how: cardHowText(card.ask, 'One request.'),
          },
    ),
  };
}

/** Find a line as assistive technology reads it: the typed copy is `aria-hidden`. */
const SPOKEN = { ignore: '[aria-hidden="true"], script, style' };

const meta = {
  title: 'Home/Concierge/ConciergeGreeting',
  component: ConciergeGreeting,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The top of Home: a greeting, where the reader is, three questions about the page, and ' +
          'for a new reader the invitation to the guide. The typed show plays once; with motion ' +
          'off it lands whole at once.',
      },
    },
  },
  args: {
    concierge: conciergeFor(ENGINEERING, 1284),
    connected: true,
    show: false,
    onShowDone: fn(),
    invite: false,
    onOpenGuide: fn(),
    onDismissInvite: fn(),
    onChoose: fn(),
  },
} satisfies Meta<typeof ConciergeGreeting>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every open after the first: the words at once, and a card starts its question. */
export const AtRest: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(
        'You’re on Engineering, a group of 1,284 members. What would you like to know?',
        SPOKEN,
      ),
    ).toBeInTheDocument();
    const cards = within(canvas.getByRole('list', { name: 'Suggested questions' }));
    await expect(cards.getAllByRole('listitem')).toHaveLength(3);
    await userEvent.click(cards.getByRole('button', { name: 'Pin Engineering' }));
    await expect(args.onChoose).toHaveBeenCalledWith({ kind: 'pin', entity: ENGINEERING });
    await expect(args.onShowDone).not.toHaveBeenCalled();
  },
};

/** A user's page: each card says what the reader still chooses. */
export const OnAUser: Story = {
  args: { concierge: conciergeFor(JOE) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: 'Find users who share Joe Park’s…' }),
    ).toHaveAccessibleDescription('You pick the attribute; the value is Joe Park’s own.');
  },
};

/** The first run, with motion off: the show lands whole and is reported played. */
export const FirstRun: Story = {
  args: { show: true, invite: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(args.onShowDone).toHaveBeenCalledTimes(1);
    await expect(canvas.getByRole('list', { name: 'Suggested questions' })).toBeInTheDocument();
    await expect(canvas.getByText(/^New to Unbound for Okta\?/)).toBeInTheDocument();
  },
};

/** The invitation stays until it is answered: open the guide, or dismiss it. */
export const GuideInvitation: Story = {
  args: { invite: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Open the user guide' }));
    await expect(args.onOpenGuide).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }));
    await expect(args.onDismissInvite).toHaveBeenCalled();
  },
};

/** Answering the invitation removes the pressed button; focus lands on the greeting. */
export const DismissKeepsFocus: Story = {
  args: { invite: true },
  render: function Render(args) {
    const [invite, setInvite] = useState(args.invite);
    return <ConciergeGreeting {...args} invite={invite} onDismissInvite={() => setInvite(false)} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }));
    await expect(canvas.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    await expect(canvas.getByRole('region', { name: 'Welcome' })).toHaveFocus();
  },
};

/** Pinning removes the Pin card; the pin is announced and focus lands on the greeting. */
export const PinAnnounced: Story = {
  render: function Render(args) {
    const [concierge, setConcierge] = useState(args.concierge);
    return (
      <ConciergeGreeting
        {...args}
        concierge={concierge}
        onChoose={(card) => {
          args.onChoose(card);
          if (card.kind === 'pin') {
            setConcierge({ ...concierge, cards: concierge.cards.filter((c) => c.card !== card) });
          }
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('');
    await userEvent.click(canvas.getByRole('button', { name: 'Pin Engineering' }));
    await expect(canvas.queryByRole('button', { name: 'Pin Engineering' })).toBeNull();
    await expect(canvas.getByRole('status')).toHaveTextContent('Pinned Engineering to Home.');
    await expect(canvas.getByRole('region', { name: 'Welcome' })).toHaveFocus();
  },
};

/** After the reader acts on the page: the greeting and line stay, the cards step aside. */
export const CardsWithheld: Story = {
  args: { showCards: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(
        'You’re on Engineering, a group of 1,284 members. What would you like to know?',
        SPOKEN,
      ),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole('list', { name: 'Suggested questions' })).toBeNull();
  },
};

/** No Okta tab: the orb dims, the line says where questions come from, and no card shows. */
export const NoOktaTab: Story = {
  args: { concierge: conciergeFor(null), connected: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Open a user, a group or an app/, SPOKEN)).toBeInTheDocument();
    await expect(canvas.queryByRole('list', { name: 'Suggested questions' })).toBeNull();
  },
};

/**
 * The typed show with motion on — watch it here; Escape or a tap finishes it.
 * No `play`: an animating story is a showcase, not a test.
 */
export const TypedShow: Story = {
  args: { show: true },
  parameters: { motion: 'on' },
};
