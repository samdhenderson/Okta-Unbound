/**
 * @module sidepanel/components/palette/paletteRowStyles
 * @description The class string a suggestion row wears, kept out of the
 * component file so both consumers can import it without tripping Fast Refresh's
 * one-kind-of-export rule.
 *
 * Its consumers are the API Explorer's path field (`PathCombobox`) and the Ask slot field, whose
 * suggestions are `<li role="option">` inside a listbox. The element is the
 * caller's; the appearance is here, beside the row interior in `PaletteRowBody`.
 */

/**
 * The class string for a palette-style row.
 *
 * @param isCurrent - Whether the row is the active or current one. Tints it.
 * @param tint - The current row's fill and text. Defaults to primary; an Ask
 * slot passes its kind's colour.
 * @returns The class string, ready to spread onto the row element.
 */
export function paletteRowClassName(
  isCurrent: boolean,
  tint = 'bg-primary-light text-primary-text',
): string {
  return `press press-subtle w-full flex items-center gap-(--sp-inline) px-(--sp-row-x) py-(--sp-row-y) rounded-md text-left text-sm
      transition-colors duration-(--dur-instant)
      focus:outline-2 focus:outline-offset-2 focus:outline-primary
      ${isCurrent ? `${tint} font-semibold` : 'text-neutral-900 hover:bg-neutral-50'}`;
}
