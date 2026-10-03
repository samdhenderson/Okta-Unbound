/**
 * Tests for useTypewriter — the first-run greeting's character reveal.
 *
 * Two shapes, as with `useCountUp`: the **instant** path jsdom gets for free (no
 * stylesheet), where the whole string must be visible in the same render; and the
 * **typed** path, enabled by declaring the tokens and pumping
 * `requestAnimationFrame` by hand.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useTypewriter } from './useTypewriter';

let frames: FrameRequestCallback[] = [];
let now = 0;

function installFrameClock() {
  frames = [];
  now = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    // Cancelling drops the queued frame, as the browser would.
    frames[id - 1] = () => {};
  });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
}

function advance(ms: number) {
  now += ms;
  const queued = frames;
  frames = [];
  act(() => {
    queued.forEach((cb) => cb(now));
  });
}

function enableMotionScale() {
  document.documentElement.style.setProperty('--dur-tell', '500ms');
  document.documentElement.style.setProperty('--stagger-char', '10ms');
}

describe('useTypewriter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty('--dur-tell');
    document.documentElement.style.removeProperty('--stagger-char');
  });

  describe('instant path', () => {
    it('shows the whole string on the first render when the motion scale is absent', () => {
      const { result } = renderHook(() => useTypewriter('Good morning.'));
      expect(result.current).toMatchObject({ visible: 'Good morning.', done: true });
    });

    it('shows nothing while held, then everything the render the hold lifts', () => {
      const { result, rerender } = renderHook(({ start }) => useTypewriter('Hello', { start }), {
        initialProps: { start: false },
      });
      expect(result.current).toMatchObject({ visible: '', done: false });
      rerender({ start: true });
      expect(result.current).toMatchObject({ visible: 'Hello', done: true });
    });
  });

  describe('typed path', () => {
    it('reveals one character per step and finishes on the last one', () => {
      enableMotionScale();
      installFrameClock();
      const { result } = renderHook(() => useTypewriter('Hello'));
      expect(result.current.visible).toBe('');

      advance(0);
      advance(30);
      expect(result.current.visible).toBe('Hel');
      expect(result.current.done).toBe(false);

      advance(20);
      expect(result.current).toMatchObject({ visible: 'Hello', done: true });
    });

    it('skips to the end at once, and a late frame cannot pull it back', () => {
      enableMotionScale();
      installFrameClock();
      const { result } = renderHook(() => useTypewriter('Good afternoon.'));
      advance(0);
      advance(20);
      expect(result.current.visible).toBe('Go');

      act(() => result.current.skip());
      expect(result.current).toMatchObject({ visible: 'Good afternoon.', done: true });

      advance(10);
      expect(result.current.visible).toBe('Good afternoon.');
    });

    it('restarts for a new string, which is never born skipped', () => {
      enableMotionScale();
      installFrameClock();
      const { result, rerender } = renderHook(({ text }) => useTypewriter(text), {
        initialProps: { text: 'One' },
      });
      act(() => result.current.skip());
      expect(result.current.done).toBe(true);

      rerender({ text: 'Two lines' });
      expect(result.current).toMatchObject({ visible: '', done: false });
    });
  });
});
