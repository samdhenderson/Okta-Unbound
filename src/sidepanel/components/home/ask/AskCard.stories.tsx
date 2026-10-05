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
  title: 'Home/Ask/AskCard',
  component: AskCard,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Home’s Ask card: pick a verb and complete the sentence. A cheap question answers ' +
          'itself (ADR-0013); one whose quote could grow with the org waits for Run, its cost ' +
          'printed under the sentence (ADR-0007). A scan line crosses the top edge while a run ' +
          'reads. The open page fills its own slot; every counterpart is left for the reader.',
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

/**
 * The page filled its user and made the counterpart current, but the reader has
 * not opened it: the slot waits, shut, with nothing hanging over the card.
 */
export const PageOpenedSlotWaits: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('combobox', { name: 'Search users: someone else' }),
    ).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByRole('option', { name: /Jon Ruiz/ })).toBeNull();
  },
};

/** The reader opened the counterpart: they pick who to compare with, in the slot itself. */
export const ChoosingCounterpart: Story = {
  args: {
    ask: fakeAsk(
      { slots: { u1: joe }, activeSlot: 'u2', provenance: { u1: 'page' }, pickerFocus: true },
      {
        suggestions: [{ ref: jon, source: 'recent' }],
        cost: 'Takes 1 user group-list walk and 1 app-assignment walk.',
      },
    ),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /Run/ })).toBeNull();
    await expect(
      canvas.getByRole('combobox', { name: 'Search users: someone else' }),
    ).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(canvas.getByRole('option', { name: /Jon Ruiz/ }));
    await expect(args.ask.fill).toHaveBeenCalledWith('u2', jon);
  },
};

/** A complete question whose quote walks a group roster of unknown size: it waits for Run. */
export const WaitsForRun: Story = {
  args: {
    ask: fakeAsk(
      { verb: 'compose', slots: { grp: salesNa }, activeSlot: null },
      {
        verbs: ['compose'],
        ready: true,
        runOffered: true,
        cost: 'Takes 1 membership walk and 1 group-rule walk.',
      },
    ),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Takes 1 membership walk and 1 group-rule walk.'),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: /Run/ }));
    await expect(args.ask.run).toHaveBeenCalledTimes(1);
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
