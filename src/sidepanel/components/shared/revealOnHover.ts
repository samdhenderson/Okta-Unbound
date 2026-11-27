/**
 * @module sidepanel/components/shared/revealOnHover
 * @description The class string for row furniture that appears on hover or
 * keyboard focus.
 *
 * A dense list cannot afford to draw every row's secondary controls at rest — an
 * overflow button and a deep link on two hundred rows is visual noise that
 * competes with the thing the reader came to read. So the furniture fades in for
 * the row under the pointer, or the row holding focus.
 *
 * **Not for ticking a row.** A row's selection mark is `ListRow`'s `selection`,
 * shown in the list's Select mode and while ticked — one mechanism for every
 * list, which is why the selection checkbox no longer uses this string. What is
 * left here is read-only or navigational furniture (`GroupListItem`'s *Analyze*
 * and *Open in Okta*). A row using it must carry the `group/row` marker its
 * variants are scoped to.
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
 * <span className={REVEAL_ON_HOVER}>
 *   <IconButton label="Open in Okta" … />
 * </span>
 * ```
 */
export const REVEAL_ON_HOVER =
  'opacity-0 transition-opacity duration-(--dur-instant) ' +
  'group-hover/row:opacity-100 group-focus-within/row:opacity-100 ' +
  'focus-within:opacity-100 [@media(hover:none)]:opacity-100';
