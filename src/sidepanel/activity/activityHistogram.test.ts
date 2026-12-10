/**
 * Unit tests for the histogram model: the bucket ladder by window and zoom, landed and
 * refused stacks, tier-1 marks, the unread range, and the selection arithmetic.
 */
import { describe, it, expect } from 'vitest';
import {
  bucketCount,
  bucketIndexAt,
  BUCKET_LADDER_MS,
  bucketSizeLabel,
  bucketStepFor,
  buildHistogram,
  canZoomIn,
  histogramRows,
  maxBucketsFor,
  perText,
  pxAtTime,
  rangeContains,
  rangeFromPx,
  rangeReadout,
  snapRange,
  stepSelection,
  timeAtPx,
  type HistogramItem,
} from './activityHistogram';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** Wide enough for the full 96 buckets: (452 - 28) / 4.4 = 96.36. */
const WIDE = 452;
/** The panel's real plot width: (448 - 28) / 4.4 = 95.45, so 95 buckets. */
const PANEL = 448;

const UNTIL = Date.parse('2026-12-03T16:00:00.000Z');
const windowOf = (ms: number) => ({
  since: new Date(UNTIL - ms).toISOString(),
  until: new Date(UNTIL).toISOString(),
});
const W24H = windowOf(DAY);
const W7D = windowOf(7 * DAY);
const W30D = windowOf(30 * DAY);
const W90D = windowOf(90 * DAY);
const READ_ALL = { readFrom: 0, complete: true };

let seq = 0;
const item = (at: number | null, over: Partial<HistogramItem> = {}): HistogramItem => ({
  id: `evt${seq++}`,
  at,
  kind: 'signin',
  outcomeClass: 'landed',
  typeTier: 3,
  ...over,
});
const refused = (at: number, over: Partial<HistogramItem> = {}) =>
  item(at, { outcomeClass: 'refused', ...over });

describe('bucket size', () => {
  it('caps the bucket count by the plot width', () => {
    expect(maxBucketsFor(WIDE)).toBe(96);
    expect(maxBucketsFor(PANEL)).toBe(95);
    expect(maxBucketsFor(1000)).toBe(96);
    expect(maxBucketsFor(200)).toBe(39);
    expect(maxBucketsFor(10)).toBe(1);
  });

  it('picks the smallest ladder step that fits, per window', () => {
    const step = (w: { since: string; until: string }, width = WIDE) =>
      buildHistogram([], w, width, READ_ALL).step;
    expect(step(W24H)).toBe(15 * MIN);
    expect(step(W24H, PANEL)).toBe(30 * MIN);
    expect(step(W7D)).toBe(3 * HOUR);
    expect(step(W30D)).toBe(12 * HOUR);
    expect(step(W90D)).toBe(DAY);
  });

  it('never draws more than the cap and stays on the ladder', () => {
    for (const w of [W24H, W7D, W30D, W90D]) {
      const h = buildHistogram([], w, WIDE, READ_ALL);
      expect(h.buckets.length).toBeLessThanOrEqual(96);
      expect(BUCKET_LADDER_MS).toContain(h.step);
    }
    expect(buildHistogram([], W24H, 200, READ_ALL).buckets.length).toBeLessThanOrEqual(39);
  });

  it('keeps the largest step when the span exceeds the ladder', () => {
    expect(bucketStepFor(400 * DAY, 96)).toBe(DAY);
    expect(bucketStepFor(1 * MIN, 96)).toBe(5 * MIN);
  });

  it('names the size in parts: count and unit', () => {
    expect(bucketSizeLabel(15 * MIN)).toEqual({ count: 15, unit: 'min' });
    expect(bucketSizeLabel(HOUR)).toEqual({ count: 1, unit: 'hour' });
    expect(bucketSizeLabel(3 * HOUR)).toEqual({ count: 3, unit: 'hour' });
    expect(bucketSizeLabel(DAY)).toEqual({ count: 1, unit: 'day' });
    expect(perText({ count: 1, unit: 'hour' })).toBe('per hour');
    expect(perText({ count: 15, unit: 'min' })).toBe('per 15 min');
    expect(perText({ count: 3, unit: 'hour' })).toBe('per 3 hours');
    expect(perText({ count: 1, unit: 'day' })).toBe('per day');
  });

  it('covers the window with contiguous buckets, the last one clipped to the end', () => {
    const w = { since: '2026-12-03T10:00:00.000Z', until: '2026-12-03T11:10:00.000Z' };
    const h = buildHistogram([], w, WIDE, READ_ALL);
    expect(h.step).toBe(5 * MIN);
    expect(h.buckets).toHaveLength(14);
    expect(h.buckets[0].start).toBe(h.span.from);
    expect(h.buckets[13].end).toBe(h.span.to);
    h.buckets.slice(1).forEach((b, i) => expect(b.start).toBe(h.buckets[i].end));
  });

  it('returns no buckets for a window that is not a span', () => {
    const w = { since: 'garbled', until: W24H.until };
    const h = buildHistogram([item(UNTIL)], w, WIDE, READ_ALL);
    expect(h.buckets).toEqual([]);
    expect(h.max).toBeNull();
  });
});

