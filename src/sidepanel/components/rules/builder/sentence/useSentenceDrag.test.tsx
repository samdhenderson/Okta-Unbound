/** Tests for the drag's drop-target maths: which group and position a drop on each spot means. */
import { act, renderHook } from '@testing-library/react';
import type { DragEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { spotKey, useSentenceDrag, type DropSpot } from './useSentenceDrag';

/** A drag event over a box 100px tall starting at y=0, at pointer height `y`. */
const eventAt = (y: number) =>
  ({
    clientY: y,
    currentTarget: { getBoundingClientRect: () => ({ top: 0, height: 100 }) },
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    dataTransfer: { setData: vi.fn(), effectAllowed: '' },
  }) as unknown as DragEvent<HTMLElement>;

/** Start dragging `row`, then drop on `spot` at height `y`. */
function dropOn(spot: DropSpot, y: number, row = [3]) {
  const relocate = vi.fn();
  const { result } = renderHook(() => useSentenceDrag(relocate));
  act(() => result.current.start(row)(eventAt(0)));
  act(() => result.current.over(spot).onDrop(eventAt(y)));
  return relocate;
}

const ROW: DropSpot = { kind: 'row', path: [1], group: [], index: 1 };
const HEAD: DropSpot = { kind: 'head', path: [2], parent: { group: [], index: 2 } };

describe('useSentenceDrag drop targets', () => {
  it('drops before a row on its top half and after it on its bottom half', () => {
    expect(dropOn(ROW, 10)).toHaveBeenCalledWith([3], [], 1);
    expect(dropOn(ROW, 90)).toHaveBeenCalledWith([3], [], 2);
  });

  it('drops before a group from its header’s top half, and into it, first, from the bottom', () => {
    expect(dropOn(HEAD, 10)).toHaveBeenCalledWith([3], [], 2);
    expect(dropOn(HEAD, 90)).toHaveBeenCalledWith([3], [2], 0);
  });

  it('drops into the root from its header, wherever the pointer is', () => {
    const root: DropSpot = { kind: 'head', path: [] };
    expect(dropOn(root, 10)).toHaveBeenCalledWith([3], [], 0);
  });

  it('drops at a group’s end from its + Add condition', () => {
    expect(dropOn({ kind: 'add', path: [2], count: 4 }, 10)).toHaveBeenCalledWith([3], [2], 4);
  });

  it('does nothing when nothing is being dragged', () => {
    const relocate = vi.fn();
    const { result } = renderHook(() => useSentenceDrag(relocate));
    act(() => result.current.over(ROW).onDrop(eventAt(10)));
    expect(relocate).not.toHaveBeenCalled();
  });

  it('draws the line on the spot under the pointer, and clears it on drop', () => {
    const { result } = renderHook(() => useSentenceDrag(vi.fn()));
    act(() => result.current.start([3])(eventAt(0)));
    act(() => result.current.over(ROW).onDragOver(eventAt(90)));
    expect(result.current.lineAt(spotKey(ROW))).toBe('after');
    expect(result.current.lineAt('0')).toBeNull();
    act(() => result.current.over(ROW).onDrop(eventAt(90)));
    expect(result.current.dragging).toBeNull();
    expect(result.current.lineAt(spotKey(ROW))).toBeNull();
  });
});
