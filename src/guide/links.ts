/**
 * @module guide/links
 * @description The guide's outbound links. There are two destinations, GitHub
 * and the Chrome Web Store listing, and every address comes from `package.json`
 * through `shared/githubLinks` and `shared/storeLinks`, so the guide has no
 * address of its own to go stale.
 *
 * The store link is shown only by the hosted build (`guide/host.ts`).
 */
import { newIssueUrl } from '../shared/githubLinks';
import type { ChapterDef } from './chapters';

export { GITHUB_HOME_URL, GITHUB_ISSUES_URL, newIssueUrl } from '../shared/githubLinks';
export { CHROME_WEB_STORE_URL } from '../shared/storeLinks';

/** A new-issue link whose title already names the chapter it came from. */
export function chapterIssueUrl(chapter: ChapterDef): string {
  return newIssueUrl(`${chapter.title}: `);
}

/** The one link Home's chapter shows: suggest what the Home tab should report. */
export function homeReportIssueUrl(): string {
  return newIssueUrl('Home report idea: ');
}

/** Attributes every outbound anchor carries. Spread onto the `<a>`. */
export const EXTERNAL_LINK_PROPS = { target: '_blank', rel: 'noopener noreferrer' } as const;
