/**
 * @module sidepanel/components/shared/actionBarFit
 * @description The `ActionBar` fit ladder, as a pure function: given the measured
 * widths of a strip's actions and the room it has, it decides how many stay in the
 * bar and whether every bar action drops its icon to buy that. DOM-free — the
 * measuring half lives in `useActionOverflow`.
 *
 * The ladder spends icons before seats: a label still names a verb without its
 * glyph, while an overflowed action moves behind a disclosure. {@link FitResult.compact}
 * is global, never per-action, so the ladder has four rungs rather than `2^n`.
 *
 * Compact is a one-way door. The rule is monotonicity, not thrift: as the panel
 * narrows the row may only get plainer, so the moment the bar is cramped enough to
 * lose an action it goes compact and stays compact. A thriftier rule ("go compact
 * only when it buys a seat") is non-monotonic in width and hands the glyphs back at
 * widths where the two ladders tie, which reads as a flicker on a drag. It costs no
 * seats: compact widths are never wider, so the compact ladder always seats at
 * least as many actions.
 *
 * The deadband is one-sided. Demotion is immediate — an action that does not fit
 * would clip or wrap the row. Promotion demands {@link FitInput.hysteresis} px of
 * slack beyond what the action needs, so a drag has to cross the boundary twice to
 * oscillate.
 *
 * This places one constraint on the caller: {@link FitInput.overflowWidth} must not
 * vary with how many actions overflowed. No "More (3)" count, no badge. The
 * requirement for keeping `k` actions includes the cluster's width, so a width that
 * is itself a function of `n - k` makes the split self-referential.
 */
/** Input to {@link fitActions}. All measurements are CSS pixels. */
export interface FitInput {
  /**
   * Natural widths of the bar-eligible actions, in bar order (pinned first),
   * measured with their icons shown.
   */
  widths: readonly number[];
  /**
   * The same actions measured with their icons dropped — same length, same
   * order as {@link FitInput.widths}. A short or missing entry falls back to
   * the natural width, which simply means compact can never win there.
   */
  compactWidths: readonly number[];
  /** Content-box width available to the row. */
  available: number;
  /** Flex gap between row items. */
  gap: number;
  /**
   * Width of the entire trailing cluster — hairline separator, its inner spacing,
   * and the **More** control. Must be independent of how many actions overflow, or
   * the split thrashes.
   */
  overflowWidth: number;
  /**
   * How many actions at the head of {@link FitInput.widths} may never
   * overflow. When even those do not fit, the row wraps rather than emptying —
   * so this is a floor on the result, not a hint.
   */
  pinned: number;
  /**
   * `true` when the tier holds caller content, so the **More** control is
   * rendered whether or not anything overflowed. Its width is then charged to
   * every candidate split, including the one where everything stays in the bar.
   */
  tierAlwaysPresent: boolean;
  /** The previous {@link FitResult.inBar}, which the deadband is measured from. */
  previous: number;
  /**
   * Slack demanded before an action may be re-promoted into the bar. Defaults to
   * {@link FitInput.gap}, and applies only on the way up.
   */
  hysteresis?: number;
}

/** The split {@link fitActions} chose. */
export interface FitResult {
  /**
   * How many actions stay in the bar, counted from the head. The remainder
   * overflow into the tier. Never below {@link FitInput.pinned}.
   */
  inBar: number;
  /**
   * `true` when every bar action must drop its icon. Global, never per-action, and
   * monotonic in the panel width: it flips once, when the bar first loses an action,
   * and stays `true` however much narrower the panel gets.
   */
  compact: boolean;
}

