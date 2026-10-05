import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import AskTray from './AskTray';
import { INITIAL_ASK_STATE, type AskState } from '../../../ask/reducer';
import type { UseHomeAsk } from '../../../hooks/useHomeAsk';

const joe = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };
const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };
const salesNa = { kind: 'group' as const, id: '00gFAKE0000000000002', name: 'Sales NA' };
const githubApp = { kind: 'app' as const, id: '0oaFAKE0000000000001', name: 'GitHub Enterprise' };

/** A tray's state as `useHomeAsk` would hand it over, with every action a spy. */
function fakeAsk(state: Partial<AskState>, rest: Partial<UseHomeAsk> = {}): UseHomeAsk {
  return {
    state: { ...INITIAL_ASK_STATE, ...state },
    verbs: ['compare'],
    ready: false,
    runOffered: false,
    cost: 'Takes no requests.',
    chips: [],
    history: [],
    suggestions: [],
    attributes: { status: 'loading' },
    retryAttributes: fn(),
    scoped: { kind: 'none' },
    unscope: fn(),
    pickVerb: fn(),
    fill: fn(),
    clear: fn(),
    focusSlot: fn(),
    run: fn(),
    ask: fn(),
    tap: fn(),
    acts: 0,
    ...rest,
  };
}

const meta = {
  title: 'Home/Ask/AskTray',
  component: AskTray,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The band under the sentence, in one mode at a time: the open attribute slot’s picker or ' +
          'a card’s narrower list, the running line, the answer with its follow-ups, a failure, or ' +
          'the questions asked earlier. A user, group or app slot searches in the sentence itself, ' +
          'so it puts nothing here. A picker wins over a shown answer, because opening a slot is ' +
          'the reader moving on.',
      },
    },
  },
  args: {
    ask: fakeAsk(
      { slots: { u1: joe }, activeSlot: 'u2' },
      { suggestions: [{ ref: jon, source: 'pin' }] },
    ),
    pickerId: 'picker',
  },
} satisfies Meta<typeof AskTray>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A user slot open: it searches in the sentence, so the tray is not drawn. */
export const EntitySlotOpen: Story = {
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toBe('');
  },
};

/** A card's narrower list for the open slot is shown here, and fills through the hook. */
export const GrantingGroups: Story = {
  args: {
    ask: fakeAsk(
      { verb: 'compose', slots: {}, activeSlot: 'grp' },
      {
        scoped: {
          kind: 'granting-groups',
          app: githubApp,
          groups: { status: 'ready', items: [salesNa] },
          retry: fn(),
        },
      },
    ),
  },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Sales NA/ }));
    await expect(args.ask.fill).toHaveBeenCalledWith('grp', salesNa);
  },
};

/** No slot open and nothing asked: the tray is not drawn. */
export const Empty: Story = {
  args: { ask: fakeAsk({ activeSlot: null }) },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toBe('');
  },
};
