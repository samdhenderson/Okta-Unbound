/**
 * @module sidepanel/theme/motion
 * @description Reads the motion scale back out of `tailwind.css` for the few pieces of
 * motion JavaScript has to drive itself, such as a frame clock or a Web Animations API
 * flight. They are timed by the same tokens as the CSS primitives, so no duration or curve
 * is written down twice.
 *
 * @remarks
 * - jsdom parses no stylesheet, so every token reads back as absent there. That is
 *   {@link motionAvailable}'s probe, and the reason every JS-driven motion has an instant
 *   path that lands on its final state.
 */

/**
 * Whether JS-driven motion should run in the current environment. `prefers-reduced-motion`
 * is the caller's answer, via `useReducedMotion`, which is a hook and so stays live.
 *
 * @returns `true` when the scale is loaded and nothing has switched motion off. `false`
 * when the scale is absent (jsdom, a page without the stylesheet) or an ancestor sets
 * `[data-motion='off']` (every Storybook story).
 */
export function motionAvailable(): boolean {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return false;
  if (document.querySelector('[data-motion="off"]')) return false;
  return readToken('--dur-tell') !== '';
}

/** A token's computed value on the root, trimmed; `''` when it is not declared. */
function readToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * A duration token in milliseconds.
 *
 * @param name - A duration-valued custom property: `--dur-*` or `--stagger-*`.
 * @returns Its value in milliseconds, or `null` when it is absent or not a
 * `ms`/`s` length. The caller then takes its instant path.
 */
export function readDurationMs(name: `--dur-${string}` | `--stagger-${string}`): number | null {
  const raw = readToken(name);
  const match = /^(\d*\.?\d+)(ms|s)$/.exec(raw);
  if (!match) return null;
  const value = Number(match[1]);
  return match[2] === 's' ? value * 1000 : value;
}

/**
 * An easing token, in the form the Web Animations API's `easing` option takes.
 *
 * @param name - An `--ease-*` custom property.
 * @returns Its `cubic-bezier(…)` value, or `null` when it is absent.
 */
export function readEasing(name: `--ease-${string}`): string | null {
  return readToken(name) || null;
}
