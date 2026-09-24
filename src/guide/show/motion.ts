/**
 * @module guide/show/motion
 * @description The guide's one motion gate and one clock.
 *
 * Every timed thing in the guide (a show's beats, a typed query, a held scene)
 * asks {@link motionAvailable} before it waits on anything, and reads its
 * durations with {@link readDurToken}. Neither carries a numeric mirror of a
 * token: where the stylesheet is absent (jsdom) the gate says no and the
 * caller jumps to its final pose, so no number is ever needed.
 *
 * The gate matches `useCountUp`'s: no document, Storybook's
 * `[data-motion="off"]`, or an unparsed motion scale all mean "no motion".
 * The OS preference is the caller's to add, through `useReducedMotion`.
 */

/** Whether a timed sequence should run at all in this environment. */
export function motionAvailable(): boolean {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return false;
  if (document.querySelector('[data-motion="off"]')) return false;
  return readDurToken('--dur-tell') > 0;
}

/**
 * A duration token's value in milliseconds, read from the root's computed
 * style. `0` when the token is unset or unparseable, which the gate above
 * treats as "no motion scale here".
 */
export function readDurToken(name: string): number {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return 0;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const match = /^([\d.]+)(ms|s)$/.exec(raw);
  if (!match) return 0;
  const value = Number(match[1]);
  return match[2] === 's' ? value * 1000 : value;
}
