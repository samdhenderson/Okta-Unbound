/**
 * @module sidepanel/components/shared/tabIds
 * @description The id a {@link module:sidepanel/components/shared/Tabs} tab carries
 * when the strip names its panel — kept beside the component so the caller's
 * `role="tabpanel"` and the strip derive it from one place.
 */

/**
 * The id a tab carries when the strip is given a `panelId` — what the caller's
 * `role="tabpanel"` names in `aria-labelledby`.
 *
 * @param panelId - The panel id passed to `Tabs`.
 * @param key - The tab's key.
 */
export function tabIdFor(panelId: string, key: string): string {
  return `${panelId}-tab-${key}`;
}
