/**
 * @module sidepanel/components/activity/BucketRow
 * @description One lane in the activity bar's bucket **rack**: an Okta
 * rate-limit family drawn as a label line above a full-width track, where the
 * track is that family's *remaining rate-limit budget*.
 *
 * Okta enforces quotas per endpoint family, so lanes of identical geometry are
 * what make the families comparable at a glance. The track's denominator is
 * `remaining`, never `limit`: running requests fill from the left, queued and
 * planned work continues as a dashed extension, and the pale tail is the
 * headroom left once this work drains. Work that exceeds the budget saturates
 * the track and the tail disappears.
 *
 * A remembered-idle bucket reports true zero counts and a `null` budget, so the
 * lane has four mutually exclusive forms and two of them draw no scale at all:
 *
 * | Form                    | Track                              | Words                         |
 * | ----------------------- | ---------------------------------- | ----------------------------- |
 * | gated                   | {@link COOLDOWN_HATCH}, whole      | `cooling down · 24s`          |
 * | working, budget known   | running → queued → pale headroom   | `4 running · 61 queued`       |
 * | working, budget unknown | {@link UNKNOWN_HATCH}, whole       | `2 running · 8 queued`        |
 * | at rest                 | empty                              | `at rest · 40s ago`           |
 *
 * No lane prints a `remaining/limit` pair; the exact figures sit on the track's
 * accessible name. Nothing here needs hue to be legible — every magnitude the
 * track draws is also stated in words, and every pattern is static.
 */
import React from 'react';
import type { BucketState } from '@/shared/scheduler/types';
import { Badge } from '../shared';
import { COOLDOWN_HATCH, QUEUED_DASHES, UNKNOWN_HATCH } from './hatches';

/** Props for {@link BucketRow}. */
export interface BucketRowProps {
  /** The bucket state as published by the scheduler. */
  bucket: BucketState;
  /**
   * The remaining-percentage at or below which the scheduler backs off, learned
   * from the org's own setting, so the lane's "low" treatment marks the line the
   * scheduler acts on.
   */
  lowThresholdPercent: number;
  /** Milliseconds since the epoch, supplied by the bar's clock so every lane ticks together. */
  now: number;
}

