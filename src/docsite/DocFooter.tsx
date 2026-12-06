/**
 * @module docsite/DocFooter
 * @description The end of a docs page: the next page as a card, the previous as a small link.
 * @see docs/docs-site.md
 */
import React from 'react';
import Icon from '../sidepanel/components/shared/Icon';
import SiteLink from './SiteLink';

interface FooterPage {
  id: string;
  title: string;
}

/** Props for {@link DocFooter}. */
export interface DocFooterProps {
  prev?: FooterPage;
  next?: FooterPage;
}

const NEXT_CLASSES =
  'press-subtle flex flex-col gap-2 rounded-lg border border-neutral-200 bg-white px-6 py-6 hover:border-neutral-300 hover:bg-neutral-50 active:bg-neutral-100';

const PREV_CLASSES =
  'press-subtle inline-flex w-fit items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-100 active:bg-neutral-200';

/** Previous and next page links. Renders nothing when neither exists. */
const DocFooter: React.FC<DocFooterProps> = ({ prev, next }) => {
  if (!prev && !next) return null;
  return (
    <footer className="sb-unstyled mt-12 border-t border-neutral-200 pt-8 font-sans">
      <nav aria-label="Previous and next page" className="flex flex-col gap-4">
        {next ? (
          <SiteLink id={next.id} variant="bare" className={NEXT_CLASSES}>
            <span className="text-sm text-neutral-600">Next</span>
            <span className="text-2xl font-semibold leading-tight tracking-tight text-balance text-neutral-900">
              {next.title}
            </span>
            <span className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary-text">
              Continue
              <Icon type="chevron-right" size="sm" className="shrink-0" />
            </span>
          </SiteLink>
        ) : null}
        {prev ? (
          <SiteLink id={prev.id} variant="bare" className={PREV_CLASSES}>
            <Icon type="chevron-left" size="sm" className="shrink-0 text-neutral-500" />
            <span>
              <span className="block text-xs text-neutral-600">Previous</span>
              {prev.title}
            </span>
          </SiteLink>
        ) : null}
      </nav>
    </footer>
  );
};

export default DocFooter;
