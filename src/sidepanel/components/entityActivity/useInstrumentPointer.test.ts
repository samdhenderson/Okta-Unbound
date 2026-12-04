/**
 * Unit tests for the instrument's pointer: a drag the browser takes back
 * commits nothing and leaves nothing hovered, a release commits what is under
 * it, and only the primary button presses.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { instrumentStops } from '../../activity/instrumentStops';
import type { InstrumentLane } from '../../activity/instrument';
import { useInstrumentPointer, type InstrumentPointerOptions } from './useInstrumentPointer';

const LANE: InstrumentLane = {
  key: 'groups',
  label: 'Groups',
  marks: [
    { kind: 'change', key: 'e1', itemIds: ['e1'], at: 100, tone: 'warning', label: 'Removed' },
  ],
};
// One px per ms from x = 0, so the mark's glyph sits at x = 100.
const STOPS = instrumentStops([LANE], (t) => t);
// The groups lane's mark row: below the 16px axis band.
const LANE_Y = 30;

/** A pointer event as React hands it to a handler. */
const pointer = (over: Partial<PointerEvent> = {}): ReactPointerEvent<HTMLElement> =>
  ({
    clientX: 100,
    clientY: LANE_Y,
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
    button: 0,
    currentTarget: { setPointerCapture: () => undefined },
    ...over,
  }) as unknown as ReactPointerEvent<HTMLElement>;

function setup() {
  const options: InstrumentPointerOptions = {
    stops: STOPS,
    laneCount: 1,
    timeAt: (clientX) => clientX,
    box: {
      current: { getBoundingClientRect: () => ({ left: 0, top: 0 }) } as HTMLElement,
    },
    onScrub: vi.fn(),
    onCommit: vi.fn(),
    onCancel: vi.fn(),
  };
  const hook = renderHook(() => useInstrumentPointer(options));
  return { options, hook };
}

describe('useInstrumentPointer', () => {
  it('commits the stop under a release', () => {
    const { options, hook } = setup();
    act(() => hook.result.current.handlers.onPointerDown?.(pointer()));
    expect(options.onScrub).toHaveBeenCalledWith(100);
    act(() => hook.result.current.handlers.onPointerUp?.(pointer()));
    expect(options.onCommit).toHaveBeenCalledWith(STOPS[0], 100);
    // The capture released after a release ends nothing that is still going.
    act(() => hook.result.current.handlers.onLostPointerCapture?.(pointer()));
    expect(options.onCancel).not.toHaveBeenCalled();
  });

  it('drops a drag the browser cancels: no commit, nothing hovered', () => {
    const { options, hook } = setup();
    act(() => hook.result.current.handlers.onPointerDown?.(pointer()));
    expect(hook.result.current.hovered).toBe(STOPS[0]);
    act(() => hook.result.current.handlers.onPointerCancel?.(pointer()));
    expect(options.onCancel).toHaveBeenCalledTimes(1);
    expect(hook.result.current.hovered).toBeNull();
    // A late release after the cancel commits nothing.
    act(() => hook.result.current.handlers.onPointerUp?.(pointer()));
    expect(options.onCommit).not.toHaveBeenCalled();
  });

  it('drops a drag whose capture is lost mid-way', () => {
    const { options, hook } = setup();
    act(() => hook.result.current.handlers.onPointerDown?.(pointer({ pointerType: 'mouse' })));
    act(() => hook.result.current.handlers.onLostPointerCapture?.(pointer()));
    expect(options.onCancel).toHaveBeenCalledTimes(1);
    expect(hook.result.current.hovered).toBeNull();
    expect(options.onCommit).not.toHaveBeenCalled();
  });

  it('ignores a secondary mouse button and a second finger', () => {
    const { options, hook } = setup();
    act(() =>
      hook.result.current.handlers.onPointerDown?.(pointer({ pointerType: 'mouse', button: 2 })),
    );
    act(() => hook.result.current.handlers.onPointerDown?.(pointer({ isPrimary: false })));
    expect(options.onScrub).not.toHaveBeenCalled();
    act(() => hook.result.current.handlers.onPointerUp?.(pointer()));
    expect(options.onCommit).not.toHaveBeenCalled();
  });
});
