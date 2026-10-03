/**
 * Tests for Unpin with Undo: the pin is released at once, Undo puts the same
 * entry back where it was, and the offer lapses on its own.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';
import { UNDO_WINDOW_MS, useUnpinUndo } from './useUnpinUndo';

const pin = (id: string): WorkingSetRef => ({
  kind: 'group',
  id,
  name: `Group ${id}`,
  lastPane: 'rules',
  lastSeenAt: 1,
});
const PINNED = [pin('a'), pin('b'), pin('c')];

const setup = () => {
  const forget = vi.fn();
  const restorePin = vi.fn();
  const hook = renderHook(() => useUnpinUndo({ pinned: PINNED, forget, restorePin }));
  return { ...hook, forget, restorePin };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useUnpinUndo', () => {
  it('releases the pin at once and offers Undo', () => {
    const { result, forget } = setup();
    act(() => result.current.unpin(PINNED[1]));
    expect(forget).toHaveBeenCalledWith('group', 'b');
    expect(result.current.released).toEqual(PINNED[1]);
  });

  it('puts the same entry back at the position it held', () => {
    const { result, restorePin } = setup();
    act(() => result.current.unpin(PINNED[1]));
    act(() => result.current.undo());
    expect(restorePin).toHaveBeenCalledWith(PINNED[1], 1);
    expect(result.current.released).toBeNull();
  });

  it('withdraws the offer when the window lapses', () => {
    const { result, restorePin } = setup();
    act(() => result.current.unpin(PINNED[0]));
    act(() => vi.advanceTimersByTime(UNDO_WINDOW_MS - 1));
    expect(result.current.released).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.released).toBeNull();
    act(() => result.current.undo());
    expect(restorePin).not.toHaveBeenCalled();
  });

  it('offers Undo for the latest unpin only, on a fresh window', () => {
    const { result } = setup();
    act(() => result.current.unpin(PINNED[0]));
    act(() => vi.advanceTimersByTime(UNDO_WINDOW_MS - 1));
    act(() => result.current.unpin(PINNED[2]));
    act(() => vi.advanceTimersByTime(UNDO_WINDOW_MS - 1));
    expect(result.current.released).toEqual(PINNED[2]);
  });
});
