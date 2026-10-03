import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import AskTray from './AskTray';
import { INITIAL_ASK_STATE, type AskState } from '../../../ask/reducer';
import type { UseHomeAsk } from '../../../hooks/useHomeAsk';

const joe = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };
const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };

/** A tray's state as `useHomeAsk` would hand it over, with every action a spy. */
function fakeAsk(state: Partial<AskState>, rest: Partial<UseHomeAsk> = {}): UseHomeAsk {
  return {
    state: { ...INITIAL_ASK_STATE, ...state },
    verbs: ['compare'],
    ready: false,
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
          'The band under the sentence, in one mode at a time: the open slot’s picker, the running ' +
          'line, the answer with its follow-ups, a failure, or the questions asked earlier. The ' +
          'picker wins over a shown answer, because opening a slot is the reader moving on.',
      },
    },
  },
  args: {
    ask: fakeAsk(
      { slots: { u1: joe }, activeSlot: 'u2' },
      { suggestions: [{ ref: jon, source: 'pin' }] },
    ),
    searchers: {},
    pickerId: 'picker',
    isActive: true,
  },
} satisfies Meta<typeof AskTray>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A slot open: the picker, filling through the hook. */
export const Picking: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Jon Ruiz/ }));
    await expect(args.ask.fill).toHaveBeenCalledWith('u2', jon);
  },
};

/** No slot open and nothing asked: the tray is not drawn. */
export const Empty: Story = {
  args: { ask: fakeAsk({ activeSlot: null }) },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toBe('');
  },
};
