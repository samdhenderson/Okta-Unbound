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
import { beatAt, beatStart, beatWeights, useShowPlayer } from './useShowPlayer';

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

describe('beat arithmetic for a scrubbed show', () => {
  it('gives each beat a share of the track by its hold, defaulting missing holds', () => {
    expect(beatWeights(3, [1, 3])).toEqual([1, 3, 2]);
  });

  it('maps progress through the track to the beat that owns that stretch', () => {
    const weights = [1, 1, 2];
    expect(beatAt(0, weights)).toBe(0);
    expect(beatAt(0.24, weights)).toBe(0);
    expect(beatAt(0.25, weights)).toBe(1);
    expect(beatAt(0.49, weights)).toBe(1);
    expect(beatAt(0.5, weights)).toBe(2);
    expect(beatAt(1, weights)).toBe(2);
  });

  it('places each beat where its stretch of the track starts', () => {
    const weights = [1, 1, 2];
    expect(beatStart(0, weights)).toBe(0);
    expect(beatStart(1, weights)).toBe(0.25);
    expect(beatStart(2, weights)).toBe(0.5);
    // A seek lands inside the beat it asked for.
    weights.forEach((_, beat) => expect(beatAt(beatStart(beat, weights), weights)).toBe(beat));
  });
});

describe('useShowPlayer scrubbed', () => {
  /** A track the stylesheet has switched to scrubbing, at a given scroll position. */
  function scrubbedTrack(rect: { top: number; height: number }) {
    const track = document.createElement('div');
    track.style.setProperty('--guide-scrub', '1');
    track.getBoundingClientRect = () => new globalThis.DOMRect(0, rect.top, 100, rect.height);
    document.body.appendChild(track);
    return track;
  }

  /** Deliver a scroll and let the frame it schedules run. */
  async function scrollFrame() {
    await act(async () => {
      window.dispatchEvent(new globalThis.Event('scroll'));
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
    });
  }

  it('follows the scroll and never starts the timer', async () => {
    enableMotionScale();
    const observer = stubObserver();
    const viewport = window.innerHeight;
    // A track one screen plus three beat lengths tall, scrolled 0.6 of the way.
    const travel = 3 * 400;
    const track = scrubbedTrack({ top: -0.6 * travel, height: viewport + travel });

    const { result } = renderHook(() => useShowPlayer(4, [2, 2, 2, 2]));
    act(() => result.current.trackRef(track));

    expect(result.current.scrubbing).toBe(true);
    expect(track.hasAttribute('data-scrubbing')).toBe(true);

    // The only observer is the scroll reader's: no timed run was built.
    expect(observer.created).toHaveLength(1);
    observer.report(200);
    await scrollFrame();

    expect(result.current.beat).toBe(2);
    expect(result.current.state).toBe('playing');
    expect(track.style.getPropertyValue('--guide-show-p')).toBe('0.6000');
  });

  it('is not scrubbed when the reader prefers reduced motion, and shows the still', () => {
    enableMotionScale();
    mockMatchMedia(true);
    stubObserver();
    const track = scrubbedTrack({ top: 0, height: 2000 });

    const { result } = renderHook(() => useShowPlayer(3, [1, 1]));
    act(() => result.current.trackRef(track));

    expect(result.current.scrubbing).toBe(false);
    expect(result.current.beat).toBe(2);
    expect(result.current.state).toBe('done');
  });
});