describe('counts', () => {
  it('stacks landed, refused and other, with an absent outcome counted as other', () => {
    const t = UNTIL - 2 * HOUR;
    const h = buildHistogram(
      [
        item(t),
        item(t + 1),
        refused(t + 2),
        item(t + 3, { outcomeClass: 'other' }),
        item(t + 4, { outcomeClass: null }),
      ],
      W24H,
      WIDE,
      READ_ALL,
    );
    const b = h.buckets.filter((x) => x.landed > 0)[0];
    expect(b).toMatchObject({ landed: 2, refused: 1, other: 2 });
    expect(bucketCount(b)).toBe(5);
    expect(h.eventsRead).toBe(5);
  });

  it('skips an item whose time does not parse, never binning it at 0', () => {
    const h = buildHistogram([item(null), item(UNTIL - HOUR)], W24H, WIDE, READ_ALL);
    expect(h.eventsRead).toBe(1);
    expect(h.buckets[0].landed).toBe(0);
  });

  it('skips items outside the window', () => {
    const since = UNTIL - DAY;
    const h = buildHistogram([item(since - 1), item(UNTIL + 1)], W24H, WIDE, READ_ALL);
    expect(h.eventsRead).toBe(0);
  });

  it('puts an event on an interior edge in the later bucket', () => {
    const since = UNTIL - DAY;
    const h = buildHistogram([item(since + 15 * MIN)], W24H, WIDE, READ_ALL);
    expect(h.buckets[0].landed).toBe(0);
    expect(h.buckets[1].landed).toBe(1);
  });

  it('keeps events exactly on the window ends: the start in the first bucket, the end in the last', () => {
    const since = UNTIL - DAY;
    const h = buildHistogram([item(since), item(UNTIL)], W24H, WIDE, READ_ALL);
    expect(h.buckets[0].landed).toBe(1);
    expect(h.buckets[h.buckets.length - 1].landed).toBe(1);
  });

  it('counts per kind, with refused and other apart from the rest', () => {
    const t = UNTIL - HOUR;
    const h = buildHistogram(
      [
        item(t, { kind: 'signin' }),
        refused(t + 1, { kind: 'signin' }),
        item(t + 2, { kind: 'membership' }),
        item(t + 3, { kind: 'membership', outcomeClass: null }),
      ],
      W24H,
      WIDE,
      READ_ALL,
    );
    const b = h.buckets.filter((x) => x.landed + x.refused + x.other > 0)[0];
    expect(b.byKind).toEqual({
      signin: { landed: 1, refused: 1, other: 0 },
      membership: { landed: 1, refused: 0, other: 1 },
    });
  });

  it('lists the item ids of each bucket', () => {
    const a = item(UNTIL - HOUR);
    const b = item(UNTIL - HOUR + 1);
    const h = buildHistogram([a, b], W24H, WIDE, READ_ALL);
    expect(h.buckets.find((x) => x.itemIds.length)?.itemIds).toEqual([a.id, b.id]);
  });

  it('is empty and fully read with no events: max is null, nothing is a zero in disguise', () => {
    const h = buildHistogram([], W24H, WIDE, READ_ALL);
    expect(h.max).toBeNull();
    expect(h.eventsRead).toBe(0);
    expect(h.refusedTotal).toBe(0);
    expect(h.kinds).toEqual([]);
    expect(h.unread).toBeNull();
  });

  it('is one full bar for one event, with a maximum of 1', () => {
    const h = buildHistogram([item(UNTIL - 5 * HOUR)], W24H, WIDE, READ_ALL);
    expect(h.max).toBe(1);
    expect(h.buckets.filter((b) => b.landed > 0)).toHaveLength(1);
  });

  it('holds 3,000 events in one hour on 24h: four full bars and the right maximum, fast', () => {
    const start = UNTIL - 20 * HOUR;
    const items = Array.from({ length: 3000 }, (_, i) =>
      item(start + (i % 4) * 15 * MIN + (i >> 2)),
    );
    const t0 = Date.now();
    const h = buildHistogram(items, W24H, WIDE, READ_ALL);
    expect(Date.now() - t0).toBeLessThan(250);
    expect(h.eventsRead).toBe(3000);
    expect(h.max).toBe(750);
    expect(bucketSizeLabel(h.step)).toEqual({ count: 15, unit: 'min' });
    expect(h.buckets.filter((b) => b.landed === 750)).toHaveLength(4);
  });
});

