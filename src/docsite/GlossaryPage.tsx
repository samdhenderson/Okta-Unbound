/**
 * @module docsite/GlossaryPage
 * @description The Glossary docs page: a filter over the generated glossary, one section per
 * category, each entry with the pages that explain and use it.
 * @see docs/docs-site.md
 */
import React, { useMemo, useRef, useState } from 'react';
import { EmptyState, IconButton, Input, ListCountLine } from '../sidepanel/components/shared';
import Icon from '../sidepanel/components/shared/Icon';
import DocHeader from './DocHeader';
import GlossaryEntryRow from './GlossaryEntryRow';
import type { Glossary } from './glossary';
import { filterGlossary } from './glossaryFilter';

/** Props for {@link GlossaryPage}. */
export interface GlossaryPageProps {
  glossary: Glossary;
}

const GlossaryPage: React.FC<GlossaryPageProps> = ({ glossary }) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const view = useMemo(() => filterGlossary(glossary, query), [glossary, query]);

  const clear = () => {
    setQuery('');
    inputRef.current?.focus();
  };

  return (
    <div className="sb-unstyled font-sans">
      <DocHeader group={glossary.title} title={glossary.title} />
      <p className="m-0 mb-6 max-w-none text-base leading-relaxed text-neutral-700">
        {glossary.intro}
      </p>

      <div className="mb-8 flex flex-col gap-2">
        <Input
          value={query}
          onChange={setQuery}
          type="search"
          ariaLabel="Filter the glossary"
          placeholder="Filter by word or definition"
          icon={<Icon type="search" size="sm" />}
          inputRef={inputRef}
          trailingInteractive={query !== ''}
          trailing={
            query !== '' ? (
              <IconButton label="Clear the filter" onClick={clear} variant="ghost" size="sm">
                <Icon type="close" size="sm" />
              </IconButton>
            ) : undefined
          }
        />
        <div role="status">
          {view.shown > 0 ? (
            <ListCountLine shown={view.shown} of={view.total} />
          ) : (
            <span className="sr-only">Showing 0 of {view.total}</span>
          )}
        </div>
      </div>

      {/* Names the results for a screen reader, so the empty state's heading has a parent. */}
      <h2 className="skip-toc sr-only">Terms</h2>
      {view.shown === 0 ? (
        <EmptyState
          icon="search"
          title={`No term matches “${query.trim()}”.`}
          description="Check the spelling, or try a shorter word."
          className="[overflow-wrap:anywhere]"
        />
      ) : (
        <div className="flex flex-col gap-10">
          {view.categories.map((category) => (
            <section key={category.slug} aria-labelledby={category.slug}>
              <h2
                id={category.slug}
                className="m-0 scroll-mt-6 text-xl leading-7 font-semibold tracking-tight text-neutral-900"
              >
                {category.title}
              </h2>
              <dl className="m-0 mt-2 divide-y divide-neutral-100">
                {category.entries.map((entry) => (
                  <GlossaryEntryRow key={entry.id} entry={entry} />
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

export default GlossaryPage;
