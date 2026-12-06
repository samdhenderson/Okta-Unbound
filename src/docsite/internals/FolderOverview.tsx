/**
 * @module docsite/internals/FolderOverview
 * @description A folder's Internals overview: every module as a row, narrowed by a filter, each expandable to its glance table.
 * @see docs/docs-site.md
 */
import React, { useMemo, useState } from 'react';
import { Unstyled } from '@storybook/addon-docs/blocks';
import { EmptyState, Eyebrow, Input, ListCountLine } from '../../sidepanel/components/shared';
import Icon from '../../sidepanel/components/shared/Icon';
import DocLink from './DocLink';
import OverviewRow from './OverviewRow';
import { useShowInternal } from './useShowInternal';
import VisibilityToggle from './VisibilityToggle';
import { rowMatches } from './filters';
import type { FolderData } from './types';

/** The overview page for one stage folder. */
const FolderOverview: React.FC<{ data: FolderData }> = ({ data }) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [showInternal, setShowInternal] = useShowInternal();
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => data.rows.filter((r) => rowMatches(r, q)), [data.rows, q]);
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Unstyled>
      <article className="font-primary text-neutral-700">
        <nav
          aria-label="Breadcrumb"
          className="mb-3 flex flex-wrap gap-1.5 text-[13px] text-neutral-600"
        >
          {['Code', ...data.crumbs.slice(0, -1)].map((c) => (
            <React.Fragment key={c}>
              <span>{c}</span>
              <span aria-hidden="true" className="text-neutral-400">
                ›
              </span>
            </React.Fragment>
          ))}
          <span className="text-neutral-900">{data.crumbs[data.crumbs.length - 1]}</span>
        </nav>
        <h1 className="m-0 font-heading text-3xl leading-[38px] font-semibold tracking-tight text-neutral-900">
          {data.title}
        </h1>
        <p className="mt-2 mb-4 text-[13px] text-neutral-600">
          Every module under{' '}
          <code className="font-mono text-xs text-neutral-700">{data.prefix}</code>, one page each.
        </p>
        <dl className="m-0 mb-4 border-y border-neutral-200 py-3">
          <dt className="mb-1.5">
            <Eyebrow>Part of</Eyebrow>
          </dt>
          <dd className="m-0 text-sm">
            <DocLink
              href={data.explainedIn.href}
              className="text-primary-text underline decoration-primary-highlight underline-offset-2 hover:decoration-primary-text"
            >
              {data.explainedIn.label}
            </DocLink>
          </dd>
        </dl>
        <Input
          value={query}
          onChange={setQuery}
          type="search"
          label="Filter modules"
          placeholder="A module, a path, a word from its summary, or a symbol name"
          icon={<Icon type="search" size="sm" />}
          fullWidth
        />
        <VisibilityToggle
          checked={showInternal}
          onChange={setShowInternal}
          note="Applies to each module’s At a glance table"
          onExpandAll={() => setOpen(new Set(rows.map((r) => r.id)))}
          onCollapseAll={() => setOpen(new Set())}
        />
        {rows.length ? (
          <>
            <ListCountLine shown={rows.length} of={data.rows.length} className="mb-2" />
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {rows.map((r) => (
                <OverviewRow
                  key={r.id}
                  row={r}
                  open={open.has(r.id)}
                  onToggle={() => toggle(r.id)}
                  showInternal={showInternal}
                />
              ))}
            </ul>
          </>
        ) : (
          <EmptyState
            icon="search"
            title="No module matches"
            description={`Nothing in ${data.title} matches “${query.trim()}”.`}
          />
        )}
      </article>
    </Unstyled>
  );
};

export default FolderOverview;
