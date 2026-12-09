/**
 * @module sidepanel/activity/histogramKeys
 * @description What a key means on Timeline A, and the two sides of a selected range: the
 * model's bucket range (end exclusive) and the filter model's window (inclusive on both ends).
 * It is pure.
 *
 * @see docs/activity.md
 */
import type { TimeWindowFilter } from './activityFilterModel';
import { bucketIndexAt, type Histogram, type SelectionStep } from './activityHistogram';
import type { TimeRange } from './instrument';

/** What a key asks of the histogram. */
export type HistogramKeyAction =
  | SelectionStep
  | { kind: 'commit' }
  | { kind: 'zoomIn' }
  | { kind: 'zoomOut' }
  | { kind: 'reset' }
  | { kind: 'clear' }
  | { kind: 'tier1' };

/** The parts of a keyboard event the map reads. */
export interface HistogramKeyInput {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

/**
 * The action a key asks, or `null` for a key the histogram leaves alone.
 *
 * @param input - The key event.
 */
export function histogramKeyAction(input: HistogramKeyInput): HistogramKeyAction | null {
  if (input.ctrlKey || input.metaKey || input.altKey) return null;
  const shift = input.shiftKey === true;
  switch (input.key) {
    case 'ArrowLeft':
      return shift ? { kind: 'extend', by: -1 } : { kind: 'move', by: -1 };
    case 'ArrowRight':
      return shift ? { kind: 'extend', by: 1 } : { kind: 'move', by: 1 };
    case 'PageUp':
      return { kind: 'page', by: -1 };
    case 'PageDown':
      return { kind: 'page', by: 1 };
    case 'Home':
      return { kind: 'home' };
    case 'End':
      return { kind: 'end' };
    case 'Enter':
    case ' ':
      return { kind: 'commit' };
    case '+':
    case '=':
      return { kind: 'zoomIn' };
    case '-':
      return { kind: 'zoomOut' };
    case '0':
      return { kind: 'reset' };
    case 'Escape':
      return { kind: 'clear' };
    case 't':
    case 'T':
      return { kind: 'tier1' };
    default:
      return null;
  }
}

/**
 * A snapped range as the filter model's window. A bucket's end is the next bucket's start,
 * so the window ends one millisecond earlier and does not catch the next bucket's first
 * event; at the span's end, which the last bucket holds, it ends there.
 *
 * @param h - The histogram the range was snapped on.
 * @param range - A snapped range, end exclusive.
 */
export function toFilterWindow(h: Histogram, range: TimeRange): TimeWindowFilter {
  return { from: range.from, to: range.to >= h.span.to ? h.span.to : range.to - 1 };
}

/**
 * A filter window as the bucket range it covers on this histogram, or `null` when it lies
 * wholly outside the span (a zoom elsewhere).
 *
 * @param h - The histogram.
 * @param window - The window, inclusive on both ends.
 */
export function fromFilterWindow(h: Histogram, window: TimeWindowFilter | null): TimeRange | null {
  if (!window || h.buckets.length === 0) return null;
  if (window.to < h.span.from || window.from > h.span.to) return null;
  const lo = bucketIndexAt(h, window.from);
  const hi = Math.max(lo, bucketIndexAt(h, window.to));
  return { from: h.buckets[lo].start, to: h.buckets[hi].end };
}

/**
 * The index of the next bucket after `from` that holds a tier-1 event, wrapping to the
 * first; `null` when none does.
 *
 * @param h - The histogram.
 * @param from - The bucket index to search after.
 */
export function nextTier1Index(h: Histogram, from: number): number | null {
  const n = h.buckets.length;
  for (let step = 1; step <= n; step += 1) {
    const i = (from + step) % n;
    if (h.buckets[i].tier1.length > 0) return i;
  }
  return null;
}
