/**
 * @module sidepanel/components/shared/tabIds
 * @description The id a `Tabs` tab carries when the strip names its panel. It sits beside the
 * component, so the caller's `role="tabpanel"` and the strip derive the id from one place.
 */

/**
 * The id a tab carries when the strip is given a `panelId`. The caller's `role="tabpanel"`
 * names it in `aria-labelledby`.
 *
 * @param panelId - The panel id passed to `Tabs`.
 */
export function tabIdFor(panelId: string, key: string): string {
  return `${panelId}-tab-${key}`;
}