/** Short bucket label: `/api/v1/users` reads as `users`. */
function bucketLabel(bucket: string): string {
  return bucket.replace(/^\/api\/v1\//, '');
}

/** Format a millisecond duration as a coarse `Xm Ys` / `Xs` countdown. */
function countdown(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds >= 60) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${seconds}s`;
}

/**
 * How long ago something happened, coarsely.
 *
 * @param ms - Elapsed milliseconds. Negative input (clock skew across the
 * worker boundary) reads as `just now`; non-finite input reads as `recently`.
 * @returns A label such as `2m ago`.
 */
export function sinceLabel(ms: number): string {
  // `Math.max(0, NaN)` is NaN, so the clamp below cannot catch a non-finite
  // input: every later comparison is false and the hours branch prints
  // `NaNh ago`.
  if (!Number.isFinite(ms)) return 'recently';
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

/**
 * How much of this bucket's quota is left, as a percentage — or `null` when Okta
 * has not reported on it. `null` is not zero: an unobserved bucket has an
 * unknown budget, and colouring it as exhausted would be a claim.
 */
export function headroomPercent(bucket: BucketState): number | null {
  if (bucket.limit === null || bucket.limit <= 0 || bucket.remaining === null) return null;
  return (bucket.remaining / bucket.limit) * 100;
}

/**
 * Whether this bucket carries an activity timestamp that can be subtracted.
 *
 * The check is "is this a finite number", not "is this not null": the value
 * crosses the service-worker boundary, and a **missing** field passes
 * `!== null`, making `now - undefined` render as `last active NaNh ago`. A
 * bucket whose timestamp cannot be read says `at rest` and stops.
 */
export function activeAt(bucket: BucketState): number | null {
  return typeof bucket.lastActiveAt === 'number' && Number.isFinite(bucket.lastActiveAt)
    ? bucket.lastActiveAt
    : null;
}

/**
 * The denominator the track is drawn against, or `null` when there is none.
 *
 * `remaining`, not `limit`: the lane answers "will the queued work fit in what
 * is left". A non-positive or unreadable remainder yields `null`.
 */
export function budgetDenominator(bucket: BucketState): number | null {
  const { remaining } = bucket;
  if (typeof remaining !== 'number' || !Number.isFinite(remaining) || remaining <= 0) return null;
  return remaining;
}

/** The four mutually exclusive forms a lane can take. */
export type LaneForm = 'gated' | 'working' | 'unmeasured' | 'at-rest';

/**
 * Widths of the two drawn segments, as CSS percentage strings.
 *
 * Clamped so the pair can never exceed the track: work that overruns the
 * remaining budget saturates the lane and leaves no pale tail. Strings because
 * they are applied as inline styles, which also makes them assertable in a
 * story runner that loads no CSS.
 */
export function laneWidths(
  bucket: BucketState,
  denominator: number,
): { running: string; queued: string } {
  const running = Math.min(Math.max(bucket.active, 0) / denominator, 1);
  const queued = Math.min(
    (Math.max(bucket.queued, 0) + Math.max(bucket.planned, 0)) / denominator,
    1 - running,
  );
  return { running: `${running * 100}%`, queued: `${queued * 100}%` };
}

/**
 * Render one bucket's lane.
 *
 * @param props - See {@link BucketRowProps}.
 */
const BucketRow: React.FC<BucketRowProps> = ({ bucket, lowThresholdPercent, now }) => {
  const percent = headroomPercent(bucket);
  const low = percent !== null && percent <= lowThresholdPercent;
  const gatedFor = bucket.gatedUntil !== null ? Math.max(0, bucket.gatedUntil - now) : 0;
  const gated = gatedFor > 0;

  const work = bucket.active + bucket.queued + bucket.planned;
  const denominator = budgetDenominator(bucket);

  const form: LaneForm = gated
    ? 'gated'
    : work === 0
      ? 'at-rest'
      : denominator === null
        ? 'unmeasured'
        : 'working';

  const widths =
    form === 'working' && denominator !== null ? laneWidths(bucket, denominator) : null;

  const activeSince = activeAt(bucket);
  const label = bucketLabel(bucket.bucket);

  // Every magnitude the track draws is also stated here, so the lane is
  // readable with the patterns ignored entirely.
  const words =
    form === 'gated'
      ? `cooling down · ${countdown(gatedFor)}`
      : form === 'at-rest'
        ? `at rest${activeSince !== null ? ` · ${sinceLabel(now - activeSince)}` : ''}`
        : [
            `${bucket.active} running`,
            bucket.queued > 0 ? `${bucket.queued} queued` : null,
            bucket.planned > 0 ? `${bucket.planned} planned` : null,
          ]
            .filter(Boolean)
            .join(' · ');

  // The exact figures live on the track's accessible name, so precision is
  // available without a `480/600` pair competing with the track's shape. A
  // bucket whose window has expired reads as "not reported", like one Okta has
  // never spoken about.
  const budgetPhrase =
    bucket.limit === null || bucket.remaining === null
      ? 'budget not reported'
      : `${bucket.remaining} of ${bucket.limit} requests remaining`;

  return (
    <div
      data-testid={`activity-bucket-${bucket.bucket}`}
      data-low={low ? 'true' : undefined}
      data-gated={gated ? 'true' : undefined}
      data-state={form}
      className="flex flex-col gap-1 px-(--sp-gutter) py-1.5"
    >
      <div className="flex items-baseline gap-2 text-xs">
        <span className="shrink-0 truncate font-medium text-neutral-900">{label}</span>
        <span
          data-testid={`activity-bucket-words-${bucket.bucket}`}
          className={`ms-auto min-w-0 truncate ${gated ? 'text-danger-text' : 'text-neutral-600'}`}
        >
          {words}
        </span>
        {low && (
          <Badge variant="danger" testId={`activity-bucket-low-${bucket.bucket}`}>
            low
          </Badge>
        )}
      </div>

      <div
        role="img"
        aria-label={`${label}: ${words}, ${budgetPhrase}`}
        data-testid={`activity-bucket-track-${bucket.bucket}`}
        className="relative h-2.5 w-full overflow-hidden rounded-full bg-primary-light"
      >
        {form === 'gated' && (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ backgroundImage: COOLDOWN_HATCH }}
          />
        )}

        {form === 'unmeasured' && (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-neutral-50"
            style={{ backgroundImage: UNKNOWN_HATCH }}
          />
        )}

        {form === 'at-rest' && (
          <div aria-hidden="true" className="absolute inset-0 bg-neutral-100" />
        )}

        {widths !== null && (
          <div aria-hidden="true" className="absolute inset-y-0 left-0 flex w-full">
            <div
              data-testid={`activity-bucket-running-${bucket.bucket}`}
              className="h-full bg-primary"
              style={{ width: widths.running }}
            />
            <div
              data-testid={`activity-bucket-queued-${bucket.bucket}`}
              className="h-full"
              style={{ width: widths.queued, backgroundImage: QUEUED_DASHES }}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default BucketRow;