describe('kinds and the refused total', () => {
  it('lists kinds busiest first with totals when the span is fully read', () => {
    const t = UNTIL - HOUR;
    const h = buildHistogram(
      [
        item(t, { kind: 'membership' }),
        item(t, { kind: 'signin' }),
        item(t, { kind: 'signin' }),
        refused(t),
      ],
      W24H,
      WIDE,
      READ_ALL,
    );
    expect(h.kinds).toEqual([
      { kind: 'signin', total: 3 },
      { kind: 'membership', total: 1 },
    ]);
    expect(h.refusedTotal).toBe(1);
  });

  it('withholds totals while a next page exists', () => {
    const t = UNTIL - HOUR;
    const h = buildHistogram([item(t), refused(t)], W24H, WIDE, { readFrom: t, complete: false });
    expect(h.kinds).toEqual([{ kind: 'signin', total: null }]);
    expect(h.refusedTotal).toBeNull();
  });
});

describe('tier-1 marks', () => {
  it('lists the ids of tier-1 events, hollow unless one was refused', () => {
    const t = UNTIL - 3 * HOUR;
    const lock = item(t, { typeTier: 1, kind: 'account' });
    const plain = item(t + 1);
    const denied = refused(UNTIL - 9 * HOUR, { typeTier: 1 });
    const h = buildHistogram([lock, plain, denied], W24H, WIDE, READ_ALL);
    const withMarks = h.buckets.filter((b) => b.tier1.length > 0);
    expect(withMarks).toHaveLength(2);
    const hollow = withMarks.filter((b) => b.itemIds.includes(lock.id))[0];
    expect(hollow.tier1).toEqual([lock.id]);
    expect(hollow.tier1Refused).toBe(false);
    const filled = withMarks.filter((b) => b.itemIds.includes(denied.id))[0];
    expect(filled.tier1Refused).toBe(true);
  });

  it('does not mark a refused event whose type is not tier 1', () => {
    const h = buildHistogram([refused(UNTIL - HOUR, { typeTier: 3 })], W24H, WIDE, READ_ALL);
    expect(h.buckets.every((b) => b.tier1.length === 0 && !b.tier1Refused)).toBe(true);
  });
});

