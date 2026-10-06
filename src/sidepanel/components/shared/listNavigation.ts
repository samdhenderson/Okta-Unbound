/**
 * @module sidepanel/components/shared/listNavigation
 * @description Pure arrow-key arithmetic for a composite list whose disabled
 * entries stay visible — `Popover`'s options and `Menu`'s items.
 *
 * A list is described by one flag per entry, `true` when that entry is disabled.
 * Sections and dividers are the caller's to flatten away first: an index here is
 * an index into the flat run of options or items. The step functions skip the
 * entries flagged `true` and return `-1` when none is enabled.
 *
 * A disabled entry stays **focusable** (`docs/ux-guidelines.md`: a control that
 * stands down with a reason is still reachable, so its reason can be read). The
 * two composites therefore navigate with {@link reachable} — a list with nothing
 * flagged — so the arrows land on every entry, and use the real flags only for
 * {@link firstEnabled}, where focus starts, and for refusing to run a disabled entry.
 */

/**
 * The flags for navigating a list whose disabled entries are still reachable:
 * every entry unflagged, so the step functions visit all of them.
 *
 * @param disabled - One flag per entry, `true` when the entry is disabled.
 * @returns A same-length list with no entry flagged.
 */
export function reachable(disabled: readonly boolean[]): boolean[] {
  return disabled.map(() => false);
}

/** A navigation key this module understands. */
export type ListNavigationKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End';

/**
 * The first enabled entry.
 *
 * @param disabled - One flag per entry, `true` when the entry is disabled.
 * @returns Its index, or `-1` when every entry is disabled (or there are none).
 */
export function firstEnabled(disabled: readonly boolean[]): number {
  return disabled.findIndex((off) => !off);
}

/**
 * The last enabled entry.
 *
 * @param disabled - One flag per entry, `true` when the entry is disabled.
 * @returns Its index, or `-1` when every entry is disabled (or there are none).
 */
export function lastEnabled(disabled: readonly boolean[]): number {
  for (let i = disabled.length - 1; i >= 0; i -= 1) {
    if (!disabled[i]) return i;
  }
  return -1;
}

/**
 * Step from `from` to the next enabled entry in `direction`, wrapping at either
 * end and skipping disabled entries.
 *
 * `from` may be `-1` (nothing active yet): a step down lands on the first
 * enabled entry and a step up on the last.
 *
 * @param disabled - One flag per entry, `true` when the entry is disabled.
 * @param from - The active index, or `-1` when none is.
 * @param direction - `1` steps down, `-1` steps up.
 * @returns The next enabled index, or `-1` when no entry is enabled.
 */
export function stepEnabled(disabled: readonly boolean[], from: number, direction: 1 | -1): number {
  const count = disabled.length;
  if (count === 0) return -1;
  if (from < 0 || from >= count) {
    return direction === 1 ? firstEnabled(disabled) : lastEnabled(disabled);
  }
  for (let step = 1; step <= count; step += 1) {
    const index = (from + direction * step + count * step) % count;
    if (!disabled[index]) return index;
  }
  return -1;
}

/**
 * Map a navigation key to the index it moves the active entry to.
 *
 * @param disabled - One flag per entry, `true` when the entry is disabled.
 * @param from - The active index, or `-1` when none is.
 * @param key - A `KeyboardEvent.key`.
 * @returns The new index, `-1` when no entry is enabled, or `null` when `key`
 * is not a navigation key (so the caller lets the event through).
 */
export function navigateList(
  disabled: readonly boolean[],
  from: number,
  key: string,
): number | null {
  switch (key as ListNavigationKey) {
    case 'ArrowDown':
      return stepEnabled(disabled, from, 1);
    case 'ArrowUp':
      return stepEnabled(disabled, from, -1);
    case 'Home':
      return firstEnabled(disabled);
    case 'End':
      return lastEnabled(disabled);
    default:
      return null;
  }
}

/**
 * Keep an active index valid after the list changed under it: an index still
 * pointing at an enabled entry survives, anything else falls back to the first
 * enabled entry.
 *
 * @param disabled - One flag per entry, `true` when the entry is disabled.
 * @param index - The index that was active before the change.
 * @returns A valid active index, or `-1` when no entry is enabled.
 */
export function settleActive(disabled: readonly boolean[], index: number): number {
  if (index >= 0 && index < disabled.length && !disabled[index]) return index;
  return firstEnabled(disabled);
}
