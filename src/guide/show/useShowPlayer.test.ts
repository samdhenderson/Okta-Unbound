/**
 * Tests for useShowPlayer: the guide's once-only beat player.
 *
 * Three shapes, matching the hook's three environments: the **no-motion** path
 * jsdom gets for free (no stylesheet, so `--dur-tell` reads as unset) where the
 * show must land on its last beat in the first render; the **playing** path,
 * enabled by declaring the token, stubbing `IntersectionObserver` and faking
 * timers; and the OS **reduced-motion** preference, driven by a `matchMedia`
 * mock since `src/test/setup.ts` installs none.
 *
 * Every duration asserted here is a multiple of the token this file sets on
 * `documentElement` itself. Nothing mirrors a number from the stylesheet.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useShowPlayer } from './useShowPlayer';

/** The motion scale this file declares; every hold below is a multiple of it. */
const TELL = 100;

/** A minimal `IntersectionObserverEntry` as the hook reads one. */
interface FakeEntry {
  isIntersecting: boolean;
  intersectionRect: { height: number };
  boundingClientRect: { height: number };
  rootBounds: { height: number } | null;
}

/** Installs a controllable IntersectionObserver stub; returns its controls. */
function stubObserver() {
  const created: string[] = [];
  let fire: (entries: FakeEntry[]) => void = () => {};
  let disconnected = false;
  class IO {
    constructor(cb: (entries: FakeEntry[]) => void) {
      created.push('io');
      fire = cb;
    }
    observe() {}
    unobserve() {}
    disconnect() {
      disconnected = true;
    }
  }
  vi.stubGlobal('IntersectionObserver', IO);
  return {
    created,
    isDisconnected: () => disconnected,
    /**
     * Report the stage as `visible` px of an `own`-px stage in a `root`-px
     * viewport. A disconnected observer delivers nothing, as the platform's does.
     */
    report(visible: number, own = 400, root = 800) {
      if (disconnected) return;
      act(() => {
        fire([
          {
            isIntersecting: visible > 0,
            intersectionRect: { height: visible },
            boundingClientRect: { height: own },
            rootBounds: { height: root },
          },
        ]);
      });
    },
  };
}

/** Declare the motion scale the hook probes for. */
function enableMotionScale() {
  document.documentElement.style.setProperty('--dur-tell', `${TELL}ms`);
}

/**
 * Install a `window.matchMedia` mock reporting `matches`, with live listeners
 * so a test can flip the OS preference after mount.
 */
function mockMatchMedia(matches: boolean) {
  const listeners = new Set<() => void>();
  const mql = {
    matches,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql));
  return {
    flip(next: boolean) {
      mql.matches = next;
      act(() => {
        listeners.forEach((fn) => fn());
      });
    },
  };
}

/** Run the hook and hand it a stage element, the way a `Show` does. */
function play(beatCount: number, holds: ReadonlyArray<number | undefined>) {
  const stage = document.createElement('div');
  document.body.appendChild(stage);
  const rendered = renderHook(() => useShowPlayer(beatCount, holds));
  act(() => {
    rendered.result.current.ref(stage);
  });
  return rendered;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.style.removeProperty('--dur-tell');
  document.body.innerHTML = '';
});

describe('useShowPlayer without motion', () => {
  it('lands on the last beat, done, in the first render when no motion scale is loaded', () => {
    const { result } = renderHook(() => useShowPlayer(4, [1, 1, 1]));

    expect(result.current.beat).toBe(3);
    expect(result.current.state).toBe('done');
  });

  it('never builds an observer when there is no motion scale', () => {
    const observer = stubObserver();
    play(3, [1, 1]);

    expect(observer.created).toHaveLength(0);
  });

  it('lands on the last beat at once when the reader prefers reduced motion', () => {
    enableMotionScale();
    mockMatchMedia(true);
    const observer = stubObserver();

    const { result } = play(3, [1, 1]);

    expect(result.current.beat).toBe(2);
    expect(result.current.state).toBe('done');
    expect(observer.created).toHaveLength(0);
  });

  it('finishes a single-beat show without waiting for an observer', () => {
    enableMotionScale();
    const observer = stubObserver();

    const { result } = play(1, []);

    expect(result.current.beat).toBe(0);
    expect(result.current.state).toBe('done');
    expect(observer.created).toHaveLength(0);
  });
});