describe('the unread range', () => {
  const since = UNTIL - DAY;

  it('is null once every page is read', () => {
    expect(buildHistogram([item(UNTIL - HOUR)], W24H, WIDE, READ_ALL).unread).toBeNull();
  });

  it('runs from the window start to the oldest event read while a next page exists', () => {
    const readFrom = UNTIL - 4 * HOUR;
    const h = buildHistogram([item(readFrom)], W24H, WIDE, { readFrom, complete: false });
    expect(h.unread).toEqual({ from: since, to: readFrom });
  });

  it('marks buckets that touch it partial and keeps their counts out of the maximum', () => {
    const readFrom = UNTIL - 4 * HOUR + 7 * MIN;
    const big = Array.from({ length: 50 }, (_, i) => item(readFrom + i));
    const h = buildHistogram(big, W24H, WIDE, { readFrom, complete: false });
    const holding = h.buckets.filter((b) => b.landed > 0)[0];
    expect(holding.partial).toBe(true);
    expect(bucketCount(holding)).toBeNull();
    expect(h.buckets.filter((b) => b.start < readFrom).every((b) => b.partial)).toBe(true);
    expect(h.buckets.filter((b) => b.start >= readFrom).every((b) => !b.partial)).toBe(true);
    expect(h.max).toBeNull();
  });

  it('takes the max from complete buckets only', () => {
    const readFrom = UNTIL - 4 * HOUR + 7 * MIN;
    const items = [
      ...Array.from({ length: 50 }, (_, i) => item(readFrom + i)),
      ...Array.from({ length: 3 }, (_, i) => item(UNTIL - HOUR + i)),
    ];
    const h = buildHistogram(items, W24H, WIDE, { readFrom, complete: false });
    expect(h.max).toBe(3);
  });

  it('is the whole window when nothing was read', () => {
    const h = buildHistogram([], W24H, WIDE, { readFrom: UNTIL, complete: false });
    expect(h.unread).toEqual({ from: since, to: UNTIL });
    expect(h.buckets.every((b) => b.partial)).toBe(true);
    expect(h.max).toBeNull();
  });

  it('is null when the read reached the window start', () => {
    const h = buildHistogram([item(since)], W24H, WIDE, { readFrom: since, complete: false });
    expect(h.unread).toBeNull();
    expect(h.buckets.every((b) => !b.partial)).toBe(true);
  });
});

describe('zoom', () => {
  const since = UNTIL - DAY;
  const hourStart = since + 5 * HOUR;
  const zoom = { from: hourStart, to: hourStart + HOUR };

  it('re-bins a sub-range on the ladder: one hour is twelve 5-minute bars', () => {
    const inside = item(hourStart + 12 * MIN);
    const outside = item(hourStart + 2 * HOUR);
    const h = buildHistogram([inside, outside], W24H, WIDE, READ_ALL, zoom);
    expect(h.span).toEqual(zoom);
    expect(h.step).toBe(5 * MIN);
    expect(h.buckets).toHaveLength(12);
    expect(h.buckets[2].landed).toBe(1);
    expect(h.eventsRead).toBe(1);
    expect(h.ticks.length).toBeGreaterThan(1);
  });

  it('clamps a zoom to the window and ignores an empty one', () => {
    const wide = buildHistogram([], W24H, WIDE, READ_ALL, { from: since - DAY, to: UNTIL + DAY });
    expect(wide.span).toEqual({ from: since, to: UNTIL });
    const empty = buildHistogram([], W24H, WIDE, READ_ALL, { from: UNTIL + 1, to: UNTIL + 5 });
    expect(empty.span).toEqual({ from: since, to: UNTIL });
  });

  it('then reset returns the original buckets', () => {
    const items = [item(hourStart + 1), refused(UNTIL - 3 * HOUR)];
    const before = buildHistogram(items, W24H, WIDE, READ_ALL);
    buildHistogram(items, W24H, WIDE, READ_ALL, zoom);
    expect(buildHistogram(items, W24H, WIDE, READ_ALL)).toEqual(before);
  });

  it('clips the unread range to the zoom, and has none when the zoom is inside the read part', () => {
    const readFrom = hourStart + 20 * MIN;
    const partly = buildHistogram(
      [item(readFrom)],
      W24H,
      WIDE,
      { readFrom, complete: false },
      zoom,
    );
    expect(partly.unread).toEqual({ from: hourStart, to: readFrom });
    const inside = buildHistogram(
      [item(readFrom)],
      W24H,
      WIDE,
      { readFrom: hourStart - HOUR, complete: false },
      zoom,
    );
    expect(inside.unread).toBeNull();
    expect(inside.kinds[0].total).toBe(1);
  });

  it('says whether a range can zoom in', () => {
    const h = buildHistogram([], W24H, WIDE, READ_ALL);
    expect(canZoomIn(h, zoom)).toBe(true);
    expect(canZoomIn(h, { from: since, to: since + 14 * MIN * 1 })).toBe(true);
    expect(canZoomIn(h, h.span)).toBe(false);
    const small = buildHistogram([], W24H, WIDE, READ_ALL, zoom);
    expect(canZoomIn(small, { from: hourStart, to: hourStart + 5 * MIN })).toBe(false);
  });
});

