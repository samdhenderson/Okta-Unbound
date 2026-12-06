/**
 * @module docsite/siteMap
 * @description The shape of `.storybook/generated/site-map.json` and the doc-page id for a link.
 * @see docs/docs-site.md
 */

/** One page in the site map. `status` is set on a decision record only. */
export interface SitePage {
  id: string;
  title: string;
  summary: string;
  src: string;
  status?: string;
}

/** A sidebar group and its pages. */
export interface SiteGroup {
  id: string;
  title: string;
  summary: string;
  /** The sidebar folder, as a title path, and its overview page when the folder is one. */
  folder?: string;
  overview?: string;
  pages: SitePage[];
}

/** The generator's site map. */
export interface SiteMap {
  start: string;
  glossary: string;
  groups: SiteGroup[];
}

/** The in-site link to a docs page, optionally to a heading on it. */
export const siteHref = (id: string, anchor?: string): string =>
  `?path=/docs/${id}--docs${anchor ? `#${anchor}` : ''}`;