/** Coerce a measurement to a usable, non-negative, finite pixel value. */
function px(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Running totals of `widths`, so the requirement for any `k` is O(1).
 *
 * `prefix[k]` is the summed width of the first `k` actions; `prefix[0]` is 0.
 */
function prefixSums(widths: readonly number[], length: number): number[] {
  const prefix: number[] = [0];
  for (let i = 0; i < length; i += 1) prefix.push(prefix[i] + px(widths[i]));
  return prefix;
}

/**
 * Choose how many actions fit in the bar and whether the row must go compact: try
 * the full-width row and, if it cannot seat every action, drop the icons and run the
 * ladder again, keeping that result unconditionally.
 *
 * Total by construction — never throws, and returns a sane split for a
 * zero-or-negative budget, an empty list, an oversized `pinned`, a short
 * `compactWidths`, and non-finite measurements, all of which a hidden rung produces.
 *
 * @param input - Measured geometry plus the previous split; see {@link FitInput}.
 * @returns The chosen split; see {@link FitResult}.
 *
 * @example
 * ```ts
 * // Three 100px actions, an 8px gap and a 50px More cluster, in 250px:
 * // the full row seats one, but dropping icons seats two — so icons go.
 * fitActions({
 *   widths: [100, 100, 100],
 *   compactWidths: [80, 80, 80],
 *   available: 250,
 *   gap: 8,
 *   overflowWidth: 50,
 *   pinned: 0,
 *   tierAlwaysPresent: false,
 *   previous: 3,
 * }); // → { inBar: 2, compact: true }
 * ```
 */
export function fitActions(input: FitInput): FitResult {
  const n = Array.isArray(input.widths) ? input.widths.length : 0;
  const gap = px(input.gap);
  const available = px(input.available);
  const overflowWidth = px(input.overflowWidth);
  const hysteresis = px(input.hysteresis ?? gap);

  // A `pinned` count past the end of the list means every action is pinned.
  const pinned = Math.min(n, Math.max(0, Math.trunc(px(input.pinned))));
  const previous = Math.min(n, Math.max(0, Math.trunc(px(input.previous))));

  const naturalPrefix = prefixSums(input.widths, n);

  /**
   * Room needed to seat `k` actions: their widths, plus the trailing cluster when
   * anything is left to disclose, plus one gap between every adjacent pair of boxes.
   *
   * Gaps are counted per box, not per action: `k` actions beside a cluster pay `k`
   * gaps, `k` actions alone pay `k - 1`. So at `k === n` with no caller content the
   * cluster and the gap before it both leave the budget, and seating every action
   * can need less room than seating all but one.
   */
  const required = (k: number, prefix: readonly number[]): number => {
    const needsControl = input.tierAlwaysPresent || k < n;
    const boxes = needsControl ? k + 1 : k;
    return prefix[k] + (needsControl ? overflowWidth : 0) + gap * Math.max(boxes - 1, 0);
  };

  /**
   * The largest seatable `k`, floored at `pinned`. Growing past `previous` must clear
   * the extra slack; holding or shrinking need not.
   *
   * `pinned` is returned untested because it is the floor, not a candidate: a pinned
   * action that stops fitting stays, and the row wraps under it.
   */
  const best = (prefix: readonly number[]): number => {
    for (let k = n; k > pinned; k -= 1) {
      const budget = available - (k > previous ? hysteresis : 0);
      if (required(k, prefix) <= budget) return k;
    }
    return pinned;
  };

  // The only exit that keeps the icons: every action fits with its glyph on, so the
  // one-way door has not opened.
  if (best(naturalPrefix) === n) return { inBar: n, compact: false };

  // A missing compact measurement falls back to the natural width: an unmeasured
  // action is not evidence that dropping its icon would help.
  const measured = Array.isArray(input.compactWidths) ? input.compactWidths : [];
  const compactPrefix = prefixSums(
    Array.from({ length: n }, (_, i) => measured[i] ?? input.widths[i]),
    n,
  );

  // Unconditional, not `compact > full`: the compact ladder never seats fewer, and
  // taking it only when it strictly wins hands the icons back at tie widths.
  return { inBar: best(compactPrefix), compact: true };
}
