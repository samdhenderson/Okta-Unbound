/**
 * @module docsite/internals/MemberTable
 * @description The property, method and parameter tables of an Internals entry.
 * @see docs/docs-site.md
 */
import React from 'react';
import { TypeText } from './CodeTokens';
import { VisibilityBadge } from './KindBadge';
import Prose from './Prose';
import type { MemberRow, ParamRow } from './types';

const TABLE = 'w-full border-collapse text-[13px] leading-5';
const TH =
  'border-b border-neutral-200 py-1.5 pr-3 text-left text-xs font-semibold whitespace-nowrap text-neutral-600 last:pr-0';
const TD = 'border-b border-neutral-100 py-[7px] pr-3 align-top text-neutral-700 last:pr-0';
const ROW = '[&:last-child>td]:border-b-0';

const Tag: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="ml-1 rounded-md border border-neutral-200 px-1 text-[11px] leading-4 whitespace-nowrap text-neutral-600">
    {children}
  </span>
);

const Name: React.FC<{ name: string }> = ({ name }) => (
  <code className="font-mono text-xs whitespace-nowrap text-neutral-900">{name}</code>
);

/** Parameters: name, type, default and description. */
export const ParamTable: React.FC<{ rows: ParamRow[] }> = ({ rows }) => {
  const anyDefault = rows.some((r) => r.defaultValue);
  return (
    <div className="overflow-x-auto">
      <table className={TABLE}>
        <thead>
          <tr>
            <th className={TH}>Name</th>
            <th className={TH}>Type</th>
            {anyDefault && <th className={TH}>Default</th>}
            <th className={TH}>Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className={ROW}>
              <td className={TD}>
                <Name name={r.name} />
                {r.optional && <Tag>optional</Tag>}
              </td>
              <td className={`${TD} min-w-40`}>
                <TypeText tokens={r.type} />
              </td>
              {anyDefault && (
                <td className={TD}>{r.defaultValue && <Name name={r.defaultValue} />}</td>
              )}
              <td className={TD}>
                <Prose size="sm">{r.doc}</Prose>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export interface MemberTableProps {
  rows: MemberRow[];
  /** Show private, protected and internal members. */
  showInternal: boolean;
  /** A member a link landed on, shown even when its visibility is off. */
  revealed?: string | null;
}

/** Members: name with its flags, type, and description. Hidden members are left out. */
const MemberTable: React.FC<MemberTableProps> = ({ rows, showInternal, revealed }) => {
  const shown = rows.filter(
    (r) => r.visibility === 'export' || showInternal || r.anchor === revealed,
  );
  if (!shown.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className={TABLE}>
        <thead>
          <tr>
            <th className={TH}>Member</th>
            <th className={TH}>Type</th>
            <th className={TH}>Description</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.anchor} id={r.anchor} className={`${ROW} scroll-mt-24`}>
              <td className={TD}>
                <Name name={r.name} />
                {(r.flags ?? [])
                  .filter((f) => f !== 'private')
                  .map((f) => (
                    <Tag key={f}>{f}</Tag>
                  ))}
                {r.visibility !== 'export' && (
                  <span className="ml-1 inline-block align-middle">
                    <VisibilityBadge visibility={r.visibility} />
                  </span>
                )}
              </td>
              <td className={`${TD} min-w-40`}>
                <TypeText tokens={r.type} />
              </td>
              <td className={TD}>
                <Prose size="sm">{r.doc}</Prose>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default MemberTable;
