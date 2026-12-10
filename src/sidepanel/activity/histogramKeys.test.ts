/**
 * Unit tests for Timeline A's key map and its range conversions: the window a caller
 * filters with ends before the next bucket, and reads back to the same buckets.
 */
import { describe, it, expect } from 'vitest';
import { buildHistogram } from './activityHistogram';
import {
  fromFilterWindow,
  histogramKeyAction,
  nextTier1Index,
  toFilterWindow,
} from './histogramKeys';

const HOUR = 3_600_000;
const SINCE = Date.parse('2026-12-03T00:00:00.000Z');
const window = {
  since: new Date(SINCE).toISOString(),
  until: new Date(SINCE + 24 * HOUR).toISOString(),
};
const item = (id: string, at: number, typeTier: 1 | 2 | 3 = 3) =>
  ({ id, at, kind: 'signin', outcomeClass: 'landed', typeTier }) as const;
const build = (items: ReturnType<typeof item>[]) =>
  buildHistogram(items, window, 448, { readFrom: SINCE, complete: true });

describe('toFilterWindow', () => {
  it('ends before the next bucket, so its first event is not caught', () => {
    const h = build([]);
    const range = { from: h.buckets[2].start, to: h.buckets[3].end };
    const w = toFilterWindow(h, range);
    expect(w).toEqual({ from: range.from, to: range.to - 1 });
    const next = h.buckets[4].start;
    expect(next >= w.from && next <= w.to).toBe(false);
    expect(range.to - 1 >= w.from && range.to - 1 <= w.to).toBe(true);
  });

  it('ends at the span end for a range that holds the last bucket', () => {
    const h = build([]);
    const last = h.buckets[h.buckets.length - 1];
    expect(toFilterWindow(h, { from: last.start, to: last.end })).toEqual({
      from: last.start,
      to: h.span.to,
    });
  });
});

describe('toFilterWindow on day buckets', () => {
  it('gives exactly one local day for an interior day bucket', () => {
    const until = new Date(2026, 11, 3, 12, 17).getTime();
    const since = until - 90 * 24 * HOUR;
    const h = buildHistogram(
      [],
      { since: new Date(since).toISOString(), until: new Date(until).toISOString() },
      448,
      {
        readFrom: since,
        complete: true,
      },
    );
    const b = h.buckets[40];
    const w = toFilterWindow(h, { from: b.start, to: b.end });
    const day = new Date(b.start);
    expect(w.from).toBe(new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime());
    expect(w.to).toBe(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime() - 1);
  });
});

describe('fromFilterWindow', () => {
  it('reads a filter window back to the buckets it was made from', () => {
    const h = build([]);
    const range = { from: h.buckets[5].start, to: h.buckets[7].end };
    expect(fromFilterWindow(h, toFilterWindow(h, range))).toEqual(range);
    const last = h.buckets[h.buckets.length - 1];
    const tail = { from: last.start, to: last.end };
    expect(fromFilterWindow(h, toFilterWindow(h, tail))).toEqual(tail);
  });

  it('is null for no window and for one outside the span', () => {
    const h = build([]);
    expect(fromFilterWindow(h, null)).toBeNull();
    expect(fromFilterWindow(h, { from: SINCE - 5 * HOUR, to: SINCE - HOUR })).toBeNull();
  });
});

describe('histogramKeyAction', () => {
  it('maps the spec keys', () => {
    expect(histogramKeyAction({ key: 'ArrowLeft' })).toEqual({ kind: 'move', by: -1 });
    expect(histogramKeyAction({ key: 'ArrowRight', shiftKey: true })).toEqual({
      kind: 'extend',
      by: 1,
    });
    expect(histogramKeyAction({ key: 'PageDown' })).toEqual({ kind: 'page', by: 1 });
    expect(histogramKeyAction({ key: 'Home' })).toEqual({ kind: 'home' });
    expect(histogramKeyAction({ key: ' ' })).toEqual({ kind: 'commit' });
    expect(histogramKeyAction({ key: '+' })).toEqual({ kind: 'zoomIn' });
    expect(histogramKeyAction({ key: '-' })).toEqual({ kind: 'zoomOut' });
    expect(histogramKeyAction({ key: '0' })).toEqual({ kind: 'reset' });
    expect(histogramKeyAction({ key: 'Escape' })).toEqual({ kind: 'clear' });
    expect(histogramKeyAction({ key: 't' })).toEqual({ kind: 'tier1' });
  });

  it('leaves other keys and browser shortcuts alone', () => {
    expect(histogramKeyAction({ key: 'a' })).toBeNull();
    expect(histogramKeyAction({ key: 'ArrowLeft', metaKey: true })).toBeNull();
    expect(histogramKeyAction({ key: '0', ctrlKey: true })).toBeNull();
  });
});

describe('nextTier1Index', () => {
  it('finds the next bucket with a tier-1 event and wraps', () => {
    const h = build([item('a', SINCE + 2 * HOUR, 1), item('b', SINCE + 10 * HOUR, 1)]);
    const first = h.buckets.findIndex((b) => b.tier1.length > 0);
    const second = h.buckets.findIndex((b, i) => i > first && b.tier1.length > 0);
    expect(nextTier1Index(h, 0)).toBe(first);
    expect(nextTier1Index(h, first)).toBe(second);
    expect(nextTier1Index(h, second)).toBe(first);
  });

  it('is null when no bucket holds one', () => {
    expect(nextTier1Index(build([item('a', SINCE + HOUR)]), 0)).toBeNull();
  });
});