describe('useShowPlayer with motion', () => {
  it('holds beat 0 until the stage is half on screen, then steps one beat per hold', () => {
    vi.useFakeTimers();
    enableMotionScale();
    const observer = stubObserver();

    const { result } = play(3, [1, 3]);
    expect(result.current.beat).toBe(0);
    expect(result.current.state).toBe('waiting');

    // Off screen, and then only a sliver of the stage showing: still waiting.
    observer.report(0);
    expect(result.current.state).toBe('waiting');
    observer.report(120);
    expect(result.current.state).toBe('waiting');

    observer.report(200);
    expect(result.current.state).toBe('playing');
    expect(result.current.beat).toBe(0);

    act(() => void vi.advanceTimersByTime(TELL));
    expect(result.current.beat).toBe(1);
    expect(result.current.state).toBe('playing');

    act(() => void vi.advanceTimersByTime(3 * TELL));
    expect(result.current.beat).toBe(2);
    expect(result.current.state).toBe('done');
  });

  it('starts a stage taller than the viewport once half the viewport is filled', () => {
    vi.useFakeTimers();
    enableMotionScale();
    const observer = stubObserver();

    const { result } = play(2, [1]);
    // A 2000px stage can never show 1000px of itself in an 800px viewport.
    observer.report(400, 2000, 800);

    expect(result.current.state).toBe('playing');
  });

  it('rests two beats where the holds array has no entry', () => {
    vi.useFakeTimers();
    enableMotionScale();
    const observer = stubObserver();

    const { result } = play(3, []);
    observer.report(200);

    act(() => void vi.advanceTimersByTime(2 * TELL - 1));
    expect(result.current.beat).toBe(0);

    act(() => void vi.advanceTimersByTime(1));
    expect(result.current.beat).toBe(1);

    act(() => void vi.advanceTimersByTime(2 * TELL));
    expect(result.current.beat).toBe(2);
    expect(result.current.state).toBe('done');
  });

  it('stops watching once it has started, so scrolling back does not replay it', () => {
    vi.useFakeTimers();
    enableMotionScale();
    const observer = stubObserver();

    const { result } = play(3, [1, 1]);
    observer.report(200);
    expect(observer.isDisconnected()).toBe(true);

    act(() => void vi.advanceTimersByTime(2 * TELL));
    expect(result.current.beat).toBe(2);
    expect(result.current.state).toBe('done');

    // The stage scrolling back through the viewport reaches a disconnected
    // observer, so nothing replays.
    observer.report(400);
    expect(result.current.beat).toBe(2);
    expect(result.current.state).toBe('done');
  });

  it('keeps its pending timers when a re-render re-runs the effect mid-play', () => {
    vi.useFakeTimers();
    enableMotionScale();
    const media = mockMatchMedia(false);
    const observer = stubObserver();

    // Fresh `holds` on every render, as a chapter building its beats inline does.
    const { result, rerender } = play(3, [1, 1]);
    observer.report(200);
    expect(result.current.state).toBe('playing');

    act(() => void vi.advanceTimersByTime(TELL));
    expect(result.current.beat).toBe(1);

    // The OS preference flipping re-runs the effect mid-show; a plain re-render
    // does too. Neither may cancel the beat already scheduled.
    media.flip(true);
    rerender();

    act(() => void vi.advanceTimersByTime(TELL));
    expect(result.current.beat).toBe(2);
    expect(result.current.state).toBe('done');
  });

  it('clears its pending timers on unmount', () => {
    vi.useFakeTimers();
    enableMotionScale();
    const observer = stubObserver();

    const { result, unmount } = play(3, [1, 1]);
    observer.report(200);
    const beforeUnmount = result.current.beat;
    unmount();

    act(() => void vi.advanceTimersByTime(10 * TELL));
    expect(result.current.beat).toBe(beforeUnmount);
    expect(vi.getTimerCount()).toBe(0);
  });
});
