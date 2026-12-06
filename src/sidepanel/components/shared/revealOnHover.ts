/**
 * @module sidepanel/components/shared/revealOnHover
 * @description The class string for row furniture that appears on hover or keyboard focus.
 *
 * @remarks
 * - It is for read-only or navigational furniture (`GroupListItem`'s *Analyze* and *Open in
 *   Okta*), not for ticking a row. A row's selection mark is `ListRow`'s `selection`.
 * - A row using it must carry the `group/row` marker its variants are scoped to.
 */

/**
 * Fade row furniture in on hover or keyboard focus, keeping it visible on touch.
 *
 * Tailwind wraps `hover:` variants in `@media (hover: hover)`, so a touch device
 * would otherwise never reveal them at all. The explicit `hover: none` branch is the
 * difference between a reachable control and an invisible one.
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
