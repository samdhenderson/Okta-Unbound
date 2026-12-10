/**
 * @module sidepanel/components/entityActivity/useHistogramZoom
 * @description Timeline A's zoom stack: each zoom re-bins a range of the events already
 * read, and each step back pops one level. Nothing is read again.
 *
 * @remarks
 * - The stack empties when `resetKey` changes (a new window or a new read).
 *
 * @see docs/activity.md
 */
import { useCallback, useState } from 'react';
import type { TimeRange } from '../../activity/instrument';

/** What the zoom stack offers. */
export interface HistogramZoom {
  /** The range drawn, or `undefined` for the whole window. */
  zoom: TimeRange | undefined;
  /** How many levels deep. */
  depth: number;
  /** The range one level up, or `undefined` for the window. */
  parent: TimeRange | undefined;
  zoomIn: (range: TimeRange) => void;
  zoomOut: () => void;
  reset: () => void;
}

/** The zoom stack. */
export function useHistogramZoom(resetKey: string | number): HistogramZoom {
  const [state, setState] = useState<{ key: string | number; stack: readonly TimeRange[] }>({
    key: resetKey,
    stack: [],
  });
  const stack = state.key === resetKey ? state.stack : [];

  const zoomIn = useCallback(
    (range: TimeRange) =>
      setState((prev) => {
        const base = prev.key === resetKey ? prev.stack : [];
        const top = base[base.length - 1];
        if (top && top.from === range.from && top.to === range.to) return prev;
        return { key: resetKey, stack: [...base, range] };
      }),
    [resetKey],
  );
  const zoomOut = useCallback(
    () =>
      setState((prev) => ({
        key: resetKey,
        stack: prev.key === resetKey ? prev.stack.slice(0, -1) : [],
      })),
    [resetKey],
  );
  const reset = useCallback(() => setState({ key: resetKey, stack: [] }), [resetKey]);

  return {
    zoom: stack[stack.length - 1],
    depth: stack.length,
    parent: stack[stack.length - 2],
    zoomIn,
    zoomOut,
    reset,
  };
}
