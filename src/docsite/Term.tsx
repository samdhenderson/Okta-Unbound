/**
 * @module docsite/Term
 * @description A glossary term marked in docs prose, with its definition card on hover and focus.
 * @see docs/docs-site.md
 */
import React from 'react';
import { Eyebrow } from '../sidepanel/components/shared';
import { useReducedMotion } from '../sidepanel/hooks/useReducedMotion';
import type { GlossaryEntry, GlossaryPageRef } from './glossary';
import InlineCode from './InlineCode';
import SiteLink from './SiteLink';
import { useTermCard } from './useTermCard';

/** Props for {@link Term}. */
export interface TermProps {
  entry: GlossaryEntry;
  /** The words as the prose wrote them, which may be a plural or another case. */
  children: React.ReactNode;
}

/** "A", "A and B", "A, B and C". */
const separator = (index: number, count: number): string => {
  if (index === 0) return '';
  return index === count - 1 ? ' and ' : ', ';
};

const OwnerLinks: React.FC<{ owners: GlossaryPageRef[] }> = ({ owners }) => (
  <span className="mt-2 block border-t border-neutral-100 pt-2 text-xs text-neutral-600">
    Read more in{' '}
    {owners.map((owner, index) => (
      <React.Fragment key={owner.id}>
        {separator(index, owners.length)}
        <SiteLink id={owner.id} className="font-medium">
          <InlineCode text={owner.title} />
        </SiteLink>
      </React.Fragment>
    ))}
  </span>
);

/** The definition without its markdown marks, for the hidden description. */
const plain = (text: string): string => text.replace(/\*\*|`/g, '');

const triggerClasses =
  'sb-unstyled cursor-help rounded-xs underline decoration-neutral-500 decoration-dotted decoration-[1.5px] underline-offset-[3px] transition-colors duration-(--dur-instant) hover:bg-neutral-50 hover:decoration-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary';

const openTriggerClasses = 'bg-neutral-50 decoration-neutral-700';

// `sb-unstyled` keeps Storybook's docs styles off; the rest resets what a bold or table cell passes down.
const cardClasses =
  'sb-unstyled fixed z-50 block w-[min(320px,calc(100vw-16px))] cursor-default rounded-md border border-neutral-200 max-h-[calc(100vh-16px)] overflow-y-auto bg-white px-3.5 py-3 text-left text-sm font-normal normal-case not-italic tracking-normal text-neutral-700 shadow-(--shadow-overlay) outline-none';

/**
 * Mark a glossary term. Only phrasing elements are rendered, so it sits inside a paragraph, list
 * item, table cell or `strong`.
 */
const Term: React.FC<TermProps> = ({ entry, children }) => {
  const reducedMotion = useReducedMotion();
  const { open, definitionId, trigger, card } = useTermCard();

  return (
    <>
      <span
        {...trigger}
        tabIndex={0}
        data-term={entry.id}
        className={`${triggerClasses} ${open ? openTriggerClasses : ''}`}
      >
        {children}
      </span>
      {/* The description a screen reader gives the term, whether or not the card is open. */}
      <span id={definitionId} hidden>
        {`${entry.category}. ${plain(entry.definition)}`}
      </span>
      {open ? (
        <span
          {...card}
          role="group"
          aria-label={entry.label}
          tabIndex={-1}
          className={`${cardClasses} ${reducedMotion ? '' : 'animate-rise-in'}`}
        >
          <Eyebrow className="mb-0.5 block">{entry.category}</Eyebrow>
          <span className="mb-1 block font-semibold text-neutral-900">{entry.label}</span>
          <span className="block">
            <InlineCode text={entry.definition} />
          </span>
          {entry.owners.length > 0 ? <OwnerLinks owners={entry.owners} /> : null}
        </span>
      ) : null}
    </>
  );
};

export default Term;
