/**
 * @module docsite/internals/GlanceTable
 * @description "At a glance": one row per declaration with its name, kind and first sentence.
 * @see docs/docs-site.md
 */
import React from 'react';
import DocLink from './DocLink';
import KindBadge from './KindBadge';
import Prose from './Prose';
import type { GlanceRow } from './types';

export interface GlanceTableProps {
  rows: GlanceRow[];
  /** Show private, protected and internal rows. */
  showInternal: boolean;
}

const TH =
  'border-b border-neutral-200 py-1.5 pr-3 text-left text-xs font-semibold whitespace-nowrap text-neutral-600 last:pr-0';
const TD = 'border-b border-neutral-100 py-[7px] pr-3 align-top last:pr-0';

/** The rows a reader can see. A row links to its entry, on this page or on its module's page. */
const GlanceTable: React.FC<GlanceTableProps> = ({ rows, showInternal }) => {
  const shown = rows.filter((r) => r.visibility === 'export' || showInternal);
  if (!shown.length) {
    return <p className="m-0 py-2 text-sm text-neutral-600">This module exports nothing.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] border-collapse text-[13px] leading-5">
        <thead>
          <tr>
            <th className={TH}>Name</th>
            <th className={TH}>Kind</th>
            <th className={TH}>Summary</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.anchor} className="[&:last-child>td]:border-b-0">
              <td className={`${TD} whitespace-nowrap`}>
                <DocLink
                  href={r.href ?? `#${r.anchor}`}
                  className="font-mono text-xs text-primary-text no-underline hover:underline"
                >
                  {r.name}
                </DocLink>
              </td>
              <td className={`${TD} whitespace-nowrap`}>
                <KindBadge kind={r.kind} visibility={r.visibility} />
              </td>
              <td className={TD}>
                <Prose size="sm" inline>
                  {r.summary}
                </Prose>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default GlanceTable;
