/**
 * Unit tests for Timeline A's input: a press selects a bucket or clears inside the
 * selection, a drag brushes and selects on release, a taken-back drag commits nothing,
 * a diamond opens its event, and the keys preview, commit, zoom and clear.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { KeyboardEvent, PointerEvent } from 'react';

type Key = KeyboardEvent<HTMLElement>;
import { buildHistogram, GUTTER_PX } from '../../activity/activityHistogram';
import { useHistogramInput, diamondAt } from './useHistogramInput';

const HOUR = 3_600_000;
const SINCE = Date.parse('2026-12-03T00:00:00.000Z');
const window = {
  since: new Date(SINCE).toISOString(),
  until: new Date(SINCE + 24 * HOUR).toISOString(),
};
const item = (id: string, at: number, typeTier: 1 | 2 | 3 = 3) =>
  ({ id, at, kind: 'signin', outcomeClass: 'landed', typeTier }) as const;
const H = buildHistogram(
  [item('solo', SINCE + 2 * HOUR, 1), item('a', SINCE + 5 * HOUR), item('b', SINCE + 5 * HOUR + 1)],
  window,
  448,
  { readFrom: SINCE, complete: true },
);
/** The client x at the middle of bucket `i`. */
const xOfBucket = (i: number) => GUTTER_PX + ((i + 0.5) / H.buckets.length) * H.plotPx;

const pointer = (x: number, over: Partial<PointerEvent> = {}) =>
  ({
    clientX: x,
    clientY: 40,
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    button: 0,
    currentTarget: { setPointerCapture: () => undefined },
    ...over,
  }) as unknown as PointerEvent<HTMLElement>;
const key = (k: string, over: Partial<Key> = {}) => {
  const preventDefault = vi.fn();
  return { event: { key: k, preventDefault, ...over } as unknown as Key, preventDefault };
};

function setup(selected: { from: number; to: number } | null = null, zoomDepth = 0) {
  const calls = {
    onSelect: vi.fn(),
    onOpenItem: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onZoomReset: vi.fn(),
  };
  const box = { current: { getBoundingClientRect: () => ({ left: 0, top: 0 }) } as HTMLElement };
  const hook = renderHook(() =>
    useHistogramInput({ histogram: H, selected, box, zoomDepth, ...calls }),
  );
  return { ...hook, ...calls };
}

