/**
 * @module sidepanel/activity/activityHistogram
 * @description The model behind Timeline A: events binned on the size ladder with landed,
 * refused and other counts, tier-1 marks, the unread range, axis ticks, zoom re-binning,
 * and the selection arithmetic (px to time, snapping, stepping). It is pure.
 *
 * @remarks
 * - Bucket edges fall on the local clock, as the axis ticks do: day buckets on local midnight
 *   (by calendar, so a DST day is 23 or 25 hours), shorter ones on multiples of the step. The
 *   first and last buckets are clipped to the span, so they can be narrower than the step. The
 *   last holds an event exactly at the span's end.
 * - A bucket that touches the unread range is `partial`. It has no count, and the maximum
 *   ignores it: what was not read is never drawn as a number.
 * - A zoom re-bins a sub-range of the items already read. Nothing is read again.
 *
 * @see docs/activity.md
 */
import { formatTime } from '../../shared/utils/dateFormat';
import type { ActivityItem } from './activityItems';
import type { ActivityWindow } from './activityWindow';
import type { ActivityKind } from './activitySentences';
import { axisLabels, instrumentTicks, windowSpan, type TimeRange } from './instrument';

/** The fields of an item the histogram reads. */
export type HistogramItem = Pick<ActivityItem, 'id' | 'at' | 'kind' | 'outcomeClass' | 'typeTier'>;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Bucket sizes, smallest first. */
export const BUCKET_LADDER_MS: readonly number[] = [
  5 * MINUTE_MS,
  15 * MINUTE_MS,
  30 * MINUTE_MS,
  HOUR_MS,
  3 * HOUR_MS,
  6 * HOUR_MS,
  12 * HOUR_MS,
  DAY_MS,
];

/** The most buckets a histogram draws. */
export const MAX_BUCKETS = 96;

/** Width of one bar with its gap, px. */
export const BAR_PX = 4.4;
/** The y-axis gutter left of the bars, px. */
export const GUTTER_PX = 28;
/** Average width of an axis label character, px. */
const LABEL_CHAR_PX = 6.4;
/** The most gridlines the zoomed fallback draws. */
const MAX_ZOOM_TICKS = 6;

/** Counts of one kind in one bucket. */
export interface KindCounts {
  landed: number;
  refused: number;
  /** Any other or absent outcome. */
  other: number;
}

/** One bar. */
export interface HistogramBucket {
  /** Epoch ms. */
  start: number;
  /** Exclusive, except the last bucket's, which holds an event at the span's end. */
  end: number;
  landed: number;
  refused: number;
  /** Any other or absent outcome. */
  other: number;
  byKind: Partial<Record<ActivityKind, KindCounts>>;
  /** Ids of the events whose type is tier 1, in the order the items came. */
  tier1: readonly string[];
  /** A tier-1 event here was refused: the diamond is filled. */
  tier1Refused: boolean;
  /** Ids of every event here, in the order the items came. */
  itemIds: readonly string[];
  /** Touches the unread range: hatched, with no count. */
  partial: boolean;
}

/** The bucket size in parts, for `40 per hour`. */
export interface BucketSizeLabel {
  count: number;
  unit: 'min' | 'hour' | 'day';
}

/** One gridline. */
export interface HistogramTick {
  at: number;
  /** Px from the plot's left edge. */
  x: number;
  label: string;
  /** Drawn with its label: it is a labelled tick and fits. */
  labelled: boolean;
}

/** One row of the screen-reader table: a non-empty bucket. */
export interface HistogramRow {
  from: number;
  to: number;
  /** `null` when the bucket touches the unread range. */
  events: number | null;
  refused: number | null;
  tier1: number | null;
  partial: boolean;
}

/** What a range holds, for the live readout. */
export interface RangeReadout {
  from: number;
  to: number;
  buckets: number;
  /** `null` when any bucket in the range is partial. */
  events: number | null;
  refused: number | null;
  tier1: number | null;
  partial: boolean;
}

