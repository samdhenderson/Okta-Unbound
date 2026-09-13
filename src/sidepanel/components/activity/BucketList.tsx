/**
 * @module sidepanel/components/activity/BucketList
 * @description The bucket **rack** of the expanded activity bar: every Okta
 * rate-limit family the scheduler is tracking, as parallel lanes of identical
 * geometry.
 *
 * **The rack does not filter.** The scheduler's published set is already the
 * answer to "which buckets matter" — it emits a lane only for a family that has
 * been observed, has work against it, is planned for, or settled inside the
 * memory window, bounded by LRU eviction. A lane appears when the scheduler
 * starts tracking a bucket and disappears when it forgets it, on one clock.
 *
 * The rack is scrollable rather than truncated, so every lane stays reachable
 * without reintroducing that filter a layer down.
 */
import React from 'react';
import type { BucketState } from '@/shared/scheduler/types';
import BucketRow from './BucketRow';
import RackLegend from './RackLegend';

/** Props for {@link BucketListProps}. */
export interface BucketListProps {
  /** Buckets as published by the scheduler, most-pressured first. */
  buckets: BucketState[];
  /** The org-learned back-off line the lanes mark against. */
  lowThresholdPercent: number;
  /** Shared clock tick, so every countdown in the bar moves together. */
  now: number;
}

/**
 * Render the bucket rack, or nothing at all when no bucket is being tracked.
 *
 * The empty case is `null`, not an empty-state message: a scheduler that has not
 * touched Okta yet is not a condition to report, and a placeholder would grow
 * the bar for no information.
 *
 * @param props - See {@link BucketListProps}.
 */
const BucketList: React.FC<BucketListProps> = ({ buckets, lowThresholdPercent, now }) => {
  if (buckets.length === 0) return null;

  return (
    <div data-testid="activity-buckets" className="flex flex-col border-t border-neutral-100 py-1">
      <div className="flex max-h-56 flex-col overflow-y-auto">
        {buckets.map((bucket) => (
          <BucketRow
            key={bucket.bucket}
            bucket={bucket}
            lowThresholdPercent={lowThresholdPercent}
            now={now}
          />
        ))}
      </div>

      <RackLegend />
    </div>
  );
};

export default BucketList;
