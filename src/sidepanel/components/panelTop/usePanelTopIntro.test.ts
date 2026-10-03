import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTRO_SCHEDULE, usePanelTopIntro, type UsePanelTopIntroOptions } from './usePanelTopIntro';

const motion = vi.hoisted(() => ({ available: true, reduced: false }));
vi.mock('../../theme/motion', () => ({ motionAvailable: () => motion.available }));
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => motion.reduced }));

/** When `phase` begins, from the schedule itself. */
function at(phase: string): number {
  const step = INTRO_SCHEDULE.find((s) => s.phase === phase);
  if (!step) throw new Error(`No ${phase} in the schedule`);
  return step.at;
}

function renderIntro(initial: UsePanelTopIntroOptions) {
  return renderHook((props: UsePanelTopIntroOptions) => usePanelTopIntro(props), {
    initialProps: initial,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  motion.available = true;
  motion.reduced = false;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('usePanelTopIntro', () => {
  it('runs pre → spread → gather → absorb → reveal → done on the schedule', () => {
    const { result } = renderIntro({ pending: true });
    expect(result.current.phase).toBe('pre');

    let elapsed = 0;
    for (const { at: start, phase } of INTRO_SCHEDULE) {
      act(() => vi.advanceTimersByTime(start - 1 - elapsed));
      expect(result.current.phase).not.toBe(phase);
      act(() => vi.advanceTimersByTime(1));
      expect(result.current.phase).toBe(phase);
      elapsed = start;
    }
  });

  it('holds at pre while the flag is unread, then plays once it reads "not played"', () => {
    const { result, rerender } = renderIntro({ pending: null });
    act(() => vi.advanceTimersByTime(at('done')));
    expect(result.current.phase).toBe('pre');

    rerender({ pending: true });
    act(() => vi.advanceTimersByTime(at('spread')));
    expect(result.current.phase).toBe('spread');
  });

  it('rests at done once the flag reads "played", and never plays', () => {
    const { result, rerender } = renderIntro({ pending: null });
    rerender({ pending: false });
    expect(result.current.phase).toBe('done');

    act(() => vi.advanceTimersByTime(at('done')));
    expect(result.current.phase).toBe('done');
  });

  it('stays done if the show is marked played before its first phase lands', () => {
    const { result, rerender } = renderIntro({ pending: true });
    rerender({ pending: false });
    expect(result.current.phase).toBe('done');

    act(() => vi.advanceTimersByTime(at('done')));
    expect(result.current.phase).toBe('done');
  });

  it('is not replayed by the greeting still pending after the intro has finished', () => {
    const { result, rerender } = renderIntro({ pending: true });
    act(() => vi.advanceTimersByTime(at('done')));
    expect(result.current.phase).toBe('done');

    rerender({ pending: true });
    act(() => vi.advanceTimersByTime(at('done')));
    expect(result.current.phase).toBe('done');
  });

  it('finishes at once on Escape, and the clock does not resume', () => {
    const { result } = renderIntro({ pending: true });
    act(() => vi.advanceTimersByTime(at('gather')));
    expect(result.current.phase).toBe('gather');

    act(() => {
      window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(result.current.phase).toBe('done');

    act(() => vi.advanceTimersByTime(at('done')));
    expect(result.current.phase).toBe('done');
  });

  it('leaves an Escape a modal already handled', () => {
    const { result } = renderIntro({ pending: true });
    act(() => vi.advanceTimersByTime(at('spread')));

    const handled = new window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    handled.preventDefault();
    act(() => {
      window.dispatchEvent(handled);
    });
    expect(result.current.phase).toBe('spread');
  });

  it('finishes at once on skip — a tap on the chrome', () => {
    const { result } = renderIntro({ pending: true });
    act(() => vi.advanceTimersByTime(at('spread')));
    act(() => result.current.skip());
    expect(result.current.phase).toBe('done');
  });

  it('is done from the first render under reduced motion', () => {
    motion.reduced = true;
    const { result } = renderIntro({ pending: true });
    expect(result.current.phase).toBe('done');
  });

  it('is done from the first render with motion off', () => {
    motion.available = false;
    const { result } = renderIntro({ pending: true });
    expect(result.current.phase).toBe('done');
  });

  it('plays again from the start on replay', () => {
    const { result } = renderIntro({ pending: false });
    expect(result.current.phase).toBe('done');

    act(() => result.current.replay());
    expect(result.current.phase).toBe('pre');

    act(() => vi.advanceTimersByTime(at('spread')));
    expect(result.current.phase).toBe('spread');
    act(() => vi.advanceTimersByTime(at('done') - at('spread')));
    expect(result.current.phase).toBe('done');
  });

  it('replays straight to done under reduced motion', () => {
    motion.reduced = true;
    const { result } = renderIntro({ pending: false });
    act(() => result.current.replay());
    expect(result.current.phase).toBe('done');
  });
});
