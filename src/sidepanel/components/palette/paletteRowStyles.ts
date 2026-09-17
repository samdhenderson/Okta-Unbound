/**
 * @module sidepanel/components/palette/paletteRowStyles
 * @description The class string a suggestion row wears, kept out of the
 * component file so both consumers can import it without tripping Fast Refresh's
 * one-kind-of-export rule.
 *
 * Two surfaces render a row of this kind and cannot share an element: the ⌘K
 * palette's rows are interactive, and the API Explorer's path suggestions are
 * `<li role="option">` inside a listbox, where an interactive child is a
 * `nested-interactive` violation. The element is each caller's; the appearance
 * is here, so editing one list's look cannot leave the other behind.
 */

/**
 * The class string for a palette-style row.
 *
 * @param isCurrent - Whether the row is the active or current one. Tints it.
 * @returns The class string, ready to spread onto the row element.
 */
export function paletteRowClassName(isCurrent: boolean): string {
  return `press press-subtle w-full flex items-center gap-(--sp-inline) px-(--sp-row-x) py-(--sp-row-y) rounded-md text-left text-sm
      transition-colors duration-(--dur-instant)
      focus:outline-2 focus:outline-offset-2 focus:outline-primary
      ${isCurrent ? 'bg-primary-light text-primary-text font-semibold' : 'text-neutral-900 hover:bg-neutral-50'}`;
}
