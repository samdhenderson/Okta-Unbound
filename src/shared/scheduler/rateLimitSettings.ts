/**
 * @module shared/scheduler/rateLimitSettings
 * @description The org's own rate-limit warning threshold, and the arithmetic
 * that turns it into the scheduler's cooldown trigger.
 *
 * Okta orgs publish the percentage of a rate limit at which they have asked to
 * be warned — 90 by default for Workforce, 60 for CIAM. The endpoint is `GET
 * /api/v1/rate-limit-settings/warning-threshold`, whose body is
 * `{"warningThreshold": <int>}`.
 *
 * **Reading it is best-effort.** Rate Limit Settings is a Super Admin surface,
 * so a narrower role gets a 403 — a normal outcome, not an error to surface.
 * Every unusable answer (403, 404, 401, a body that does not validate, a
 * percentage outside the plausible band) leaves
 * `DEFAULT_CONFIG.minRemainingThreshold` where it was.
 *
 * @see `ApiScheduler.setMinRemainingThreshold`
 * @see {@link https://developer.okta.com/docs/api/openapi/okta-management/management/tag/RateLimitSettings/ | Okta Rate Limit Settings API}
 */

import { z } from 'zod';

/** The org setting this module reads. Same-origin path, GET only. */
export const WARNING_THRESHOLD_ENDPOINT = '/api/v1/rate-limit-settings/warning-threshold';

/**
 * Percentage points subtracted from the org's threshold to get ours. The org's
 * number is where it wants to be *told*; ours is where we *stop*, so the
 * extension is never the traffic that trips the org's own alarm.
 */
export const WARNING_THRESHOLD_MARGIN = 5;

/**
 * The band of `warningThreshold` values this module will act on. Below the
 * floor the cooldown trigger would exceed 95% remaining and the scheduler would
 * refuse to run; above 100 is not a percentage. An out-of-band value is treated
 * as unusable rather than clamped, so we never act on a number the org never set.
 */
const MIN_PLAUSIBLE_THRESHOLD = 10;
const MAX_PLAUSIBLE_THRESHOLD = 100;

/**
 * Boundary schema for the endpoint's body. `passthrough`, because Okta may add
 * keys; the field is a plain number here, with the plausibility judgement left
 * to {@link parseWarningThreshold} so a malformed body stays distinguishable
 * from an out-of-band value.
 */
export const warningThresholdSchema = z.object({ warningThreshold: z.number() }).passthrough();

/**
 * The cooldown trigger implied by an org's warning threshold.
 *
 * The org's number counts **consumed** budget; the scheduler's counts what is
 * **left**. A Workforce default of 90 becomes 15% remaining; a CIAM org's 60
 * becomes 45% remaining.
 *
 * @param warningThreshold - The org's threshold, as a consumed percentage.
 * @returns The percentage remaining at or below which the scheduler cools down.
 */
export function minRemainingFromWarningThreshold(warningThreshold: number): number {
  return 100 - (warningThreshold - WARNING_THRESHOLD_MARGIN);
}

/**
 * Read a usable `warningThreshold` out of an untrusted response body.
 *
 * @param data - Whatever the endpoint returned.
 * @returns The threshold, or `null` when the body did not validate or the value
 * is outside the band this module will act on. `null` is always "keep the
 * configured default", never "assume something".
 */
export function parseWarningThreshold(data: unknown): number | null {
  const parsed = warningThresholdSchema.safeParse(data);
  if (!parsed.success) return null;

  const { warningThreshold } = parsed.data;
  if (!Number.isFinite(warningThreshold)) return null;
  if (warningThreshold < MIN_PLAUSIBLE_THRESHOLD) return null;
  if (warningThreshold > MAX_PLAUSIBLE_THRESHOLD) return null;
  return warningThreshold;
}
