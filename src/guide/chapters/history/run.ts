/**
 * @module guide/chapters/history/run
 * @description The bulk run the activity bar shows, derived from one counted number.
 * @see docs/guide.md
 */
import type { ActivityView } from '../../../sidepanel/hooks/useActivityBar';
import { clock, estimateEta } from '../../../sidepanel/hooks/activityEta';

/** A frozen clock: the bar's countdowns derive from `now`, so a live one would drift. */
const FIXED_NOW = 1_760_000_000_000;

/** The run's shape: how many items, how many failed, and where the bar first sees it. */
export const RUN_TOTAL = 120;
const RUN_FAILED = 1;
/** Items settled when the bar first shows the run: a third of the way through. */
export const RUN_SEEN_AT = 42;
/** Wall clock at that point, and how long the rest took. */
const RUN_ELAPSED_AT_SEEN_MS = 18_000;
const RUN_REST_MS = 34_000;
/** The bucket's limit, and its headroom before the run started spending it. */
const BUCKET_LIMIT = 600;
const BUCKET_REMAINING_AT_START = 330;

/**
 * The bar's view of a bulk removal with `done` items settled, every figure
 * derived from that one number so they can be counted together: the counter,
 * the percentage, the elapsed clock, the time left (through the panel's own
 * estimator), the ledger's spent and remaining, and the bucket's headroom.
 * At the last item the estimate is gone rather than a guess, and Cancel has
 * nothing left to stop.
 */
export function runAt(done: number): ActivityView {
  const total = RUN_TOTAL;
  const left = total - done;
  const finished = left === 0;
  const elapsedMs = Math.round(
    RUN_ELAPSED_AT_SEEN_MS + (RUN_REST_MS * (done - RUN_SEEN_AT)) / (total - RUN_SEEN_AT),
  );
  const inFlight = finished ? 0 : 2;
  const queued = Math.min(6, left);
  const remaining = BUCKET_REMAINING_AT_START - done;
  return {
    statusLabel: 'Processing',
    statusColorVar: 'var(--color-info)',
    busy: true,
    operationActive: true,
    operationName: 'Removing members',
    current: done,
    total,
    percentage: Math.round((done / total) * 100),
    elapsedLabel: clock(Math.floor(elapsedMs / 1000)),
    eta: finished ? null : estimateEta({ done, total, elapsedMs, longestGateMs: 0 }),
    opCompleted: done - RUN_FAILED,
    opActive: inFlight,
    opFailed: RUN_FAILED,
    queueLength: queued,
    activeRequests: inFlight,
    rateLimit: { remaining, limit: BUCKET_LIMIT, low: false },
    processed: 0,
    failed: 0,
    isCancelling: false,
    canCancel: !finished,
    buckets: [
      {
        bucket: '/api/v1/groups',
        limit: BUCKET_LIMIT,
        remaining,
        resetAt: FIXED_NOW + 60_000,
        queued,
        active: inFlight,
        planned: left,
        gatedUntil: null,
        lastActiveAt: FIXED_NOW - 1_000,
      },
    ],
    lowThresholdPercent: 10,
    operations: [
      {
        id: 'remove',
        name: 'Removing members',
        startedAt: FIXED_NOW - elapsedMs,
        legs: [
          {
            id: 'groups-leg',
            bucket: '/api/v1/groups',
            method: 'DELETE',
            estimated: total,
            spent: done,
            remaining: left,
            approximate: false,
            maxPerMinute: null,
            pacedUntil: null,
          },
        ],
        spent: done,
        estimated: total,
        remaining: left,
        approximate: false,
        pacedUntil: null,
      },
    ],
    now: FIXED_NOW,
  };
}

/** A bulk removal a third of the way through, with one item already failed. */
export const runInProgress: ActivityView = runAt(RUN_SEEN_AT);
