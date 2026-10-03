import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import AskCard from './AskCard';
import { INITIAL_ASK_STATE, type AskState } from '../../../ask/reducer';
import type { UseHomeAsk } from '../../../hooks/useHomeAsk';

const joe = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };
const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };
const salesNa = { kind: 'group' as const, id: '00gFAKE0000000000002', name: 'Sales NA' };

/** A card's state as `useHomeAsk` would hand it over, with every action a spy. */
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
  title: 'Home/Ask/AskCard',
  component: AskCard,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Home’s Ask card: pick a verb, complete the sentence, run it. The cost of running is ' +
          'printed under the sentence before Run is pressed (ADR-0007), and a scan line crosses ' +
          'the top edge while a run reads. The open page fills its own slot; every counterpart ' +
          'is left for the reader.',
      },
    },
  },
  args: {
    ask: fakeAsk(
      { slots: { u1: joe }, activeSlot: 'u2', provenance: { u1: 'page' } },
      {
        suggestions: [{ ref: jon, source: 'recent' }],
        cost: 'Takes 1 user group-list walk and 1 app-assignment walk.',
      },
    ),
    searchers: {},
    isActive: true,
  },
} satisfies Meta<typeof AskCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page’s user filled; the reader picks who to compare with, in the slot itself. */
export const ChoosingCounterpart: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /Run/ })).toBeDisabled();
    await expect(
      canvas.getByRole('combobox', { name: 'Search users: someone else' }),
    ).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(canvas.getByRole('option', { name: /Jon Ruiz/ }));
    await expect(args.ask.fill).toHaveBeenCalledWith('u2', jon);
  },
};

/** Ready to run. */
export const Ready: Story = {
  args: {
    ask: fakeAsk(
      { slots: { u1: joe, u2: jon }, activeSlot: null },
      { ready: true, cost: 'Takes 2 user group-list walks and 2 app-assignment walks.' },
    ),
  },
};

/** Reading. */
export const Running: Story = {
  args: {
    ask: fakeAsk({
      slots: { u1: joe, u2: jon },
      activeSlot: null,
      run: { status: 'running', progress: { step: 'user-apps', done: 3, total: 4 } },
    }),
  },
};

/** Answered. */
export const Answered: Story = {
  args: {
    ask: fakeAsk({
      slots: { u1: joe, u2: jon },
      activeSlot: null,
      run: {
        status: 'done',
        answer: {
          verb: 'compare',
          a: joe,
          b: jon,
          groups: { onlyA: [salesNa], onlyB: [], shared: 3 },
          completeness: 'complete',
          apps: { onlyA: [], onlyB: [], shared: 2 },
          focus: null,
          established: [joe, jon, salesNa],
        },
      },
    }),
  },
};

/** A required read failed: nothing is stated. */
export const Failed: Story = {
  args: {
    ask: fakeAsk({
      slots: { u1: joe, u2: jon },
      activeSlot: null,
      run: { status: 'failed', reason: 'request-failed' },
    }),
  },
};

/** Nothing open, with questions from earlier. */
export const Earlier: Story = {
  args: {
    ask: fakeAsk(
      { activeSlot: null },
      {
        history: [
          { verb: 'compare', slots: { u1: joe, u2: jon }, askedAt: Date.now() - 3_600_000 },
        ],
      },
    ),
  },
};
