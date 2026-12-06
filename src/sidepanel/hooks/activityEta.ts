/**
 * @module sidepanel/hooks/activityEta
 * @description The activity bar's time-remaining estimate, as a range rather than a point.
 *
 * @remarks
 * - Observed throughput over the items left sets the floor. The longest armed scheduler gate
 *   widens the ceiling.
 * - Gates are combined with `max`, never `sum`, because gates elapse concurrently.
 * - Below {@link MIN_SAMPLES} settled items there is no throughput to extrapolate, and the
 *   result is {@link EtaUnknown}, which carries words rather than an optimistic number.
 *
 * @see docs/scheduler.md
 */

/**
 * Settled items required before throughput is extrapolated at all. Below this the
 * sample is one or two round-trips, whose variance swamps the signal.
 */
export const MIN_SAMPLES = 3;

/** The estimate has no throughput sample yet and declines to guess. */
export interface EtaUnknown {
  kind: 'unknown';
  /** Words, never a number, so it cannot read as a fast finish. */
  label: string;
}

/** Throughput is known and no gate is armed, so the bounds coincide. */
export interface EtaPoint {
  kind: 'point';
  /** Best-case milliseconds remaining. */
  lowerMs: number;
  /** Display label, e.g. `~1:20 left`. */
  label: string;
}

/** Throughput is known and an armed gate widens the upper bound. */
export interface EtaRange {
  kind: 'range';
  /** Best case: the remaining work meets no gate. */
  lowerMs: number;
  /** Worst case the scheduler can already see: best case plus the longest armed gate. */
  upperMs: number;
  /** Display label, e.g. `1:20–2:50 left`. */
  label: string;
}

/**
 * What the bar knows about the time left, in a form that can never render an
 * unknown as an optimistic number.
 */
export type EtaEstimate = EtaUnknown | EtaPoint | EtaRange;

/** Format seconds as `m:ss`. */
export function clock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/** Format milliseconds as a coarse `Xm Ys` / `Xs` cooldown label. */
export function cooldownClock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds >= 60) {
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  }
  return `${seconds}s`;
}

/**
 * The widest gate the scheduler currently has armed, as a duration from `now`.
 *
 * `max`, never `sum`: gates elapse concurrently, so work resumes when the last
 * one lifts.
 *
 * @param gatedUntil - Each bucket's gate deadline in epoch milliseconds, `null`
 * when that bucket is not gated.
 * @param globalCooldownMs - Milliseconds left on the scheduler-wide cooldown.
 * @param now - Current time in epoch milliseconds.
 * @returns A non-negative duration in milliseconds; `0` when nothing is gated.
 */
export function longestArmedGateMs(
  gatedUntil: readonly (number | null)[],
  globalCooldownMs: number,
  now: number,
): number {
  return gatedUntil.reduce<number>(
    (widest, deadline) => Math.max(widest, deadline === null ? 0 : deadline - now),
    Math.max(0, globalCooldownMs),
  );
}

/** Inputs to {@link estimateEta}. All times in milliseconds. */
export interface EtaInput {
  /** Items settled so far in the running operation. */
  done: number;
  /** Items the operation declared in total. */
  total: number;
  /** Wall-clock elapsed since the operation started. */
  elapsedMs: number;
  /**
   * The longest gate the scheduler currently has armed, as a duration from now;
   * zero when nothing is gated. A duration rather than a deadline keeps
   * {@link estimateEta} pure.
   */
  longestGateMs: number;
}

/**
 * Estimate the time remaining in an operation as a range.
 *
 * @returns An {@link EtaEstimate}; the `unknown` form whenever throughput cannot
 * be measured.
 *
 * @example
 * estimateEta({ done: 10, total: 20, elapsedMs: 20_000, longestGateMs: 0 });
 * // => { kind: 'point', lowerMs: 20_000, label: '~0:20 left' }
 */
export function estimateEta(input: EtaInput): EtaEstimate {
  const { done, total, elapsedMs, longestGateMs } = input;
  const left = Math.max(0, total - done);

  if (done < MIN_SAMPLES || elapsedMs <= 0 || left === 0) {
    return { kind: 'unknown', label: 'estimating…' };
  }

  const lowerMs = Math.round((elapsedMs / done) * left);
  if (lowerMs <= 0) return { kind: 'unknown', label: 'estimating…' };

  const gate = Math.max(0, Math.round(longestGateMs));
  if (gate === 0) {
    return { kind: 'point', lowerMs, label: `~${clock(Math.round(lowerMs / 1000))} left` };
  }

  const upperMs = lowerMs + gate;
  return {
    kind: 'range',
    lowerMs,
    upperMs,
    label: `${clock(Math.round(lowerMs / 1000))}–${clock(Math.round(upperMs / 1000))} left`,
  };
}
