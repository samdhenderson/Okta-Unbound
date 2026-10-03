/**
 * Tests for the dwell timer behind `StretchedButton`'s `onIntent`.
 *
 * Pins the four facts a prefetch depends on: nothing fires before the dwell, an
 * early leave or blur cancels it, one hover fires at most once, and a withdrawn
 * handler is honoured even mid-dwell.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { INTENT_DWELL_MS, useIntentPrefetch } from './useIntentPrefetch';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useIntentPrefetch', () => {
  it('fires once the pointer has rested for the dwell, and not before', () => {
    const onIntent = vi.fn();
    const { result } = renderHook(() => useIntentPrefetch(onIntent));

    act(() => result.current.onPointerEnter());
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS - 1));
    expect(onIntent).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(onIntent).toHaveBeenCalledTimes(1);
  });

  it('fires on focus as it does on hover', () => {
    const onIntent = vi.fn();
    const { result } = renderHook(() => useIntentPrefetch(onIntent));

    act(() => result.current.onFocus());
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS));
    expect(onIntent).toHaveBeenCalledTimes(1);
  });

  it('is cancelled by a pointer that leaves before the dwell', () => {
    const onIntent = vi.fn();
    const { result } = renderHook(() => useIntentPrefetch(onIntent));

    act(() => result.current.onPointerEnter());
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS - 1));
    act(() => result.current.onPointerLeave());
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS * 10));
    expect(onIntent).not.toHaveBeenCalled();
  });

  it('is cancelled by a blur before the dwell', () => {
    const onIntent = vi.fn();
    const { result } = renderHook(() => useIntentPrefetch(onIntent));

    act(() => result.current.onFocus());
    act(() => result.current.onBlur());
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS * 10));
    expect(onIntent).not.toHaveBeenCalled();
  });

  it('fires once per hover, and again only after a leave and a fresh enter', () => {
    const onIntent = vi.fn();
    const { result } = renderHook(() => useIntentPrefetch(onIntent));

    act(() => result.current.onPointerEnter());
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS));
    // Focus arriving on a hovered control is the same visit, not a second one.
    act(() => result.current.onFocus());
    act(() => result.current.onPointerEnter());
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS * 10));
    expect(onIntent).toHaveBeenCalledTimes(1);

    act(() => result.current.onPointerLeave());
    act(() => result.current.onPointerEnter());
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS));
    expect(onIntent).toHaveBeenCalledTimes(2);
  });

  it('starts no timer while the handler is undefined', () => {
    const { result } = renderHook(() => useIntentPrefetch(undefined));

    act(() => result.current.onPointerEnter());
    expect(vi.getTimerCount()).toBe(0);
  });

  it('honours a handler withdrawn during the dwell', () => {
    const onIntent = vi.fn();
    const { result, rerender } = renderHook(({ cb }) => useIntentPrefetch(cb), {
      initialProps: { cb: onIntent as (() => void) | undefined },
    });

    act(() => result.current.onPointerEnter());
    rerender({ cb: undefined });
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS));
    expect(onIntent).not.toHaveBeenCalled();
  });

  it('cancels a pending dwell on unmount', () => {
    const onIntent = vi.fn();
    const { result, unmount } = renderHook(() => useIntentPrefetch(onIntent));

    act(() => result.current.onPointerEnter());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(onIntent).not.toHaveBeenCalled();
  });
});
