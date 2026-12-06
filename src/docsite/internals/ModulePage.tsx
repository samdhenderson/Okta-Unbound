/**
 * @module docsite/internals/ModulePage
 * @description One source module's Internals page, rendered from the generator's JSON.
 * @see docs/docs-site.md
 */
import React, { useMemo } from 'react';
import { Unstyled } from '@storybook/addon-docs/blocks';
import DocLink from './DocLink';
import GlanceTable from './GlanceTable';
import { GROUPS } from './labels';
import ModuleHeader from './ModuleHeader';
import { RevealContext } from './navigation';
import SymbolEntry from './SymbolEntry';
import { useEntryState } from './useEntryState';
import { useShowInternal } from './useShowInternal';
import { useTocVisibility } from './useTocVisibility';
import VisibilityToggle from './VisibilityToggle';
import { hasDetail, landsOn } from './entryDetail';
import type { Entry, ModuleData, PagerLink } from './types';

const HEAD = 'flex items-center gap-2';
const H2 = 'm-0 scroll-mt-6 text-base leading-6 font-semibold text-neutral-900';
const COUNT =
  'rounded-md border border-neutral-200 px-1.5 text-xs leading-[18px] font-medium tabular-nums text-neutral-600';

/** "2 file-local declarations, 3 private members": what the toggle would show here. */
function hiddenNote(entries: Entry[]): string | undefined {
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const local = entries.filter((e) => e.local).length;
  const internal = entries.filter((e) => e.visibility === 'internal' && !e.local).length;
  const members = entries.flatMap((e) => [...(e.members ?? []), ...(e.returns?.members ?? [])]);
  const priv = members.filter((m) => m.visibility === 'private').length;
  const internalMembers = members.filter((m) => m.visibility === 'internal').length;
  const parts = [
    local && plural(local, 'file-local declaration'),
    internal + internalMembers && plural(internal + internalMembers, '@internal member'),
    priv && plural(priv, 'private or protected member'),
  ].filter(Boolean);
  return parts.length ? `${parts.join(', ')} on this page` : undefined;
}

const PagerItem: React.FC<{ link: PagerLink; dir: 'prev' | 'next' }> = ({ link, dir }) => (
  <DocLink
    href={link.href}
    className={`flex flex-col rounded-md border border-neutral-200 px-4 py-3 no-underline hover:border-neutral-300 ${
      dir === 'next' ? 'items-end text-right' : ''
    }`}
  >
    <span className="text-xs text-neutral-600">{dir === 'prev' ? '← Previous' : 'Next →'}</span>
    <span className="font-mono text-sm text-primary-text">{link.label}</span>
  </DocLink>
);

/** Header, toggle, At a glance, then the entries grouped by kind, then previous and next. */
const ModulePage: React.FC<{ data: ModuleData }> = ({ data }) => {
  const entries = useMemo(() => data.entries ?? [], [data.entries]);
  const [showInternal, setShowInternal] = useShowInternal();
  const state = useEntryState(entries);
  // Entries, and whole kind groups, that the toggle hides: the rail must hide them too.
  const hiddenAnchors = useMemo(
    () => [
      ...entries.filter((e) => e.visibility !== 'export').map((e) => e.anchor),
      ...GROUPS.filter((g) => {
        const list = entries.filter((e) => e.group === g.id);
        return list.length > 0 && list.every((e) => e.visibility !== 'export');
      }).map((g) => `g-${g.id}`),
    ],
    [entries],
  );
  useTocVisibility(hiddenAnchors, showInternal);
  const anyDetail = entries.some(hasDetail);

  return (
    <Unstyled>
      <RevealContext.Provider value={state.reveal}>
        <article className="font-primary text-neutral-700">
          <ModuleHeader data={data} />
          <VisibilityToggle
            checked={showInternal}
            onChange={setShowInternal}
            note={hiddenNote(entries)}
            onExpandAll={anyDetail ? state.expandAll : undefined}
            onCollapseAll={anyDetail ? state.collapseAll : undefined}
          />
          <section className="border-t border-neutral-200 pt-6">
            <div className={HEAD}>
              <h2 id="at-a-glance" className={H2}>
                At a glance
              </h2>
              <span className={COUNT}>
                {entries.filter((e) => e.visibility === 'export' || showInternal).length}
              </span>
            </div>
            <div className="mt-3">
              <GlanceTable rows={entries} showInternal={showInternal} />
            </div>
          </section>
          {GROUPS.map((g) => {
            const list = entries.filter((e) => e.group === g.id);
            if (!list.length) return null;
            const visible = list.filter((e) => e.visibility === 'export' || showInternal).length;
            return (
              <section
                key={g.id}
                hidden={visible === 0 && !list.some((e) => landsOn(e, state.revealed))}
                className="mt-10 border-t border-neutral-200 pt-6"
              >
                <div className={HEAD}>
                  <h2 id={`g-${g.id}`} className={H2}>
                    {g.title}
                  </h2>
                  <span className={COUNT}>{visible}</span>
                </div>
                {list.map((e) => (
                  <SymbolEntry
                    key={e.anchor}
                    entry={e}
                    pageId={data.id}
                    open={state.isOpen(e.anchor)}
                    onToggle={() => state.toggle(e.anchor)}
                    showInternal={showInternal}
                    revealed={state.revealed}
                  />
                ))}
              </section>
            );
          })}
          {(data.prev || data.next) && (
            <nav
              aria-label="Previous and next module"
              className="mt-12 grid grid-cols-2 gap-3 border-t border-neutral-200 pt-6"
            >
              <div>{data.prev && <PagerItem link={data.prev} dir="prev" />}</div>
              <div>{data.next && <PagerItem link={data.next} dir="next" />}</div>
            </nav>
          )}
        </article>
      </RevealContext.Provider>
    </Unstyled>
  );
};

export default ModulePage;
