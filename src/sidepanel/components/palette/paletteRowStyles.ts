/**
 * @module sidepanel/components/palette/paletteRowStyles
 * @description The class string a palette-style suggestion row wears.
 *
 * @remarks
 * - Kept out of the component file, so it can be imported without tripping Fast Refresh's
 *   one-kind-of-export rule.
 * - Its consumer is the API Explorer's path field (`PathCombobox`), whose suggestions are
 *   `<li role="option">` inside a listbox. The element is the caller's. The appearance is here,
 *   beside the row interior in `PaletteRowBody`.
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
