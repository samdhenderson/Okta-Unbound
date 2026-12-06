/**
 * @module docsite/internals/SymbolIndex
 * @description Every exported symbol in Internals, A to Z, labelled by kind, with a filter.
 * @see docs/docs-site.md
 */
import React, { useMemo, useState } from 'react';
import { Unstyled } from '@storybook/addon-docs/blocks';
import { EmptyState, Input, ListCountLine } from '../../sidepanel/components/shared';
import Icon from '../../sidepanel/components/shared/Icon';
import DocLink from './DocLink';
import { letterOf, symbolMatches } from './filters';
import KindBadge from './KindBadge';
import type { IndexRow } from './types';

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'];
const anchorOf = (letter: string) => `idx-${letter === '#' ? 'other' : letter.toLowerCase()}`;

/** The A–Z index page. Rows arrive sorted by name. */
const SymbolIndex: React.FC<{ data: IndexRow[] }> = ({ data }) => {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const byLetter = useMemo(() => {
    const groups = new Map<string, IndexRow[]>();
    for (const r of data) {
      if (!symbolMatches(r, q)) continue;
      const l = letterOf(r.name);
      groups.set(l, [...(groups.get(l) ?? []), r]);
    }
    return groups;
  }, [data, q]);
  const shown = [...byLetter.values()].reduce((n, list) => n + list.length, 0);

  return (
    <Unstyled>
      <article className="font-primary text-neutral-700">
        <p className="mb-3 text-[13px] text-neutral-600">Reference</p>
        <h1 className="m-0 font-heading text-3xl leading-[38px] font-semibold tracking-tight text-neutral-900">
          Symbol index
        </h1>
        <p className="mt-2 mb-5 text-base leading-6">
          Every exported function, hook, class, type and constant on the Internals pages, A to Z.
          Each name opens its module’s page at that entry.
        </p>
        <Input
          value={query}
          onChange={setQuery}
          type="search"
          label="Filter symbols"
          placeholder="A symbol name or a module path"
          icon={<Icon type="search" size="sm" />}
          fullWidth
        />
        <nav aria-label="Letters" className="my-4 flex flex-wrap gap-1">
          {LETTERS.map((l) =>
            byLetter.has(l) ? (
              <DocLink
                key={l}
                href={`#${anchorOf(l)}`}
                className="inline-flex size-7 items-center justify-center rounded-md border border-neutral-200 font-mono text-xs text-primary-text no-underline hover:border-neutral-300"
              >
                {l}
              </DocLink>
            ) : (
              <span
                key={l}
                aria-hidden="true"
                className="inline-flex size-7 items-center justify-center font-mono text-xs text-neutral-300"
              >
                {l}
              </span>
            ),
          )}
        </nav>
        {shown ? (
          <ListCountLine shown={shown} of={data.length} className="mb-2" />
        ) : (
          <EmptyState
            icon="search"
            title="No symbol matches"
            description={`No exported name or module path contains “${query.trim()}”.`}
          />
        )}
        {LETTERS.filter((l) => byLetter.has(l)).map((l) => (
          <section key={l} id={anchorOf(l)} className="mt-6 scroll-mt-6">
            <h2 className="m-0 mb-1 border-b border-neutral-200 pb-1 font-mono text-base font-semibold text-neutral-900">
              {l}
            </h2>
            <ul className="m-0 list-none p-0">
              {(byLetter.get(l) ?? []).map((r) => (
                <li
                  key={r.href}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-neutral-100 py-1.5 last:border-b-0"
                >
                  <DocLink
                    href={r.href}
                    className="font-mono text-[13px] text-primary-text no-underline [overflow-wrap:anywhere] hover:underline"
                  >
                    {r.name}
                  </DocLink>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-mono text-xs text-neutral-600">{r.module}</span>
                    <span className="w-20 shrink-0">
                      <KindBadge kind={r.kind} />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </article>
    </Unstyled>
  );
};

export default SymbolIndex;