describe('axis', () => {
  it('places ticks inside the plot, from the instrument helpers', () => {
    for (const w of [W24H, W7D, W30D, W90D]) {
      const h = buildHistogram([], w, WIDE, READ_ALL);
      expect(h.ticks.length).toBeGreaterThan(0);
      for (const tick of h.ticks) {
        expect(tick.x).toBeGreaterThanOrEqual(0);
        expect(tick.x).toBeLessThanOrEqual(h.plotPx);
        expect(typeof tick.label).toBe('string');
      }
      const labelled = h.ticks.filter((t) => t.labelled);
      expect(labelled.length).toBeLessThanOrEqual(7);
    }
  });

  it('never labels two ticks so close that the labels collide', () => {
    const h = buildHistogram([], W7D, 120, READ_ALL);
    const xs = h.ticks.filter((t) => t.labelled).map((t) => t.x);
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeGreaterThanOrEqual(30));
  });
});

describe('px and time', () => {
  const h = buildHistogram([], W24H, WIDE, READ_ALL);

  it('maps px to time linearly across the plot and back', () => {
    expect(h.plotPx).toBe(WIDE - 28);
    expect(timeAtPx(h, 0)).toBe(h.span.from);
    expect(timeAtPx(h, h.plotPx)).toBe(h.span.to);
    const mid = timeAtPx(h, h.plotPx / 2);
    expect(mid).toBeCloseTo((h.span.from + h.span.to) / 2, 0);
    expect(pxAtTime(h, mid)).toBeCloseTo(h.plotPx / 2, 5);
  });

  it('clamps px beyond either edge', () => {
    expect(timeAtPx(h, -50)).toBe(h.span.from);
    expect(timeAtPx(h, h.plotPx + 50)).toBe(h.span.to);
  });

  it('finds the bucket under a time, with the end in the last bucket', () => {
    expect(bucketIndexAt(h, h.span.from)).toBe(0);
    expect(bucketIndexAt(h, h.span.from + h.step)).toBe(1);
    expect(bucketIndexAt(h, h.span.to)).toBe(h.buckets.length - 1);
    expect(bucketIndexAt(h, h.span.from - 5)).toBe(0);
    expect(bucketIndexAt(h, h.span.to + 5)).toBe(h.buckets.length - 1);
  });

  it('snaps a single time to its whole bucket', () => {
    const at = h.span.from + 3 * h.step + 1000;
    expect(snapRange(h, at, at)).toEqual({
      from: h.span.from + 3 * h.step,
      to: h.span.from + 4 * h.step,
    });
  });

  it('snaps a drag to the edges of the buckets under its ends, either direction', () => {
    const a = h.span.from + 3 * h.step + 1000;
    const b = h.span.from + 5 * h.step + 1000;
    const want = { from: h.span.from + 3 * h.step, to: h.span.from + 6 * h.step };
    expect(snapRange(h, a, b)).toEqual(want);
    expect(snapRange(h, b, a)).toEqual(want);
  });

  it('snaps at both edges of the span, the last bucket clipped to the end', () => {
    expect(snapRange(h, h.span.from - 99, h.span.from)).toEqual({
      from: h.span.from,
      to: h.span.from + h.step,
    });
    const last = h.buckets[h.buckets.length - 1];
    expect(snapRange(h, h.span.to, h.span.to + 99)).toEqual({ from: last.start, to: h.span.to });
    expect(snapRange(h, h.span.from, h.span.to)).toEqual(h.span);
  });

  it('makes a range from a drag in px', () => {
    const range = rangeFromPx(h, 40, 90);
    expect(range.from).toBe(h.buckets[bucketIndexAt(h, timeAtPx(h, 40))].start);
    expect(range.to).toBe(h.buckets[bucketIndexAt(h, timeAtPx(h, 90))].end);
    expect(rangeFromPx(h, 90, 40)).toEqual(range);
  });

  it('applies a range to a time: the end belongs to the next bucket, except at the span end', () => {
    const r = { from: h.span.from, to: h.span.from + h.step };
    expect(rangeContains(h, r, r.from)).toBe(true);
    expect(rangeContains(h, r, r.to)).toBe(false);
    expect(rangeContains(h, r, r.to - 1)).toBe(true);
    expect(rangeContains(h, h.span, h.span.to)).toBe(true);
  });
});

