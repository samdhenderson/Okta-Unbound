/**
 * @module shared/guide
 * @description Where the user guide lives and how the extension opens it.
 *
 * @remarks
 * - The guide page does not use `chrome`. Its one chrome-bound fact, its URL inside the
 *   installed extension, lives here so the background service worker and the side panel
 *   share it.
 * - The guide never imports this module.
 *
 * @see docs/guide.md
 */

/** The guide page's path inside the extension package (a Vite input, not a manifest entry). */
export const GUIDE_PAGE_PATH = 'src/guide/index.html';

/**
 * The chapters a caller outside the guide may land on. The guide has more
 * chapters than this; these are the two the extension itself has a reason to
 * open: a fresh install reads the welcome, an update reads what is still moving.
 */
export type GuideEntryChapter = 'welcome' | 'roadmap';

/** The full URL of one guide chapter inside the installed extension. */
export function guideUrl(chapter: GuideEntryChapter): string {
  return `${chrome.runtime.getURL(GUIDE_PAGE_PATH)}#/${chapter}`;
}

/** Open the guide in a new tab. Creating a tab needs no permission. */
export async function openGuide(chapter: GuideEntryChapter): Promise<void> {
  await chrome.tabs.create({ url: guideUrl(chapter) });
}
