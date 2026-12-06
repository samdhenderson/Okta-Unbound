/**
 * @module docsite/internals/SymbolEntry
 * @description One declaration on a module page: compact by default, its detail on expand.
 * @see docs/docs-site.md
 */
import React from 'react';
import { DisclosureRow, Eyebrow } from '../../sidepanel/components/shared';
import Icon from '../../sidepanel/components/shared/Icon';
import SignatureBlock, { TypeText } from './CodeTokens';
import DocLink from './DocLink';
import { hasDetail, landsOn } from './entryDetail';
import KindBadge from './KindBadge';
import MemberTable, { ParamTable } from './MemberTable';
import Prose from './Prose';
import type { Entry } from './types';

export interface SymbolEntryProps {
  entry: Entry;
  /** The page's own id, for the entry's shareable link. */
  pageId: string;
  open: boolean;
  onToggle: () => void;
  /** Show private, protected and internal members. */
  showInternal: boolean;
  /** The anchor a link landed on: shown even when its visibility is off. */
  revealed?: string | null;
}

const Block: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <section className="mt-4">
    <Eyebrow as="div" className="mb-1.5">
      {label}
    </Eyebrow>
    {children}
  </section>
);

const List: React.FC<{ items: string[] }> = ({ items }) => (
  <ul className="m-0 list-disc pl-5 marker:text-neutral-400">
    {items.map((t, i) => (
      <li key={i} className="mb-1 pl-1">
        <Prose size="md" inline>
          {t}
        </Prose>
      </li>
    ))}
  </ul>
);

const Detail: React.FC<{ e: Entry; showInternal: boolean; revealed?: string | null }> = ({
  e,
  showInternal,
  revealed,
}) => (
  <>
    <Prose className="mt-3">{e.doc}</Prose>
    {e.deprecated && (
      <Block label="Deprecated">
        <Prose>{e.deprecated}</Prose>
      </Block>
    )}
    {e.remarks && (
      <Block label="Good to know">
        <Prose>{e.remarks}</Prose>
      </Block>
    )}
    {e.type && (
      <Block label="Type">
        <TypeText tokens={e.type} />
      </Block>
    )}
    {e.params?.length ? (
      <Block label="Parameters">
        <ParamTable rows={e.params} />
      </Block>
    ) : null}
    {e.returns && (
      <Block label="Returns">
        <div className="flex flex-col gap-1.5">
          <TypeText tokens={e.returns.type} />
          <Prose>{e.returns.doc}</Prose>
          {e.returns.members && (
            <MemberTable rows={e.returns.members} showInternal={showInternal} revealed={revealed} />
          )}
        </div>
      </Block>
    )}
    {e.throws?.length ? (
      <Block label="Throws">
        <List items={e.throws} />
      </Block>
    ) : null}
    {e.members?.length ? (
      <Block label="Members">
        <MemberTable rows={e.members} showInternal={showInternal} revealed={revealed} />
      </Block>
    ) : null}
    {e.examples?.map((ex, i) => (
      <Block key={i} label="Example">
        <Prose>{ex}</Prose>
      </Block>
    ))}
    {e.see?.length ? (
      <Block label="See also">
        <List items={e.see} />
      </Block>
    ) : null}
  </>
);

const ICON_LINK =
  'inline-flex size-6 items-center justify-center rounded-sm text-neutral-400 hover:bg-neutral-50 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-primary';

/** One declaration. Hidden while its visibility is off, unless a link landed on it. */
const SymbolEntry: React.FC<SymbolEntryProps> = ({
  entry: e,
  pageId,
  open,
  onToggle,
  showInternal,
  revealed,
}) => {
  const detail = hasDetail(e);
  const hidden = e.visibility !== 'export' && !showInternal && !landsOn(e, revealed);
  const regionId = `${e.anchor}-detail`;
  return (
    <article
      hidden={hidden}
      data-visibility={e.visibility}
      className="border-t border-neutral-100 py-4 first:border-t-0 first:pt-2"
    >
      <header className="mb-2 flex items-center justify-between gap-3">
        <h3
          id={e.anchor}
          className="m-0 min-w-0 flex-1 scroll-mt-6 font-mono text-sm leading-6 font-normal text-neutral-900 [overflow-wrap:anywhere]"
        >
          {detail ? (
            <DisclosureRow open={open} onToggle={onToggle} controls={regionId} align="center">
              <span className="font-mono">{e.name}</span>
            </DisclosureRow>
          ) : (
            e.name
          )}
        </h3>
        <span className="flex shrink-0 items-center gap-1">
          <KindBadge kind={e.kind} visibility={e.visibility} />
          <DocLink
            href={`?path=/docs/${pageId}--docs#${e.anchor}`}
            className={ICON_LINK}
            title={`Link to ${e.name}`}
          >
            <Icon type="link" size="sm" label={`Link to ${e.name}`} />
          </DocLink>
          {e.sourceUrl && (
            <DocLink href={e.sourceUrl} className={ICON_LINK} title="View source on GitHub">
              <Icon type="external-link" size="sm" label={`Source of ${e.name}`} />
            </DocLink>
          )}
        </span>
      </header>
      <SignatureBlock tokens={e.sig} />
      {open && detail ? (
        <div id={regionId}>
          <Detail e={e} showInternal={showInternal} revealed={revealed} />
        </div>
      ) : (
        <Prose className="mt-2">{e.summary}</Prose>
      )}
    </article>
  );
};

export default SymbolEntry;
