/**
 * Tests for useHomeAsk — the wiring between the Ask reducer and the panel.
 *
 * What is pinned here is the wiring, not the rules (those are the reducer's and
 * the engines' suites): a run reaches its engine once and settles, a run with no
 * Okta tab fails as `not-connected` without calling anything, a settled question
 * is remembered, the page fills its slot only while Home is on screen, a
 * follow-up landing on a verb with no engine is never offered, and a cheap
 * question the reader completes runs without Run while a costly one waits.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { joe, jon, salesNa } from '../../test/factories/ask';
import type { CompareAnswer } from '../ask/answers';
import type { EntityRef } from '../ask/slots';

const engine = vi.fn();
const runsItself = vi.fn(() => true);
vi.mock('../ask/autoRun', () => ({ runsItself: () => runsItself() }));

vi.mock('../ask/engines', () => ({
  ASK_ENGINES: { compare: (...args: unknown[]) => engine(...args) },
  RUNNABLE_VERBS: ['compare'],
  isRunnable: (verb: string) => verb === 'compare',
}));

vi.mock('./useOktaApi', () => ({
  useOktaApi: () => ({
    makeApiRequest: vi.fn(),
    runOperation: vi.fn(),
    getUserApps: vi.fn(),
    loadQualificationSubject: vi.fn(),
  }),
}));

const record = vi.fn(async () => []);
vi.mock('../ask/historyStore', () => ({
  askHistoryStore: {
    read: vi.fn(async () => []),
    record: (...args: unknown[]) => record(...(args as [])),
    subscribe: () => () => {},
  },
}));

const { useHomeAsk } = await import('./useHomeAsk');

const ORIGIN = 'https://example.okta.com';
const remembered = { pinned: [], recent: [] };

const answer: CompareAnswer = {
  verb: 'compare',
  a: joe,
  b: jon,
  groups: { onlyA: [salesNa], onlyB: [], shared: 1 },
  completeness: 'complete',
  apps: { onlyA: [], onlyB: [], shared: 0 },
  focus: null,
  established: [joe, jon, salesNa],
};

function render(options: { targetTabId?: number | null; isActive?: boolean } = {}) {
  return renderHook(
    (props: { page: EntityRef | null; isActive: boolean }) =>
      useHomeAsk({
        isActive: props.isActive,
        targetTabId: options.targetTabId === undefined ? 1 : options.targetTabId,
        oktaOrigin: ORIGIN,
        page: props.page,
        remembered,
      }),
    {
      initialProps: { page: null as EntityRef | null, isActive: options.isActive ?? true },
    },
  );
}

beforeEach(() => {
  engine.mockReset();
  record.mockClear();
  runsItself.mockReturnValue(true);
});

describe('useHomeAsk', () => {
  it('runs the verb’s engine once, settles, and remembers the question', async () => {
    engine.mockResolvedValue({ kind: 'answer', answer });
    const { result } = render();
    act(() => {
      result.current.fill('u1', joe);
      result.current.fill('u2', jon);
    });
    act(() => result.current.run());

    await waitFor(() => expect(result.current.state.run.status).toBe('done'));
    expect(engine).toHaveBeenCalledTimes(1);
    expect(engine.mock.calls[0]?.[1]).toEqual({ u1: joe, u2: jon });
    expect(record).toHaveBeenCalledWith(ORIGIN, { verb: 'compare', slots: { u1: joe, u2: jon } });
  });

  it('fails as not-connected without calling the engine when no Okta tab is connected', async () => {
    const { result } = render({ targetTabId: null });
    act(() => {
      result.current.fill('u1', joe);
      result.current.fill('u2', jon);
    });
    act(() => result.current.run());

    await waitFor(() =>
      expect(result.current.state.run).toEqual({ status: 'failed', reason: 'not-connected' }),
    );
    expect(engine).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('offers no follow-up that lands on a verb without an engine', async () => {
    engine.mockResolvedValue({ kind: 'answer', answer });
    const { result } = render();
    act(() => {
      result.current.fill('u1', joe);
      result.current.fill('u2', jon);
    });
    act(() => result.current.run());
    await waitFor(() => expect(result.current.state.run.status).toBe('done'));

    // Compare's follow-ups are Access and Compose; neither has an engine here.
    expect(result.current.chips).toEqual([]);
  });

  it('fills the page’s slot only while Home is on screen', () => {
    const { result, rerender } = render({ isActive: false });
    rerender({ page: joe, isActive: false });
    expect(result.current.state.slots).toEqual({});

    rerender({ page: joe, isActive: true });
    expect(result.current.state.slots).toEqual({ u1: joe });
  });

  it('quotes the cost of the sentence as built so far', () => {
    const { result } = render();
    act(() => result.current.fill('u1', joe));
    expect(result.current.cost).toBe('Takes 1 user group-list walk and 1 app-assignment walk.');
  });

  it('runs a question the reader completes when its quote allows, without Run', async () => {
    engine.mockResolvedValue({ kind: 'answer', answer });
    const { result } = render();
    act(() => {
      result.current.fill('u1', joe);
      result.current.fill('u2', jon);
    });

    await waitFor(() => expect(result.current.state.run.status).toBe('done'));
    expect(engine).toHaveBeenCalledTimes(1);
    expect(result.current.runOffered).toBe(false);
  });

  it('offers Run, and does not run, when the quote waits for the reader', () => {
    runsItself.mockReturnValue(false);
    const { result } = render();
    act(() => {
      result.current.fill('u1', joe);
      result.current.fill('u2', jon);
    });

    expect(result.current.state.run.status).toBe('idle');
    expect(result.current.runOffered).toBe(true);
    expect(result.current.cost).toBe('Takes 2 user group-list walks and 2 app-assignment walks.');
    expect(engine).not.toHaveBeenCalled();
  });

  it('lands a complete question without running it when the quote waits', () => {
    runsItself.mockReturnValue(false);
    const { result } = render();
    act(() =>
      result.current.ask({ verb: 'compare', slots: { u1: joe, u2: jon }, activeSlot: null }),
    );

    expect(result.current.state.slots).toEqual({ u1: joe, u2: jon });
    expect(result.current.state.run.status).toBe('idle');
    expect(engine).not.toHaveBeenCalled();
  });

  it('never runs a question the page completed', () => {
    const { result, rerender } = render();
    act(() => result.current.fill('u2', jon));
    rerender({ page: joe, isActive: true });

    expect(result.current.state.slots).toEqual({ u1: joe, u2: jon });
    expect(result.current.state.run.status).toBe('idle');
    expect(result.current.runOffered).toBe(true);
    expect(engine).not.toHaveBeenCalled();
  });

  it('counts the reader’s acts and not the page’s', () => {
    const { result, rerender } = render();
    rerender({ page: joe, isActive: true });
    expect(result.current.acts).toBe(0);
    act(() => result.current.focusSlot('u2'));
    expect(result.current.acts).toBe(1);
  });
});