/** The histogram to draw. */
export interface Histogram {
  /** The span drawn: the window, or the zoom inside it. */
  span: TimeRange;
  step: number;
  size: BucketSizeLabel;
  widthPx: number;
  /** The bars' width, px. */
  plotPx: number;
  /** Oldest first. */
  buckets: readonly HistogramBucket[];
  /** The tallest complete bucket; `null` when none holds an event. */
  max: number | null;
  /** The part of the span not read, while an older page exists. */
  unread: TimeRange | null;
  ticks: readonly HistogramTick[];
  /** Busiest first. A total is `null` unless the span is fully read. */
  kinds: readonly { kind: ActivityKind; total: number | null }[];
  /** `null` unless the span is fully read. */
  refusedTotal: number | null;
  /** Events binned. */
  eventsRead: number;
  /** Every event in the span was read. */
  complete: boolean;
}

/**
 * The most buckets a plot of this width holds.
 *
 * @param widthPx - The chart's width, gutter included.
 */
export function maxBucketsFor(widthPx: number): number {
  return Math.max(1, Math.min(MAX_BUCKETS, Math.floor((widthPx - GUTTER_PX) / BAR_PX)));
}

/**
 * The smallest ladder step that draws a span in at most `maxBuckets`.
 *
 * @param spanMs - The span's length.
 * @param maxBuckets - The most buckets allowed.
 */
export function bucketStepFor(spanMs: number, maxBuckets: number): number {
  return (
    BUCKET_LADDER_MS.find((step) => spanMs / step <= maxBuckets) ??
    BUCKET_LADDER_MS[BUCKET_LADDER_MS.length - 1]
  );
}

/**
 * A step as a count and a unit.
 *
 * @param step - A ladder step, ms.
 */
export function bucketSizeLabel(step: number): BucketSizeLabel {
  if (step < HOUR_MS) return { count: step / MINUTE_MS, unit: 'min' };
  if (step < DAY_MS) return { count: step / HOUR_MS, unit: 'hour' };
  return { count: step / DAY_MS, unit: 'day' };
}

/**
 * The size as the y label's tail: `per hour`, `per 15 min`, `per 3 hours`.
 *
 * @param size - The bucket size.
 */
export function perText(size: BucketSizeLabel): string {
  if (size.count === 1) return `per ${size.unit}`;
  return `per ${size.count} ${size.unit === 'min' ? 'min' : `${size.unit}s`}`;
}

/** The count of a bucket, or `null` while it touches the unread range. */
export function bucketCount(bucket: HistogramBucket): number | null {
  return bucket.partial ? null : bucket.landed + bucket.refused + bucket.other;
}

/** A zoom clamped to the window, or `null` when nothing is left of it. */
function clampZoom(zoom: TimeRange | undefined, since: number, until: number): TimeRange | null {
  if (!zoom) return null;
  const from = Math.max(zoom.from, since);
  const to = Math.min(zoom.to, until);
  return to > from ? { from, to } : null;
}

/**
 * Gridlines for a span. The instrument's ticks need a span of a few hours; a zoomed
 * hour has none, so it gets gridlines on the local clock at a spacing that fits.
 */
function ticksFor(span: TimeRange, plotPx: number): HistogramTick[] {
  const window = {
    since: new Date(span.from).toISOString(),
    until: new Date(span.to).toISOString(),
  };
  let base = instrumentTicks(window);
  if (base.length < 2 && span.to - span.from <= 2 * DAY_MS) {
    const length = span.to - span.from;
    const spacing =
      BUCKET_LADDER_MS.find((s) => length / s <= MAX_ZOOM_TICKS) ??
      BUCKET_LADDER_MS[BUCKET_LADDER_MS.length - 1];
    const offset = new Date(span.from).getTimezoneOffset() * MINUTE_MS;
    const first = Math.ceil((span.from - offset) / spacing) * spacing + offset;
    base = [];
    for (let at = first; at <= span.to; at += spacing) {
      base.push({ at, label: formatTime(at), labelled: true });
    }
  }
  const length = span.to - span.from;
  const xs = base.map((tick) => (length > 0 ? ((tick.at - span.from) / length) * plotPx : 0));
  const labelPx = Math.max(0, ...base.map((tick) => tick.label.length)) * LABEL_CHAR_PX;
  const shown = new Set(
    axisLabels(
      base.map((tick, i) => (tick.labelled ? xs[i] : null)),
      plotPx,
      labelPx,
    ),
  );
  return base.map((tick, i) => ({
    at: tick.at,
    x: xs[i],
    label: tick.label,
    labelled: shown.has(i),
  }));
}

