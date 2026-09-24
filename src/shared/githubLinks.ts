/**
 * @module shared/githubLinks
 * @description The project's GitHub addresses, read from `package.json` the way
 * the version is, so a repository move is one edit.
 *
 * Shared by the side panel (Home's feedback link) and the user guide, which is
 * why it lives here rather than under either.
 */
import pkg from '../../package.json' with { type: 'json' };

/** The repository's issue tracker, e.g. `https://github.com/org/repo/issues`. */
export const GITHUB_ISSUES_URL: string = pkg.bugs.url;

/** The repository's front page. */
export const GITHUB_HOME_URL: string = pkg.homepage;

/**
 * A "new issue" link with the title filled in, so a reader who followed a
 * chapter's feedback link lands on a form that already says which chapter.
 */
export function newIssueUrl(title: string): string {
  const url = new URL(`${GITHUB_ISSUES_URL}/new`);
  url.searchParams.set('title', title);
  return url.toString();
}
