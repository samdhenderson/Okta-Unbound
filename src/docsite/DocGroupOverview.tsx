/**
 * @module docsite/DocGroupOverview
 * @description The body of a group's overview page: the group's pages, each beside its summary.
 * @see docs/docs-site.md
 */
import React from 'react';
import { PageList } from './DocGroups';
import type { SitePage } from './siteMap';

/** Props for {@link DocGroupOverview}. */
export interface DocGroupOverviewProps {
  pages: SitePage[];
}

/** The pages of one group, as the list Start here draws for it. */
const DocGroupOverview: React.FC<DocGroupOverviewProps> = ({ pages }) => (
  <nav aria-label="Pages in this group" className="sb-unstyled font-sans">
    <PageList pages={pages} />
  </nav>
);

export default DocGroupOverview;
