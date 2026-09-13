/**
 * @module sidepanel/components/activity/hatches
 * @description The repeating-gradient patterns the activity bar's tracks are
 * filled with, in one place.
 *
 * The bar separates four or five states on a track eight pixels tall without
 * leaning on hue, so **form is the carrier**: solid, dashed and hatched, each at
 * a deliberately different angle so two are never confusable when their colours
 * are close.
 *
 * | Pattern                    | Angle  | Says                                  |
 * | -------------------------- | ------ | ------------------------------------- |
 * | {@link QUEUED_DASHES}      | 90°    | work waiting its turn                 |
 * | {@link COOLDOWN_HATCH}     | 135°   | this bucket is gated                  |
 * | {@link UNKNOWN_HATCH}      | 135°   | there is no budget reading to draw    |
 *
 * A pattern that encodes a meaning is a token, so two lanes that mean the same
 * thing cannot drift apart. All three are static — there is no motion to
 * suppress under `prefers-reduced-motion`.
 */

/**
 * Vertical dashes marking the **queued** extension of a lane — enqueued or
 * planned work that has not been dispatched. Vertical where the others are
 * diagonal, because it sits immediately beside the solid running fill in the
 * same indigo family.
 */
export const QUEUED_DASHES =
  'repeating-linear-gradient(90deg, var(--color-primary-highlight) 0 3px, var(--color-primary-light) 3px 6px)';

/**
 * Diagonal hatch laid over a **gated** lane, whole-track: a thin danger rule on
 * a wide `danger-light` ground, heavy enough to read as a stop and light enough
 * to leave the countdown beside it legible.
 */
export const COOLDOWN_HATCH =
  'repeating-linear-gradient(135deg, var(--color-danger) 0 3px, var(--color-danger-light) 3px 9px)';

/**
 * Faint hatch for a lane whose **budget is unknown** while work runs against it.
 *
 * A bucket Okta has not reported on has `limit` and `remaining` of `null`, so
 * the lane has no denominator and may not invent one. An empty track beside "4
 * running" would read as a bug, so the unknown state gets a form of its own that
 * says nothing about magnitude.
 */
export const UNKNOWN_HATCH =
  'repeating-linear-gradient(135deg, var(--color-neutral-200) 0 1px, transparent 1px 5px)';
