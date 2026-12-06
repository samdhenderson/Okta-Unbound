/**
 * @module shared/scheduler/rateLimitDetector
 * @description Parses and tracks Okta rate-limit headers to keep the scheduler below API
 * limits. `ApiScheduler` owns the one detector and asks it whether a bucket is near its limit.
 *
 * @remarks
 * - Okta returns `X-Rate-Limit-Limit` (requests allowed per window), `X-Rate-Limit-Remaining`
 *   (requests left in the window) and `X-Rate-Limit-Reset` (Unix seconds when the window
 *   resets) on each response.
 * - Limits are tracked per Okta rate-limit bucket, plus a most-restrictive global view.
 *   Entries expire once their reset time passes.
 * - A header set that is absent or unreadable is recorded as nothing at all, so an unknown
 *   budget is an absent entry and never a stored number. See
 *   {@link RateLimitDetector.parseHeaders}.
 *
 * @see {@link https://developer.okta.com/docs/reference/rate-limits/ | Okta rate limits}
 * @see docs/scheduler.md
 */

import { createLogger } from '../utils/logger';
import type { RateLimitInfo } from './types';

const log = createLogger('RateLimitDetector');

/** Matches the first resource segment of an `/api/v1/{resource}` path. */
const API_V1_RESOURCE = /^\/api\/v1\/([^/]+)/;

/**
 * Parse one `X-Rate-Limit-*` value, or `null` when it is not a finite number.
 *
 * `parseInt` answers `NaN` for anything it cannot read, and `NaN <= threshold`
 * is `false` — an unreadable budget would read as *calm*. `null` forces the
 * caller to decide explicitly.
 *
 * @param value - A raw header value that has already passed the presence guard.
 * @returns The parsed integer, or `null` for "unknown".
 */
