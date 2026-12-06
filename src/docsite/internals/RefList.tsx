/**
 * @module docsite/internals/RefList
 * @description A list of modules, linked where they have a page, folded after the first eight.
 * @see docs/docs-site.md
 */
import React, { useState } from 'react';
import { TextLink } from '../../sidepanel/components/shared';
import DocLink from './DocLink';
import type { DocRef } from './types';

const FOLD_AFTER = 8;

const CHIP =
  'inline-block rounded-md border border-neutral-200 bg-white px-2 font-mono text-xs leading-5 text-primary-text [overflow-wrap:anywhere] hover:border-neutral-300';
const PLAIN =
  'inline-block px-2 font-mono text-xs leading-5 text-neutral-700 [overflow-wrap:anywhere]';

/** Module references as chips. Every item past the eighth waits behind "Show all". */
const RefList: React.FC<{ refs: DocRef[] }> = ({ refs }) => {
  const [all, setAll] = useState(false);
  const shown = all ? refs : refs.slice(0, FOLD_AFTER);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((r) =>
        r.href ? (
          <DocLink key={r.label} href={r.href} className={CHIP}>
            {r.label}
          </DocLink>
        ) : (
          <span key={r.label} className={PLAIN}>
            {r.label}
          </span>
        ),
      )}
      {refs.length > FOLD_AFTER && (
        <TextLink size="sm" tone="muted" onClick={() => setAll(!all)} expanded={all}>
          {all ? 'Show fewer' : `Show all ${refs.length}`}
        </TextLink>
      )}
    </div>
  );
};

export default RefList;