/** Local-clock offset (epoch minus local wall time), ms, at an instant. */
function offsetAt(at: number): number {
  return new Date(at).getTimezoneOffset() * MINUTE_MS;
}

/** The first local-clock multiple of a sub-day step strictly after `at`. */
function nextClockEdge(at: number, step: number): number {
  const o = offsetAt(at);
  let edge = (Math.floor((at - o) / step) + 1) * step + o;
  // Across a DST change the offset differs at the edge: re-snap on the edge's own clock.
  const o2 = offsetAt(edge);
  if (o2 !== o) {
    edge = Math.floor((edge - o2) / step) * step + o2;
    if (edge <= at) edge = (Math.floor((at - o2) / step) + 1) * step + o2;
  }
  return edge;
}

/** The next local midnight strictly after `at`, by calendar arithmetic. */
function nextLocalMidnight(at: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/**
 * Bucket edges over a span: the span's ends, and between them every local-clock multiple
 * of the step (local midnights for a day step).
 */
function bucketEdges(span: TimeRange, step: number): number[] {
  const edges = [span.from];
  let at = span.from;
  for (;;) {
    at = step >= DAY_MS ? nextLocalMidnight(at) : nextClockEdge(at, step);
    if (at >= span.to) break;
    edges.push(at);
  }
  edges.push(span.to);
  return edges;
}

/** The smallest ladder step whose clock-aligned buckets over a span fit in `maxBuckets`. */
function stepFitting(span: TimeRange, maxBuckets: number): number {
  const first = BUCKET_LADDER_MS.indexOf(bucketStepFor(span.to - span.from, maxBuckets));
  for (let i = first; i < BUCKET_LADDER_MS.length - 1; i++) {
    const step = BUCKET_LADDER_MS[i];
    if (bucketEdges(span, step).length - 1 <= maxBuckets) return step;
  }
  return BUCKET_LADDER_MS[BUCKET_LADDER_MS.length - 1];
}

/** The index of the bucket holding a time: the last whose start is at or before it. */
function indexIn(buckets: readonly { start: number }[], at: number): number {
  let lo = 0;
  let hi = buckets.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (buckets[mid].start <= at) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Bin items on the size ladder over the window, or over a zoom inside it.
 *
 * @param items - Items read; one with `at === null` is skipped.
 * @param window - The window read.
 * @param widthPx - The chart's width, gutter included.
 * @param read - `readFrom`: the oldest moment from which every event was read. `complete`:
 *   no next page exists.
 * @param zoom - A sub-range to re-bin; clamped to the window. Omit it to reset.
 */
export function buildHistogram(
  items: readonly HistogramItem[],
  window: ActivityWindow,
  widthPx: number,
  read: { readFrom: number; complete: boolean },
  zoom?: TimeRange,
): Histogram {
  const { since, until } = windowSpan(window);
  const plotPx = Math.max(0, widthPx - GUTTER_PX);
  if (!(until > since)) {
    return {
      span: { from: since, to: until },
      step: BUCKET_LADDER_MS[0],
      size: bucketSizeLabel(BUCKET_LADDER_MS[0]),
      widthPx,
      plotPx,
      buckets: [],
      max: null,
      unread: null,
      ticks: [],
      kinds: [],
      refusedTotal: null,
      eventsRead: 0,
      complete: read.complete,
    };
  }
  const span = clampZoom(zoom, since, until) ?? { from: since, to: until };
  const step = stepFitting(span, maxBucketsFor(widthPx));
  const complete = read.complete || read.readFrom <= span.from;
  const unread: TimeRange | null = complete
    ? null
    : { from: span.from, to: Math.min(span.to, read.readFrom) };

  const edges = bucketEdges(span, step);
  const count = edges.length - 1;
  const buckets = Array.from({ length: count }, (_, i) => ({
    start: edges[i],
    end: edges[i + 1],
    landed: 0,
    refused: 0,
    other: 0,
    byKind: {} as Partial<Record<ActivityKind, KindCounts>>,
    tier1: [] as string[],
    tier1Refused: false,
    itemIds: [] as string[],
    partial: unread !== null && edges[i] < unread.to,
  }));

  const kindTotals = new Map<ActivityKind, number>();
  let eventsRead = 0;
  let refusedTotal = 0;
  for (const item of items) {
    const at = item.at;
    if (at === null || !(at >= span.from && at <= span.to)) continue;
    const bucket = buckets[indexIn(buckets, at)];
    const slot =
      item.outcomeClass === 'landed'
        ? 'landed'
        : item.outcomeClass === 'refused'
          ? 'refused'
          : 'other';
    bucket[slot] += 1;
    const kind = (bucket.byKind[item.kind] ??= { landed: 0, refused: 0, other: 0 });
    kind[slot] += 1;
    bucket.itemIds.push(item.id);
    if (item.typeTier === 1) {
      bucket.tier1.push(item.id);
      if (slot === 'refused') bucket.tier1Refused = true;
    }
    kindTotals.set(item.kind, (kindTotals.get(item.kind) ?? 0) + 1);
    if (slot === 'refused') refusedTotal += 1;
    eventsRead += 1;
  }

  let max = 0;
  for (const b of buckets) {
    if (!b.partial) max = Math.max(max, b.landed + b.refused + b.other);
  }
  const kinds = [...kindTotals]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([kind, total]) => ({ kind, total: complete ? total : null }));

  return {
    span,
    step,
    size: bucketSizeLabel(step),
    widthPx,
    plotPx,
    buckets,
    max: max > 0 ? max : null,
    unread,
    ticks: ticksFor(span, plotPx),
    kinds,
    refusedTotal: complete ? refusedTotal : null,
    eventsRead,
    complete,
  };
}

/**
 * The index of the bucket holding a time. A time outside the span takes the nearest
 * bucket, and the span's end the last.
 *
 * @param h - The histogram.
 * @param at - Epoch ms.
 */
export function bucketIndexAt(h: Histogram, at: number): number {
  const last = h.buckets.length - 1;
  if (last < 0) return 0;
  return indexIn(h.buckets, at);
}

/**
 * The time under an x in the plot, clamped to the span.
 *
 * @param h - The histogram.
 * @param px - Px from the plot's left edge.
 */
export function timeAtPx(h: Histogram, px: number): number {
  if (h.plotPx <= 0) return h.span.from;
  const ratio = Math.max(0, Math.min(1, px / h.plotPx));
  return Math.round(h.span.from + ratio * (h.span.to - h.span.from));
}

/**
 * The x of a time in the plot, px from its left edge. Not clamped.
 *
 * @param h - The histogram.
 * @param at - Epoch ms.
 */
export function pxAtTime(h: Histogram, at: number): number {
  const length = h.span.to - h.span.from;
  return length > 0 ? ((at - h.span.from) / length) * h.plotPx : 0;
}

/**
 * The range covering the buckets under two times, in either order: a press (one time
 * twice) is one bucket. Its end is exclusive, as a bucket's is.
 *
 * @param h - The histogram.
 * @param a - Epoch ms.
 * @param b - Epoch ms.
 */
export function snapRange(h: Histogram, a: number, b: number): TimeRange {
  if (h.buckets.length === 0) return { from: Math.min(a, b), to: Math.max(a, b) };
  const lo = bucketIndexAt(h, Math.min(a, b));
  const hi = bucketIndexAt(h, Math.max(a, b));
  return { from: h.buckets[lo].start, to: h.buckets[hi].end };
}

/**
 * The snapped range of a drag between two x positions.
 *
 * @param h - The histogram.
 * @param x1 - Px where the drag began.
 * @param x2 - Px where it is now.
 */
export function rangeFromPx(h: Histogram, x1: number, x2: number): TimeRange {
  return snapRange(h, timeAtPx(h, x1), timeAtPx(h, x2));
}

/**
 * Whether a time is in a snapped range: its end is the next bucket's, except at the
 * span's end, which the last bucket holds.
 *
 * @param h - The histogram the range was snapped on.
 * @param range - The range.
 * @param at - Epoch ms.
 */
export function rangeContains(h: Histogram, range: TimeRange, at: number): boolean {
  return at >= range.from && (at < range.to || (at === range.to && range.to === h.span.to));
}

/**
 * Whether a range re-bins finer than the histogram now is.
 *
 * @param h - The histogram.
 * @param range - The range to zoom to.
 */
export function canZoomIn(h: Histogram, range: TimeRange): boolean {
  return stepFitting(range, maxBucketsFor(h.widthPx)) < h.step;
}

/** What a key does to a selection. */
export type SelectionStep =
  /** One bucket, keeping the width. */
  | { kind: 'move'; by: -1 | 1 }
  /** Grow outward by one bucket: later for `1`, earlier for `-1`. */
  | { kind: 'extend'; by: -1 | 1 }
  /** One tick step, in whole buckets. */
  | { kind: 'page'; by: -1 | 1 }
  | { kind: 'home' }
  | { kind: 'end' };

/** Buckets between two gridlines. */
function pageBuckets(h: Histogram): number {
  if (h.ticks.length >= 2) {
    return Math.max(1, Math.round((h.ticks[1].at - h.ticks[0].at) / h.step));
  }
  return Math.max(1, Math.floor(h.buckets.length / 4));
}

/**
 * The selection after a key, on bucket edges. No selection starts at the newest bucket
 * for any move; a move clamps at the span's ends and keeps the width.
 *
 * @param h - The histogram.
 * @param selection - The range now, or `null`.
 * @param step - What the key asks.
 */
export function stepSelection(
  h: Histogram,
  selection: TimeRange | null,
  step: SelectionStep,
): TimeRange {
  const n = h.buckets.length;
  if (n === 0) return { ...h.span };
  let lo = n - 1;
  let hi = n - 1;
  if (selection) {
    lo = bucketIndexAt(h, selection.from);
    hi = Math.max(lo, bucketIndexAt(h, selection.to - 1));
  }
  const width = hi - lo;
  const shift = (by: number) => {
    lo = Math.max(0, Math.min(n - 1 - width, lo + by));
    hi = lo + width;
  };
  if (selection || step.kind === 'home' || step.kind === 'end') {
    switch (step.kind) {
      case 'move':
        shift(step.by);
        break;
      case 'page':
        shift(step.by * pageBuckets(h));
        break;
      case 'extend':
        if (step.by > 0) hi = Math.min(n - 1, hi + 1);
        else lo = Math.max(0, lo - 1);
        break;
      case 'home':
        shift(-lo);
        break;
      case 'end':
        shift(n - 1 - hi);
        break;
    }
  }
  return { from: h.buckets[lo].start, to: h.buckets[hi].end };
}

/**
 * What a range holds. Counts are `null` when any bucket in it touches the unread range.
 *
 * @param h - The histogram.
 * @param range - A range, usually snapped.
 */
export function rangeReadout(h: Histogram, range: TimeRange): RangeReadout {
  const lo = bucketIndexAt(h, range.from);
  const hi = Math.max(lo, bucketIndexAt(h, range.to - 1));
  const covered = h.buckets.slice(lo, hi + 1);
  const partial = covered.some((b) => b.partial);
  const sum = (pick: (b: HistogramBucket) => number) =>
    partial ? null : covered.reduce((total, b) => total + pick(b), 0);
  return {
    from: range.from,
    to: range.to,
    buckets: covered.length,
    events: sum((b) => b.landed + b.refused + b.other),
    refused: sum((b) => b.refused),
    tier1: sum((b) => b.tier1.length),
    partial,
  };
}

/**
 * The screen-reader table: one row per bucket that holds an event, oldest first.
 *
 * @param h - The histogram.
 */
export function histogramRows(h: Histogram): HistogramRow[] {
  return h.buckets
    .filter((b) => b.itemIds.length > 0)
    .map((b) => ({
      from: b.start,
      to: b.end,
      events: b.partial ? null : b.itemIds.length,
      refused: b.partial ? null : b.refused,
      tier1: b.partial ? null : b.tier1.length,
      partial: b.partial,
    }));
}
