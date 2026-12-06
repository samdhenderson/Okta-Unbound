/**
 * @module docsite/DocHeader
 * @description The top of a docs page: group breadcrumb, a one-line summary, a decision's status,
 * and the Internals pages that implement it.
 * @see docs/docs-site.md
 */
import React, { useId, useState } from 'react';
import { Badge, Button, Eyebrow } from '../sidepanel/components/shared';
import type { BadgeVariant } from '../sidepanel/components/shared';
import Icon from '../sidepanel/components/shared/Icon';
import InlineCode from './InlineCode';
import SiteLink from './SiteLink';

/** Props for {@link DocHeader}. */
export interface DocHeaderProps {
  /** The group's title, as the sidebar shows it. */
  group: string;
  /** The group's overview page, when it has one: the breadcrumb links to it. */
  groupPage?: string;
  /** The page's own heading. Pass it when the header should draw the `h1` itself. */
  title?: string;
  /** A fragment that completes "Read it when you are…" on a doc, or the decision itself on a record. */
  summary?: string;
  /** Marks a decision record: its summary is shown plain, beside this status. */
  status?: string;
  /** Show the summary as written: it is a sentence, not a "Read it when you are…" fragment. */
  plain?: boolean;
  implementedIn?: { title: string; id: string }[];
}

const COLLAPSE_AFTER = 6;

const statusVariants: Record<string, BadgeVariant> = {
  Accepted: 'success',
  Proposed: 'info',
};

/** "Touching rate limits" reads as "when you are touching rate limits". */
const asFragment = (summary: string): string =>
  /^[A-Z][a-z]+ing\b/.test(summary) ? summary.charAt(0).toLowerCase() + summary.slice(1) : summary;

/** The Internals pages a doc is implemented in, as chips that fold after six. */
const ImplementedIn: React.FC<{ pages: { title: string; id: string }[] }> = ({ pages }) => {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const folds = pages.length > COLLAPSE_AFTER;
  const shown = folds && !open ? pages.slice(0, COLLAPSE_AFTER) : pages;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Eyebrow className="mr-1">Implemented in</Eyebrow>
      <ul id={listId} className="m-0 flex max-w-none list-none flex-wrap items-center gap-2 p-0">
        {shown.map((page) => (
          <li key={page.id} className="m-0 p-0">
            <SiteLink
              id={page.id}
              variant="bare"
              className="inline-block max-w-full rounded-md border border-neutral-200 bg-neutral-50 px-2 font-mono text-xs leading-5 text-neutral-700 [overflow-wrap:anywhere] hover:border-neutral-300 hover:text-primary-text"
            >
              {page.title}
            </SiteLink>
          </li>
        ))}
      </ul>
      {folds ? (
        <Button
          variant="ghost"
          size="xs"
          expanded={open}
          controls={listId}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Show fewer' : `Show ${pages.length - COLLAPSE_AFTER} more`}
        </Button>
      ) : null}
    </div>
  );
};

/** The page header for a generated docs page. */
const DocHeader: React.FC<DocHeaderProps> = ({
  group,
  groupPage,
  title,
  summary,
  status,
  plain,
  implementedIn = [],
}) => (
  <header className="sb-unstyled mb-8 flex flex-col gap-3 border-b border-neutral-200 pb-6 font-sans">
    <nav aria-label="Breadcrumb">
      <ol className="m-0 flex max-w-none list-none flex-wrap items-center gap-1.5 p-0">
        <li className="m-0 p-0 text-sm leading-5 text-neutral-600">
          <SiteLink
            id="start-here"
            variant="bare"
            className="text-neutral-600 hover:text-neutral-900 hover:underline"
          >
            Start here
          </SiteLink>
        </li>
        <li aria-hidden="true" className="m-0 flex p-0 text-neutral-600">
          <Icon type="chevron-right" size="xs" />
        </li>
        <li className="m-0 p-0 text-sm leading-5 text-neutral-900">
          {groupPage ? (
            <SiteLink id={groupPage} variant="bare" className="text-neutral-900 hover:underline">
              {group}
            </SiteLink>
          ) : (
            group
          )}
        </li>
      </ol>
    </nav>
    {title ? (
      <h1 className="m-0 text-3xl font-semibold tracking-tight text-balance text-neutral-900">
        {title}
      </h1>
    ) : null}
    {summary ? (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {status ? <Badge variant={statusVariants[status] ?? 'neutral'}>{status}</Badge> : null}
        <p className="m-0 max-w-none min-w-0 flex-1 basis-80 text-base leading-relaxed text-neutral-600">
          {status || plain ? (
            <InlineCode text={summary} />
          ) : (
            <>
              Read it when you are <InlineCode text={asFragment(summary)} />.
            </>
          )}
        </p>
      </div>
    ) : null}
    {implementedIn.length > 0 ? <ImplementedIn pages={implementedIn} /> : null}
  </header>
);

export default DocHeader;