describe('stepping a selection by keyboard', () => {
  const h = buildHistogram([], W24H, WIDE, READ_ALL);
  const n = h.buckets.length;
  const bucket = (i: number) => ({ from: h.buckets[i].start, to: h.buckets[i].end });
  const span = (i: number, j: number) => ({ from: h.buckets[i].start, to: h.buckets[j].end });

  it('starts at the newest bucket from no selection', () => {
    expect(stepSelection(h, null, { kind: 'move', by: -1 })).toEqual(bucket(n - 1));
    expect(stepSelection(h, null, { kind: 'move', by: 1 })).toEqual(bucket(n - 1));
  });

  it('moves one bucket and keeps the width', () => {
    expect(stepSelection(h, bucket(10), { kind: 'move', by: 1 })).toEqual(bucket(11));
    expect(stepSelection(h, span(10, 12), { kind: 'move', by: -1 })).toEqual(span(9, 11));
  });

  it('clamps at both ends', () => {
    expect(stepSelection(h, bucket(0), { kind: 'move', by: -1 })).toEqual(bucket(0));
    expect(stepSelection(h, bucket(n - 1), { kind: 'move', by: 1 })).toEqual(bucket(n - 1));
    expect(stepSelection(h, span(n - 3, n - 1), { kind: 'move', by: 1 })).toEqual(
      span(n - 3, n - 1),
    );
  });

  it('extends outward one bucket and clamps', () => {
    expect(stepSelection(h, bucket(10), { kind: 'extend', by: 1 })).toEqual(span(10, 11));
    expect(stepSelection(h, bucket(10), { kind: 'extend', by: -1 })).toEqual(span(9, 10));
    expect(stepSelection(h, span(0, 3), { kind: 'extend', by: -1 })).toEqual(span(0, 3));
    expect(stepSelection(h, span(n - 2, n - 1), { kind: 'extend', by: 1 })).toEqual(
      span(n - 2, n - 1),
    );
  });

  it('pages by a tick step, in whole buckets, and clamps', () => {
    const moved = stepSelection(h, bucket(20), { kind: 'page', by: 1 });
    expect(moved.to - moved.from).toBe(h.step);
    expect(moved.from).toBeGreaterThan(bucket(20).from + h.step);
    expect((moved.from - h.span.from) % h.step).toBe(0);
    expect(stepSelection(h, bucket(1), { kind: 'page', by: -1 })).toEqual(bucket(0));
    expect(stepSelection(h, bucket(n - 2), { kind: 'page', by: 1 })).toEqual(bucket(n - 1));
  });

  it('goes to either end of the span', () => {
    expect(stepSelection(h, bucket(10), { kind: 'home' })).toEqual(bucket(0));
    expect(stepSelection(h, bucket(10), { kind: 'end' })).toEqual(bucket(n - 1));
  });

  it('works on one bucket and on a clipped last bucket', () => {
    const w = { since: '2026-12-03T10:00:00.000Z', until: '2026-12-03T10:07:00.000Z' };
    const small = buildHistogram([], w, WIDE, READ_ALL);
    expect(small.buckets).toHaveLength(2);
    const last = small.buckets[1];
    expect(stepSelection(small, null, { kind: 'move', by: 1 })).toEqual({
      from: last.start,
      to: last.end,
    });
    const one = buildHistogram(
      [],
      { since: w.since, until: '2026-12-03T10:03:00.000Z' },
      WIDE,
      READ_ALL,
    );
    expect(stepSelection(one, null, { kind: 'move', by: 1 })).toEqual(one.span);
  });
});