function parseCount(value: string): number | null {
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * What fraction of a bucket's budget is left, as a percentage, or `null` when
 * the budget is not something a percentage can be computed from.
 *
 * **The guard sits at the division, not only at the parse.** A finite
 * `X-Rate-Limit-Limit: 0` is recorded, and `(n / 0) * 100` is `Infinity` while
 * `(0 / 0) * 100` is `NaN`. Both compare `false` against every threshold, so a
 * zero budget would read as calm.
 *
 * `null` means **unknown**, never "plenty": callers fall back to the
 * most-restrictive usable observation anywhere. Shared by both readers of the
 * ratio, {@link RateLimitDetector.isApproachingLimit} and
 * `ApiScheduler.shouldEnterCooldown`, so the guard cannot go missing in one.
 *
 * @param info - A recorded observation.
 * @param inFlightCount - Requests already dispatched whose headers have not come
 * back; subtracted from `remaining` because they have spent budget nothing has
 * counted yet.
 * @returns Percentage of budget remaining, or `null` when the budget is unusable.
 */
export function percentRemaining(info: RateLimitInfo, inFlightCount: number = 0): number | null {
  if (!Number.isFinite(info.limit) || info.limit <= 0) return null;
  const effectiveRemaining = Math.max(0, info.remaining - inFlightCount);
  return (effectiveRemaining / info.limit) * 100;
}

/**
 * The Okta rate-limit bucket an endpoint's quota belongs to.
 *
 * Okta meters per endpoint family, so `/api/v1/apps` can be exhausted while
 * `/api/v1/groups` still has its full budget.
 *
 * The rule is the first resource segment: `/api/v1/apps/{id}/groups?limit=200`
 * and `/api/v1/apps?limit=200` both bucket to `/api/v1/apps`. The key must be
 * **at least as coarse as Okta's real buckets** — merging two observations that
 * share a bucket costs precision, while splitting two that do not would let one
 * family's budget be spent twice. A path that is not `/api/v1/{resource}` keys
 * under itself, isolating an unrecognised surface rather than pooling it.
 *
 * @param endpoint - Okta path, with or without a query string.
 * @returns The bucket key.
 */
export function bucketOf(endpoint: string): string {
  const path = endpoint.split('?')[0];
  const match = API_V1_RESOURCE.exec(path);
  return match ? `/api/v1/${match[1]}` : path;
}

/**
 * Stateful tracker of Okta rate-limit headers. Owned by an `ApiScheduler`;
 * not safe for concurrent mutation across instances.
 */
export class RateLimitDetector {
  /** Latest observation per bucket (see {@link bucketOf}), not per URL. */
  private limits: Map<string, RateLimitInfo> = new Map();
  private globalLimit: RateLimitInfo | null = null;

  /**
   * Parse rate limit headers from an Okta API response.
   *
   * **A header set that is absent, or that does not parse to finite numbers, is
   * "unknown", and unknown is recorded as nothing at all.** The absence of an
   * entry is the only way this module says "no reading": `getForBucket` answers
   * `null`, the judgement methods decline, and `ApiScheduler` gates the bucket
   * on the most-restrictive observation anywhere. Storing the `NaN`s instead
   * would give an entry that never expires and wins every most-restrictive
   * comparison; declining leaves the last readable answer standing.
   *
   * @param headers - Lower-cased response headers from the content script.
   * @param endpoint - The Okta path the response came from, with or without a
   * query. Bucketed with {@link bucketOf}; the stored {@link RateLimitInfo.endpoint}
   * is the path alone, never the query.
   * @returns The recorded observation, or `null` when the headers are missing or
   * unreadable.
   */
  parseHeaders(headers: Record<string, string>, endpoint: string): RateLimitInfo | null {
    // The query never leaves this method: a request scheduled with `logQuery:
    // false` is logged by path alone, and the observation is kept in memory and
    // relayed to the panel in scheduler state, so it must hold no more.
    const path = endpoint.split('?')[0];
    const limit = headers['x-rate-limit-limit'];
    const remaining = headers['x-rate-limit-remaining'];
    const reset = headers['x-rate-limit-reset'];

    if (!limit || !remaining || !reset) {
      log.debug('Missing rate limit headers for', path);
      return null;
    }

    const parsed = {
      limit: parseCount(limit),
      remaining: parseCount(remaining),
      reset: parseCount(reset),
    };

    if (parsed.limit === null || parsed.remaining === null || parsed.reset === null) {
      // One unreadable field invalidates the whole observation: a budget without
      // a reset can never expire, and a reset without a budget cannot be judged
      // against a threshold. Field names only — never the header values.
      log.warn('Unreadable rate limit headers; leaving the bucket unobserved:', {
        endpoint: path,
        fields: (Object.keys(parsed) as Array<keyof typeof parsed>).filter(
          (field) => parsed[field] === null,
        ),
      });
      return null;
    }

    const bucket = bucketOf(path);
    const info: RateLimitInfo = {
      limit: parsed.limit,
      remaining: parsed.remaining,
      reset: parsed.reset,
      endpoint: path,
      bucket,
      timestamp: Date.now(),
    };

    // The newest observation replaces the previous one outright: Okta's headers
    // describe that bucket's budget as of that response.
    this.limits.set(bucket, info);

    if (!this.globalLimit || info.remaining < this.globalLimit.remaining) {
      this.globalLimit = info;
    }

    log.debug('Rate limit updated:', {
      bucket,
      remaining: info.remaining,
      limit: info.limit,
      resetIn: this.getSecondsUntilReset(info),
    });

    return info;
  }

  /** The live observation with the lowest `remaining` anywhere. */
  getMostRestrictive(): RateLimitInfo | null {
    this.cleanExpiredLimits();
    return this.globalLimit;
  }

  /**
   * Get the live observation for one bucket, or `null` when there is none or
   * when the one there has expired.
   *
   * @param bucket - A key from {@link bucketOf}, not a raw endpoint.
   */
  getForBucket(bucket: string): RateLimitInfo | null {
    const info = this.limits.get(bucket);
    if (!info) return null;

    if (this.isExpired(info)) {
      this.limits.delete(bucket);
      return null;
    }

    return info;
  }

  /**
   * Get rate limit info covering a specific endpoint, that is, its bucket's.
   *
   * @param endpoint - An Okta path; bucketed with {@link bucketOf} before lookup.
   */
  getForEndpoint(endpoint: string): RateLimitInfo | null {
    return this.getForBucket(bucketOf(endpoint));
  }

  /**
   * Is the budget at or below `thresholdPercent` remaining, charging in-flight
   * requests whose headers have not come back yet?
   *
   * @param thresholdPercent - Approaching means at or below this percentage
   * remaining.
   * @param inFlightCount - Requests already dispatched whose headers have not
   * come back. Subtracted from `remaining`, because they have spent budget the
   * header has not counted yet.
   * @param bucket - Ask about one bucket's budget. Omit to ask about the
   * most-restrictive bucket seen anywhere, which is the global backstop.
   * @remarks A bucket whose quota is not a positive number has an **unknown**
   * budget, not a spare one ({@link percentRemaining}), so the question falls
   * through to the most-restrictive *usable* observation anywhere. With nothing
   * readable anywhere, this declines to judge.
   */
  isApproachingLimit(
    thresholdPercent: number = 10,
    inFlightCount: number = 0,
    bucket?: string,
  ): boolean {
    const info = bucket === undefined ? this.getMostRestrictive() : this.getForBucket(bucket);
    if (!info) return false;

    let judged = info;
    let percent = percentRemaining(info, inFlightCount);
    if (percent === null) {
      const fallback = this.mostRestrictiveUsable(info.bucket);
      if (!fallback) return false;
      judged = fallback;
      percent = percentRemaining(fallback, inFlightCount);
      if (percent === null) return false;
    }

    const approaching = percent <= thresholdPercent;

    if (approaching) {
      log.warn('Approaching rate limit:', {
        bucket: judged.bucket,
        askedAbout: info.bucket,
        remaining: judged.remaining,
        limit: judged.limit,
        percentRemaining: percent.toFixed(1) + '%',
        resetIn: this.getSecondsUntilReset(judged),
      });
    }

    return approaching;
  }

  /**
   * The live observation with the least headroom whose budget can actually be
   * judged, ignoring one bucket.
   *
   * The fallback for {@link isApproachingLimit} when the bucket asked about
   * quotes an unusable budget. Expired entries are skipped via
   * {@link getForBucket}, which also reaps them.
   *
   * @param exceptBucket - The bucket being asked about, whose own answer is the
   * unusable one.
   */
  private mostRestrictiveUsable(exceptBucket: string): RateLimitInfo | null {
    let best: RateLimitInfo | null = null;
    for (const bucket of [...this.limits.keys()]) {
      if (bucket === exceptBucket) continue;
      const info = this.getForBucket(bucket);
      if (!info || percentRemaining(info) === null) continue;
      if (!best || info.remaining < best.remaining) best = info;
    }
    return best;
  }

  /**
   * Whether a budget is fully spent (`remaining <= 0`).
   *
   * @param bucket - Ask about one bucket. Omit for the most-restrictive bucket
   * seen anywhere.
   */
  isLimitExceeded(bucket?: string): boolean {
    const info = bucket === undefined ? this.getMostRestrictive() : this.getForBucket(bucket);
    if (!info) return false;
    return info.remaining <= 0;
  }

  /** Seconds until the window resets; `0` when there is no observation. */
  getSecondsUntilReset(info?: RateLimitInfo): number {
    const limit = info || this.getMostRestrictive();
    if (!limit) return 0;

    const nowSeconds = Math.floor(Date.now() / 1000);
    const secondsUntilReset = Math.max(0, limit.reset - nowSeconds);
    return secondsUntilReset;
  }

  /** Milliseconds until the window resets; `0` when there is no observation. */
  getMillisecondsUntilReset(info?: RateLimitInfo): number {
    return this.getSecondsUntilReset(info) * 1000;
  }

  /**
   * Suggested delay before the next request: the full reset wait once the budget
   * is spent, otherwise the remaining requests spread evenly across the window
   * (floor 1s). `0` when the threshold has not been crossed.
   */
  getRecommendedWaitTime(thresholdPercent: number = 10, inFlightCount: number = 0): number {
    if (!this.isApproachingLimit(thresholdPercent, inFlightCount)) {
      return 0;
    }

    const info = this.getMostRestrictive();
    if (!info) return 0;

    if (info.remaining <= 0) {
      return this.getMillisecondsUntilReset(info);
    }

    const secondsUntilReset = this.getSecondsUntilReset(info);
    const requestsRemaining = info.remaining;

    const safeDelaySeconds = secondsUntilReset / Math.max(requestsRemaining, 1);
    const safeDelayMs = Math.ceil(safeDelaySeconds * 1000);

    return Math.max(safeDelayMs, 1000);
  }

  /** Whether an observation's reset time has passed. */
  private isExpired(info: RateLimitInfo): boolean {
    const nowSeconds = Math.floor(Date.now() / 1000);
    return nowSeconds >= info.reset;
  }

  /** Drop expired observations and recompute the global most-restrictive one. */
  private cleanExpiredLimits(): void {
    for (const [bucket, info] of this.limits.entries()) {
      if (this.isExpired(info)) {
        this.limits.delete(bucket);
      }
    }

    if (this.globalLimit && this.isExpired(this.globalLimit)) {
      this.globalLimit = null;
    }

    if (this.limits.size > 0) {
      let mostRestrictive: RateLimitInfo | null = null;
      for (const info of this.limits.values()) {
        if (!mostRestrictive || info.remaining < mostRestrictive.remaining) {
          mostRestrictive = info;
        }
      }
      this.globalLimit = mostRestrictive;
    }
  }

  /** Forget every tracked limit. */
  reset(): void {
    this.limits.clear();
    this.globalLimit = null;
    log.debug('Reset all rate limit tracking');
  }

  /** The global observation plus every live per-bucket one. */
  getState(): {
    globalLimit: RateLimitInfo | null;
    bucketLimits: Array<{ bucket: string; info: RateLimitInfo }>;
  } {
    this.cleanExpiredLimits();

    return {
      globalLimit: this.globalLimit,
      bucketLimits: Array.from(this.limits.entries()).map(([bucket, info]) => ({
        bucket,
        info,
      })),
    };
  }
}
