/**
 * @module sidepanel/activity/activityBuckets
 * @description The Activity timeline's arithmetic: a bucket size from a fixed ladder, and
 * events counted per bucket and lane. It is pure.
 *
 * @remarks
 * - Buckets are counted from what was read. The part of the window older than the oldest event
 *   read, while another page exists, is not read: it is drawn as such, never as zero.
 *
 * @see docs/activity.md
 */
import type { ActivityItem } from './activityItems';
import type { ActivityWindow } from './activityWindow';
import { actorGroupOf, type ActorGroup } from './actorAttribution';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** Bucket sizes, smallest first. */
export const BUCKET_LADDER_MS: readonly number[] = [
  5 * MINUTE_MS,
  15 * MINUTE_MS,
  30 * MINUTE_MS,
  HOUR_MS,
  3 * HOUR_MS,
  6 * HOUR_MS,
  12 * HOUR_MS,
  24 * HOUR_MS,
];

/** The most buckets a timeline draws. */
export const MAX_BUCKETS = 96;

/** A timeline lane: an actor group, or `other` for unclassified actors. */
export type TimelineLane = ActorGroup | 'other';

/** One bucket's counts. */
export interface TimelineBucket {
  /** Bucket start, epoch millis. */
  start: number;
  /** Bucket end (exclusive), epoch millis. */
  end: number;
  counts: Record<TimelineLane, number>;
  failures: number;
}

/**
 * The smallest ladder step that draws the window in at most {@link MAX_BUCKETS}.
 *
 * @param window - The window.
 */
export function bucketSize(window: ActivityWindow): number {
  const span = Date.parse(window.until) - Date.parse(window.since);
  return (
    BUCKET_LADDER_MS.find((step) => span / step <= MAX_BUCKETS) ??
    BUCKET_LADDER_MS[BUCKET_LADDER_MS.length - 1]
  );
}

/**
 * Count items per bucket and lane, oldest bucket first.
 *
 * @param items - The items read.
 * @param window - The window they were read from.
 */
export function bucketize(
  items: readonly ActivityItem[],
  window: ActivityWindow,
): TimelineBucket[] {
  const since = Date.parse(window.since);
  const until = Date.parse(window.until);
  const step = bucketSize(window);
  const buckets: TimelineBucket[] = [];
  for (let start = since; start < until; start += step) {
    buckets.push({
      start,
      end: Math.min(start + step, until),
      counts: { people: 0, automation: 0, okta: 0, other: 0 },
      failures: 0,
    });
  }
  for (const item of items) {
    const at = Date.parse(item.published);
    if (!(at >= since && at <= until)) continue;
    const bucket = buckets[Math.min(buckets.length - 1, Math.floor((at - since) / step))];
    if (!bucket) continue;
    bucket.counts[actorGroupOf(item.attribution.actorClass) ?? 'other'] += 1;
    if (item.outcomeClass === 'refused') bucket.failures += 1;
  }
  return buckets;
}
