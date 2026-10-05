/**
 * Tests for useGrowFrom: the panel's clip starts as the opener's column along
 * its top edge and opens to the whole panel, timed by the motion tokens; with
 * motion unavailable or reduced, nothing animates.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const motion = { available: true };
vi.mock('../theme/motion', () => ({
  motionAvailable: () => motion.available,
  readDurationMs: () => 220,
  readEasing: () => 'ease-entrance-token',
}));
const reduced = { value: false };
vi.mock('./useReducedMotion', () => ({ useReducedMotion: () => reduced.value }));

const { useGrowFrom } = await import('./useGrowFrom');

function boxes() {
  const panel = document.createElement('span');
  const opener = document.createElement('input');
  panel.getBoundingClientRect = () => ({ left: 0, right: 400, top: 40, bottom: 140 }) as DOMRect;
  opener.getBoundingClientRect = () => ({ left: 100, right: 250, top: 10, bottom: 40 }) as DOMRect;
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  panel.animate = animate as unknown as HTMLElement['animate'];
  return { panel: { current: panel }, opener: { current: opener }, animate };
}

beforeEach(() => {
  motion.available = true;
  reduced.value = false;
});

describe('useGrowFrom', () => {
  it('grows from the opener’s column to the whole panel when it opens', () => {
    const { panel, opener, animate } = boxes();
    const hook = renderHook(({ open }) => useGrowFrom(panel, opener, open), {
      initialProps: { open: false },
    });
    expect(animate).not.toHaveBeenCalled();

    hook.rerender({ open: true });
    expect(animate).toHaveBeenCalledTimes(1);
    const [frames, timing] = animate.mock.calls[0] as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ];
    expect(frames[0]?.clipPath).toMatch(/^inset\(0 150px calc\(100% - 1px\) 100px round /);
    expect(frames[1]?.clipPath).toMatch(/^inset\(0 0 0 0 round /);
    expect(timing).toEqual({ duration: 220, easing: 'ease-entrance-token' });
  });

  it('does not animate under reduced motion', () => {
    reduced.value = true;
    const { panel, opener, animate } = boxes();
    renderHook(() => useGrowFrom(panel, opener, true));
    expect(animate).not.toHaveBeenCalled();
  });

  it('does not animate without the motion scale', () => {
    motion.available = false;
    const { panel, opener, animate } = boxes();
    renderHook(() => useGrowFrom(panel, opener, true));
    expect(animate).not.toHaveBeenCalled();
  });
});