describe('pointer', () => {
  it('selects the bucket under a press', () => {
    const { result, onSelect } = setup();
    const i = 20;
    act(() => result.current.handlers.onPointerDown?.(pointer(xOfBucket(i))));
    act(() => result.current.handlers.onPointerUp?.(pointer(xOfBucket(i))));
    expect(onSelect).toHaveBeenCalledWith({ from: H.buckets[i].start, to: H.buckets[i].end });
  });

  it('clears when the press falls inside the selection', () => {
    const { result, onSelect } = setup({ from: H.buckets[18].start, to: H.buckets[22].end });
    act(() => result.current.handlers.onPointerDown?.(pointer(xOfBucket(20))));
    act(() => result.current.handlers.onPointerUp?.(pointer(xOfBucket(20))));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('brushes a drag live and selects the snapped range on release', () => {
    const { result, onSelect } = setup();
    act(() => result.current.handlers.onPointerDown?.(pointer(xOfBucket(30))));
    act(() => result.current.handlers.onPointerMove?.(pointer(xOfBucket(24))));
    expect(result.current.brushing).toBe(true);
    expect(result.current.preview).toEqual({
      from: H.buckets[24].start,
      to: H.buckets[30].end,
    });
    expect(onSelect).not.toHaveBeenCalled();
    act(() => result.current.handlers.onPointerUp?.(pointer(xOfBucket(24))));
    expect(onSelect).toHaveBeenCalledWith({ from: H.buckets[24].start, to: H.buckets[30].end });
  });

  it('commits nothing when the browser takes the drag back', () => {
    const { result, onSelect } = setup();
    act(() => result.current.handlers.onPointerDown?.(pointer(xOfBucket(30))));
    act(() => result.current.handlers.onPointerMove?.(pointer(xOfBucket(10))));
    act(() => result.current.handlers.onPointerCancel?.(pointer(xOfBucket(10))));
    act(() => result.current.handlers.onPointerUp?.(pointer(xOfBucket(10))));
    expect(onSelect).not.toHaveBeenCalled();
    expect(result.current.brushing).toBe(false);
  });

  it('ignores a secondary button and survives a pointer that cannot be captured', () => {
    const { result, onSelect } = setup();
    act(() => result.current.handlers.onPointerDown?.(pointer(xOfBucket(5), { button: 2 })));
    act(() => result.current.handlers.onPointerUp?.(pointer(xOfBucket(5))));
    expect(onSelect).not.toHaveBeenCalled();
    const throwing = pointer(xOfBucket(5), {
      currentTarget: {
        setPointerCapture: () => {
          throw new Error('no such pointer');
        },
      } as unknown as HTMLElement,
    });
    act(() => result.current.handlers.onPointerDown?.(throwing));
    act(() => result.current.handlers.onPointerUp?.(pointer(xOfBucket(5))));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('previews the bucket under a hovering mouse, not under a finger', () => {
    const { result } = setup();
    act(() => result.current.handlers.onPointerMove?.(pointer(xOfBucket(12))));
    expect(result.current.preview).toEqual({ from: H.buckets[12].start, to: H.buckets[12].end });
    act(() => result.current.handlers.onPointerLeave?.(pointer(0)));
    expect(result.current.preview).toBeNull();
    act(() =>
      result.current.handlers.onPointerMove?.(pointer(xOfBucket(12), { pointerType: 'touch' })),
    );
    expect(result.current.preview).toBeNull();
  });

  it('opens the event of a diamond pressed in the glyph row', () => {
    const { result, onOpenItem, onSelect } = setup();
    const i = H.buckets.findIndex((b) => b.tier1.length > 0);
    expect(diamondAt(H, xOfBucket(i) - GUTTER_PX, 4)).toBe('solo');
    act(() => result.current.handlers.onPointerDown?.(pointer(xOfBucket(i), { clientY: 4 })));
    act(() => result.current.handlers.onPointerUp?.(pointer(xOfBucket(i), { clientY: 4 })));
    expect(onOpenItem).toHaveBeenCalledWith('solo');
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('keyboard', () => {
  it('previews with the arrows and commits with Enter', () => {
    const { result, onSelect } = setup();
    const n = H.buckets.length;
    act(() => result.current.handlers.onKeyDown?.(key('ArrowLeft').event));
    expect(result.current.preview).toEqual({
      from: H.buckets[n - 1].start,
      to: H.buckets[n - 1].end,
    });
    act(() => result.current.handlers.onKeyDown?.(key('ArrowLeft').event));
    act(() => result.current.handlers.onKeyDown?.(key('ArrowRight', { shiftKey: true }).event));
    expect(result.current.preview).toEqual({
      from: H.buckets[n - 2].start,
      to: H.buckets[n - 1].end,
    });
    expect(onSelect).not.toHaveBeenCalled();
    const { event, preventDefault } = key(' ');
    act(() => result.current.handlers.onKeyDown?.(event));
    expect(preventDefault).toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith({
      from: H.buckets[n - 2].start,
      to: H.buckets[n - 1].end,
    });
  });

  it('opens the event of a one-event bucket on Enter', () => {
    const { result, onOpenItem, onSelect } = setup();
    act(() => result.current.handlers.onKeyDown?.(key('T').event));
    act(() => result.current.handlers.onKeyDown?.(key('Enter').event));
    expect(onOpenItem).toHaveBeenCalledWith('solo');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('commits a two-event bucket on Enter instead of opening one', () => {
    const { result, onOpenItem, onSelect } = setup();
    const i = H.buckets.findIndex((b) => b.itemIds.length === 2);
    const { from, to } = { from: H.buckets[i].start, to: H.buckets[i].end };
    act(() => result.current.handlers.onKeyDown?.(key('Home').event));
    for (let step = 0; step < i; step += 1) {
      act(() => result.current.handlers.onKeyDown?.(key('ArrowRight').event));
    }
    act(() => result.current.handlers.onKeyDown?.(key('Enter').event));
    expect(onOpenItem).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith({ from, to });
  });

  it('clears the selection on Escape, then zooms out, then lets it go', () => {
    const selected = { from: H.buckets[3].start, to: H.buckets[4].end };
    const withSelection = setup(selected, 1);
    act(() => withSelection.result.current.handlers.onKeyDown?.(key('Escape').event));
    expect(withSelection.onSelect).toHaveBeenCalledWith(null);
    expect(withSelection.onZoomOut).not.toHaveBeenCalled();

    const zoomed = setup(null, 1);
    act(() => zoomed.result.current.handlers.onKeyDown?.(key('Escape').event));
    expect(zoomed.onZoomOut).toHaveBeenCalled();

    const plain = setup(null, 0);
    const { event, preventDefault } = key('Escape');
    act(() => plain.result.current.handlers.onKeyDown?.(event));
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('zooms to the selection with +, out with -, and resets with 0', () => {
    const selected = { from: H.buckets[3].start, to: H.buckets[10].end };
    const { result, onZoomIn, onZoomOut, onZoomReset, onSelect } = setup(selected, 1);
    act(() => result.current.handlers.onKeyDown?.(key('+').event));
    expect(onZoomIn).toHaveBeenCalledWith(selected);
    act(() => result.current.handlers.onKeyDown?.(key('-').event));
    expect(onZoomOut).toHaveBeenCalled();
    act(() => result.current.handlers.onKeyDown?.(key('0').event));
    expect(onZoomReset).toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('does not zoom with nothing to zoom to', () => {
    const { result, onZoomIn } = setup();
    act(() => result.current.handlers.onKeyDown?.(key('+').event));
    expect(onZoomIn).not.toHaveBeenCalled();
  });
});
