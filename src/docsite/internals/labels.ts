/**
 * @module docsite/internals/labels
 * @description The words the Internals pages use for kinds and kind groups.
 * @see docs/docs-site.md
 */
import type { EntryGroup, EntryKind } from './types';

export const KIND_LABEL: Record<EntryKind, string> = {
  function: 'Function',
  hook: 'Hook',
  class: 'Class',
  interface: 'Interface',
  type: 'Type',
  enum: 'Enum',
  constant: 'Constant',
  variable: 'Variable',
  namespace: 'Namespace',
  reexport: 'Re-export',
};

/** Kind groups in page order, with their headings. */
export const GROUPS: { id: EntryGroup; title: string; one: string }[] = [
  { id: 'functions', title: 'Functions', one: 'function' },
  { id: 'hooks', title: 'Hooks', one: 'hook' },
  { id: 'classes', title: 'Classes', one: 'class' },
  { id: 'types', title: 'Types', one: 'type' },
  { id: 'constants', title: 'Constants', one: 'constant' },
  { id: 'reexports', title: 'Re-exports', one: 're-export' },
];

/** "2 functions · 1 hook · 3 types": a module's exports by kind group. */
export function countLine(counts: Partial<Record<EntryGroup, number>>): string {
  return GROUPS.filter((g) => (counts[g.id] ?? 0) > 0)
    .map((g) => {
      const n = counts[g.id] ?? 0;
      return `${n} ${n === 1 ? g.one : g.title.toLowerCase()}`;
    })
    .join(' · ');
}
