/**
 * @module docsite/internals/ModuleHeader
 * @description The top of a module page: where it sits, what it is for, and what it touches.
 * @see docs/docs-site.md
 */
import React from 'react';
import { Eyebrow } from '../../sidepanel/components/shared';
import DocLink from './DocLink';
import Prose from './Prose';
import RefList from './RefList';
import type { ModuleData } from './types';

const CRUMB = 'text-neutral-600 no-underline hover:text-neutral-900 hover:underline';
const LINK =
  'text-primary-text underline decoration-primary-highlight underline-offset-2 hover:decoration-primary-text';

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="border-t border-neutral-100 py-3 first:border-t-0">
    <dt className="mb-1.5">
      <Eyebrow>{label}</Eyebrow>
    </dt>
    <dd className="m-0">{children}</dd>
  </div>
);

const ExplainedIn: React.FC<{ data: ModuleData }> = ({ data }) => (
  <span className="text-sm leading-6 text-neutral-700">
    {data.explainedIn.docs.map((d, i) => (
      <React.Fragment key={d.href}>
        {i > 0 && ', '}
        <DocLink href={d.href} className={LINK}>
          {d.label}
        </DocLink>
        {d.section && <span className="text-neutral-600"> › {d.section}</span>}
      </React.Fragment>
    ))}
    {data.explainedIn.source === 'stage' && (
      <span className="block text-xs leading-5 text-neutral-600">
        The file’s header names no doc; this is the doc for its folder.
      </span>
    )}
  </span>
);

/** Breadcrumb, name, source path, description, remarks, and the facts list. */
const ModuleHeader: React.FC<{ data: ModuleData }> = ({ data }) => (
  <header>
    <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px]">
      <span className="text-neutral-600">Code</span>
      {data.crumbs.map((c, i) => (
        <React.Fragment key={c}>
          <span aria-hidden="true" className="text-neutral-400">
            ›
          </span>
          {i === data.crumbs.length - 1 ? (
            <DocLink href={data.folderHref} className={CRUMB}>
              {c}
            </DocLink>
          ) : (
            <span className="text-neutral-600">{c}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
    <h1 className="m-0 font-heading text-3xl leading-[38px] font-semibold tracking-tight text-neutral-900 [overflow-wrap:anywhere]">
      {data.name}
    </h1>
    {data.dataShapes && <p className="mt-1 mb-0 text-sm text-neutral-600">Data shapes</p>}
    <p className="mt-2 mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]">
      <code className="font-mono text-xs text-neutral-700">{data.path}</code>
      <DocLink href={data.sourceUrl} className={`${LINK} font-medium`}>
        Source
      </DocLink>
    </p>
    <Prose size="lg" className="mb-5">
      {data.description}
    </Prose>
    {data.remarks && (
      <section className="mb-6">
        <Eyebrow as="div" className="mb-2">
          Good to know
        </Eyebrow>
        <Prose>{data.remarks}</Prose>
      </section>
    )}
    {data.examples?.map((ex, i) => (
      <section key={i} className="mb-6">
        <Eyebrow as="div" className="mb-2">
          Example
        </Eyebrow>
        <Prose>{ex}</Prose>
      </section>
    ))}
    <dl className="m-0 border-y border-neutral-200">
      <Fact label={data.explainedIn.source === 'header' ? 'Explained in' : 'Part of'}>
        <ExplainedIn data={data} />
      </Fact>
      {data.seeAlso?.length ? (
        <Fact label="See also">
          {data.seeAlso.map((s, i) => (
            <Prose key={i}>{s}</Prose>
          ))}
        </Fact>
      ) : null}
      <Fact label={`Used by${data.usedBy?.length ? ` (${data.usedBy.length})` : ''}`}>
        {data.usedBy?.length ? (
          <RefList refs={data.usedBy} />
        ) : (
          <span className="text-sm text-neutral-600">
            Nothing under src/ imports it, tests and stories aside.
          </span>
        )}
      </Fact>
      <Fact label={`Depends on${data.dependsOn?.length ? ` (${data.dependsOn.length})` : ''}`}>
        {data.dependsOn?.length ? (
          <RefList refs={data.dependsOn} />
        ) : (
          <span className="text-sm text-neutral-600">It imports nothing.</span>
        )}
      </Fact>
    </dl>
  </header>
);

export default ModuleHeader;
