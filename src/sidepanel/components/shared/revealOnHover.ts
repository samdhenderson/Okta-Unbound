/**
 * @module sidepanel/components/shared/revealOnHover
 * @description The class string for row furniture that appears on hover or
 * keyboard focus.
 *
 * A dense list cannot afford to draw every row's controls at rest — a selection
 * checkbox, an overflow button and a deep link on two hundred rows is visual
 * noise that competes with the thing the reader came to read. So the furniture
 * fades in for the row under the pointer, or the row holding focus.
 *
 * Extracted from `GroupListItem`, which proved the pattern, because every list
 * that grows a checkbox needs exactly this and a second hand-written copy would
 * drift from the first. A row using it must carry the `group/row` marker its
 * variants are scoped to, and a control that is **currently active** — a ticked
 * checkbox — must be exempted, or selection would vanish while scrolling.
 */

/**
 * Fade row furniture in on hover or keyboard focus, keeping it visible on touch.
 *
 * Tailwind wraps `hover:` variants in `@media (hover: hover)`, so a touch device
 * would otherwise never reveal them at all — hence the explicit `hover: none`
 * branch, which is not a nicety but the difference between a reachable control
 * and an invisible one.
 *
 * @example
 * ```tsx
 * // Selected rows keep the checkbox regardless, or a pick disappears on scroll.
 * <span className={selected ? '' : REVEAL_ON_HOVER}>
 *   <Checkbox checked={selected} … />
 * </span>
 * ```
 */
export const REVEAL_ON_HOVER =
  'opacity-0 transition-opacity duration-(--dur-instant) ' +
  'group-hover/row:opacity-100 group-focus-within/row:opacity-100 ' +
  'focus-within:opacity-100 [@media(hover:none)]:opacity-100';
