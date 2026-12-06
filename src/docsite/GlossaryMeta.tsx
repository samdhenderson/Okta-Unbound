/**
 * @module docsite/GlossaryMeta
 * @description One labelled line of page links under a glossary entry, folding after six.
 * @see docs/docs-site.md
 */
import React, { useId, useState } from 'react';
import { Button, Eyebrow } from '../sidepanel/components/shared';
import InlineCode from './InlineCode';
import type { GlossaryPageRef } from './glossary';
import SiteLink from './SiteLink';

/** Props for {@link GlossaryMeta}. */
export interface GlossaryMetaProps {
  /** "Explained in" or "Used on". */
  label: string;
  pages: GlossaryPageRef[];
}

const COLLAPSE_AFTER = 6;

const GlossaryMeta: React.FC<GlossaryMetaProps> = ({ label, pages }) => {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const labelId = useId();
  const folds = pages.length > COLLAPSE_AFTER;
  const shown = folds && !open ? pages.slice(0, COLLAPSE_AFTER) : pages;

  if (pages.length === 0) return null;

  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
      <Eyebrow id={labelId} className="shrink-0 sm:w-28">
        {label}
      </Eyebrow>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-xs leading-5">
        <ul
          id={listId}
          aria-labelledby={labelId}
          className="m-0 flex min-w-0 list-none flex-wrap gap-x-3 gap-y-1 p-0"
        >
          {shown.map((page) => (
            <li key={page.id} className="m-0 min-w-0 p-0 [overflow-wrap:anywhere]">
              <SiteLink id={page.id}>
                <InlineCode text={page.title} />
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
    </div>
  );
};

export default GlossaryMeta;