describe('readouts and the screen-reader table', () => {
  const since = UNTIL - DAY;
  const t = since + 2 * HOUR;
  const items = [
    item(t),
    refused(t + 1, { typeTier: 1 }),
    item(t + 2),
    item(since + 6 * HOUR),
    refused(since + 6 * HOUR + 1),
  ];
  const h = buildHistogram(items, W24H, WIDE, READ_ALL);

  it('sums a range: events, refused, tier-1', () => {
    const r = rangeReadout(h, h.span);
    expect(r).toMatchObject({ events: 5, refused: 2, tier1: 1, partial: false });
    const one = rangeReadout(h, snapRange(h, t, t));
    expect(one).toMatchObject({ events: 3, refused: 1, tier1: 1 });
  });

  it('withholds the counts of a range that touches the unread part', () => {
    const readFrom = since + 3 * HOUR;
    const part = buildHistogram(items, W24H, WIDE, { readFrom, complete: false });
    const r = rangeReadout(part, part.span);
    expect(r).toMatchObject({ events: null, refused: null, partial: true });
  });

  it('lists the non-empty buckets with their counts, oldest first', () => {
    const rows = histogramRows(h);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ events: 3, refused: 1, tier1: 1, partial: false });
    expect(rows[1]).toMatchObject({ events: 2, refused: 1, tier1: 0 });
    expect(rows[0].from).toBeLessThan(rows[1].from);
    expect(rows[0].to).toBeLessThanOrEqual(rows[1].from);
  });

  it('gives an unread bucket that holds events a row with no counts', () => {
    const readFrom = t + 5;
    const part = buildHistogram(items, W24H, WIDE, { readFrom, complete: false });
    const rows = histogramRows(part);
    expect(rows[0]).toMatchObject({ events: null, refused: null, tier1: null, partial: true });
  });

  it('has no rows for an empty window', () => {
    expect(histogramRows(buildHistogram([], W24H, WIDE, READ_ALL))).toEqual([]);
  });
});

describe('buckets on the local clock', () => {
  // The suite does not pin a time zone, so these use local Date arithmetic and hold in any zone.
  const localMidnight = (at: number) => {
    const d = new Date(at);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const nextDay = (at: number) => {
    const d = new Date(at);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  };
  const ODD_END = new Date(2026, 11, 3, 12, 17, 41).getTime();
  const odd = (from: number, to: number) => ({
    since: new Date(from).toISOString(),
    until: new Date(to).toISOString(),
  });
  const spread = (from: number, to: number, n: number) =>
    Array.from({ length: n }, (_, i) => item(from + Math.floor(((to - from) * i) / (n - 1))));

  it('puts every interior day bucket on local midnight over 90 days', () => {
    const from = ODD_END - 90 * DAY;
    const h = buildHistogram([], odd(from, ODD_END), PANEL, READ_ALL);
    expect(h.size).toEqual({ count: 1, unit: 'day' });
    const interior = h.buckets.slice(1, -1);
    expect(interior.length).toBeGreaterThan(80);
    for (const b of interior) {
      expect(b.start).toBe(localMidnight(b.start));
      expect(b.end).toBe(nextDay(b.start));
    }
  });

  it('puts a 24h window on clock multiples of the step', () => {
    const h = buildHistogram([], odd(ODD_END - DAY, ODD_END), PANEL, READ_ALL);
    expect(h.step).toBeLessThan(DAY);
    const minutes = (at: number) => new Date(at).getHours() * 60 + new Date(at).getMinutes();
    for (const b of h.buckets.slice(1)) expect(minutes(b.start) % (h.step / MIN)).toBe(0);
    for (const b of h.buckets.slice(0, -1)) expect(minutes(b.end) % (h.step / MIN)).toBe(0);
  });

  it('clips the first and last bucket and counts every event once', () => {
    const from = ODD_END - 90 * DAY;
    const items = spread(from, ODD_END, 500);
    const h = buildHistogram(items, odd(from, ODD_END), PANEL, READ_ALL);
    expect(h.buckets[0].start).toBe(from);
    expect(h.buckets[h.buckets.length - 1].end).toBe(ODD_END);
    expect(h.buckets[0].end).toBe(nextDay(from));
    expect(h.buckets.reduce((n, b) => n + (bucketCount(b) ?? 0), 0)).toBe(items.length);
    const ids = h.buckets.flatMap((b) => [...b.itemIds]);
    expect(new Set(ids).size).toBe(items.length);
    h.buckets.forEach((b, i) => {
      if (i > 0) expect(b.start).toBe(h.buckets[i - 1].end);
    });
  });

  it('keeps midnight-to-midnight day buckets across a DST change', () => {
    // Every zone with DST changes in March or October/November; a span over both months crosses one.
    const from = new Date(2026, 1, 20, 9, 13).getTime();
    const to = new Date(2026, 10, 10, 9, 13).getTime();
    const h = buildHistogram([], odd(from, to), PANEL, READ_ALL);
    expect(h.size).toEqual({ count: 1, unit: 'day' });
    for (const b of h.buckets.slice(1, -1)) {
      expect(b.start).toBe(localMidnight(b.start));
      expect(b.end).toBe(nextDay(b.start));
    }
  });
});
