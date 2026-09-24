/**
 * @module guide/links
 * @description The guide's outbound links. There is exactly one destination,
 * GitHub, and every address comes from `package.json` through
 * `shared/githubLinks` so the guide has no address of its own to go stale.
 */
import { newIssueUrl } from '../shared/githubLinks';
import type { ChapterDef } from './chapters';

export { GITHUB_HOME_URL, GITHUB_ISSUES_URL, newIssueUrl } from '../shared/githubLinks';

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
