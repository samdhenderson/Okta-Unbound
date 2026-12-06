/**
 * @module docsite/DocGroups
 * @description Every group of the site map with its pages and their summaries. A group of
 * decision records starts folded and shows each record's status.
 * @see docs/docs-site.md
 */
import React, { useId, useState } from 'react';
import { Badge, DisclosureRow, ListRow } from '../sidepanel/components/shared';
import type { BadgeVariant } from '../sidepanel/components/shared';
import InlineCode from './InlineCode';
import SiteLink from './SiteLink';
import type { SiteGroup, SiteMap, SitePage } from './siteMap';

/** Props for {@link DocGroups}. */
export interface DocGroupsProps {
  map: SiteMap;
}

const statusVariants: Record<string, BadgeVariant> = {
  Accepted: 'success',
  Proposed: 'info',
};

const PageRow: React.FC<{ page: SitePage }> = ({ page }) => (
  <ListRow
    as="li"
    frame="flush"
    density="row"
    className="m-0 pl-(--sp-row-x) hover:bg-neutral-50 focus-within:bg-neutral-50"
  >
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <SiteLink
          id={page.id}
          variant="bare"
          className="block text-sm leading-5 font-medium text-neutral-900 after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary hover:text-primary-text"
        >
          <InlineCode text={page.title} />
        </SiteLink>
        <p className="mt-0.5 mb-0 max-w-none text-sm leading-snug text-neutral-600">
          <InlineCode text={page.summary} />
        </p>
      </div>
      {page.status ? (
        <Badge variant={statusVariants[page.status] ?? 'neutral'}>{page.status}</Badge>
      ) : null}
    </div>
  </ListRow>
);

/** A group's pages as linked rows, each beside its summary. */
export const PageList: React.FC<{ pages: SitePage[]; id?: string; hidden?: boolean }> = ({
  pages,
  id,
  hidden,
}) => (
  <ul
    id={id}
    hidden={hidden}
    className="m-0 max-w-none list-none overflow-hidden rounded-md border border-neutral-200 bg-white p-0"
  >
    {pages.map((page) => (
      <PageRow key={page.id} page={page} />
    ))}
  </ul>
);

const GroupSection: React.FC<{ group: SiteGroup }> = ({ group }) => {
  const foldable = group.pages.some((page) => page.status);
  const [open, setOpen] = useState(!foldable);
  const listId = useId();
  const headingId = `${group.id}-heading`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3
          id={headingId}
          className="m-0 text-lg leading-7 font-semibold tracking-tight text-neutral-900"
        >
          {group.title}
        </h3>
        <p className="m-0 max-w-none text-sm leading-relaxed text-neutral-600">{group.summary}</p>
      </div>
      {foldable ? (
        <DisclosureRow open={open} onToggle={() => setOpen((value) => !value)} controls={listId}>
          <span className="font-medium text-neutral-900">
            {open ? 'Hide' : 'Show'} the {group.pages.length} pages
          </span>
        </DisclosureRow>
      ) : null}
      <PageList pages={group.pages} id={listId} hidden={!open} />
    </section>
  );
};

/** The site map as groups of linked pages. */
const DocGroups: React.FC<DocGroupsProps> = ({ map }) => (
  <div className="sb-unstyled flex flex-col gap-10 font-sans">
    {map.groups.map((group) => (
      <GroupSection key={group.id} group={group} />
    ))}
  </div>
);

export default DocGroups;
