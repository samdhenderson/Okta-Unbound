/**
 * Unit tests for Timeline A's zoom stack: levels push and pop, a repeat is one level, reset
 * empties it, and a new key starts afresh.
 */
import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useHistogramZoom } from './useHistogramZoom';

describe('useHistogramZoom', () => {
  it('starts on the whole window', () => {
    const { result } = renderHook(() => useHistogramZoom('a'));
    expect(result.current.zoom).toBeUndefined();
    expect(result.current.depth).toBe(0);
  });

  it('pushes a level per zoom and pops one per step back', () => {
    const { result } = renderHook(() => useHistogramZoom('a'));
    act(() => result.current.zoomIn({ from: 0, to: 1000 }));
    act(() => result.current.zoomIn({ from: 100, to: 200 }));
    expect(result.current.zoom).toEqual({ from: 100, to: 200 });
    expect(result.current.parent).toEqual({ from: 0, to: 1000 });
    act(() => result.current.zoomOut());
    expect(result.current.zoom).toEqual({ from: 0, to: 1000 });
    expect(result.current.parent).toBeUndefined();
    act(() => result.current.zoomOut());
    expect(result.current.depth).toBe(0);
  });

  it('counts the same range once', () => {
    const { result } = renderHook(() => useHistogramZoom('a'));
    act(() => result.current.zoomIn({ from: 0, to: 1000 }));
    act(() => result.current.zoomIn({ from: 0, to: 1000 }));
    expect(result.current.depth).toBe(1);
  });

  it('resets to the window, and starts afresh under a new key', () => {
    const { result, rerender } = renderHook(({ k }) => useHistogramZoom(k), {
      initialProps: { k: 'a' },
    });
    act(() => result.current.zoomIn({ from: 0, to: 1000 }));
    act(() => result.current.reset());
    expect(result.current.depth).toBe(0);
    act(() => result.current.zoomIn({ from: 0, to: 1000 }));
    rerender({ k: 'b' });
    expect(result.current.depth).toBe(0);
  });
});
