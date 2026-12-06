/**
 * @module docsite/GlossaryEntryRow
 * @description One glossary entry: its word, its definition, the pages that explain it and the
 * pages that use it. The row's `id` is the anchor a `#term` link jumps to.
 * @see docs/docs-site.md
 */
import React from 'react';
import GlossaryMeta from './GlossaryMeta';
import InlineCode from './InlineCode';
import type { GlossaryEntry } from './glossary';

/** Props for {@link GlossaryEntryRow}. */
export interface GlossaryEntryRowProps {
  entry: GlossaryEntry;
}

const GlossaryEntryRow: React.FC<GlossaryEntryRowProps> = ({ entry }) => (
  <div
    id={entry.id}
    className="scroll-mt-6 rounded-md py-4 target:-mx-3 target:bg-primary-light target:px-3"
  >
    <dt className="text-base leading-6 font-semibold text-neutral-900">{entry.label}</dt>
    <dd className="m-0 mt-1 flex flex-col gap-2">
      <p className="m-0 max-w-none text-sm leading-relaxed text-neutral-700">
        <InlineCode text={entry.definition} />
      </p>
      <GlossaryMeta label="Explained in" pages={entry.owners} />
      <GlossaryMeta label="Used on" pages={entry.usedOn} />
    </dd>
  </div>
);

export default GlossaryEntryRow;
