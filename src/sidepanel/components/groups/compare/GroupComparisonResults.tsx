/**
 * @module sidepanel/components/groups/compare/GroupComparisonResults
 * @description A finished group comparison: the two totals, each group's unique
 * and shared members, and, for three or more groups, the pairwise overlap matrix.
 *
 * @remarks
 * - Pure render over a {@link GroupComparisonResult}. Every figure is one the comparison
 *   computed from every group's complete member list, so nothing here is an estimate and no
 *   cell stands in for a read that did not happen.
 * - **Download CSV** sits in the section's own action slot, because its object is this table,
 *   not the rung.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import { Button, DetailSection } from '../../shared';
import type { GroupComparisonResult } from '../../../../shared/types';
import { pluralNoun } from '../../../../shared/utils/plural';

/** Text tone per group, by position: the same one in the breakdown and the matrix. */
const TONES = [
  'text-primary-text',
  'text-warning-text',
  'text-success-text',
  'text-danger-text',
  'text-neutral-700',
];
/** Card fill per group, by position. */
const FILLS = [
  'bg-primary-light',
  'bg-warning-light',
  'bg-success-light',
  'bg-danger-light',
  'bg-neutral-50',
];

/** Props for {@link GroupComparisonResults}. */
export interface GroupComparisonResultsProps {
  /** The finished comparison. */
  result: GroupComparisonResult;
  /** Write the comparison as a CSV file. */
  onDownload: () => void;
}

/** One group's card: its size, then how many of its members are its alone. */
const GroupBreakdown: React.FC<{
  group: GroupComparisonResult['groups'][number];
  unique: number;
  index: number;
}> = ({ group, unique, index }) => {
  const shared = group.memberCount - unique;
  const overlapPct = group.memberCount > 0 ? Math.round((shared / group.memberCount) * 100) : 0;
  return (
    <li
      className={`rounded-md border border-neutral-200 p-(--sp-card) ${FILLS[index] ?? 'bg-neutral-50'}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span
          className={`min-w-0 truncate text-sm font-semibold ${TONES[index] ?? 'text-neutral-900'}`}
        >
          {group.name}
        </span>
        <span className="shrink-0 text-xs text-neutral-600">
          {group.memberCount.toLocaleString()} {pluralNoun(group.memberCount, 'member')}
        </span>
      </div>
      <div className="flex flex-wrap gap-(--sp-field) text-xs">
        <span>
          <span className="font-medium text-neutral-700">{unique.toLocaleString()}</span>
          <span className="ml-1 text-neutral-600">only here</span>
        </span>
        <span>
          <span className="font-medium text-neutral-700">{shared.toLocaleString()}</span>
          <span className="ml-1 text-neutral-600">
            shared{group.memberCount > 0 && ` (${overlapPct}%)`}
          </span>
        </span>
      </div>
    </li>
  );
};

/** The pairwise matrix, for three or more groups. */
const OverlapMatrix: React.FC<{
  result: GroupComparisonResult;
  overlap: Record<string, Record<string, number>>;
}> = ({ result, overlap }) => (
  <div className="overflow-x-auto">
    <table className="w-full border-collapse text-xs">
      <caption className="sr-only">Members each pair of groups shares</caption>
      <thead>
        <tr>
          <th scope="col" className="p-2 text-left font-medium text-neutral-600">
            <span className="sr-only">Group</span>
          </th>
          {result.groups.map((g, i) => (
            <th
              key={g.id}
              scope="col"
              className={`max-w-24 truncate p-2 text-center font-medium ${TONES[i]}`}
              title={g.name}
            >
              {g.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {result.groups.map((row, ri) => (
          <tr key={row.id}>
            <th
              scope="row"
              className={`max-w-24 truncate p-2 text-left font-medium ${TONES[ri]}`}
              title={row.name}
            >
              {row.name}
            </th>
            {result.groups.map((col) =>
              row.id === col.id ? (
                <td key={col.id} className="p-2 text-center text-neutral-500">
                  <span aria-hidden="true">–</span>
                  <span className="sr-only">Same group</span>
                </td>
              ) : (
                <td key={col.id} className="p-2 text-center font-medium text-neutral-900">
                  {overlap[row.id][col.id].toLocaleString()}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** Renders a finished comparison. */
const GroupComparisonResults: React.FC<GroupComparisonResultsProps> = ({ result, onDownload }) => (
  <div className="space-y-(--sp-rung)">
    <DetailSection
      title="Overlap"
      actions={
        <Button variant="secondary" size="sm" icon="download" onClick={onDownload}>
          Download CSV
        </Button>
      }
    >
      <div className="space-y-(--sp-rung)">
        <dl className="grid grid-cols-2 gap-(--sp-field)">
          {/* `dt` first for the reader, the figure first for the eye. */}
          <div className="flex flex-col-reverse rounded-md border border-neutral-200 bg-neutral-50 p-(--sp-card) text-center">
            <dt className="mt-0.5 text-xs text-neutral-600">People in any group</dt>
            <dd className="text-2xl font-bold text-neutral-900">
              {result.totalUniqueUsers.toLocaleString()}
            </dd>
          </div>
          <div className="flex flex-col-reverse rounded-md border border-primary-highlight bg-primary-light p-(--sp-card) text-center">
            <dt className="mt-0.5 text-xs text-primary-text">In every group</dt>
            <dd className="text-2xl font-bold text-primary-text">
              {result.intersection.length.toLocaleString()}
            </dd>
          </div>
        </dl>
        <ul className="space-y-(--sp-field)" aria-label="Each group">
          {result.groups.map((group, i) => (
            <GroupBreakdown
              key={group.id}
              group={group}
              unique={result.uniqueMembers[group.id].length}
              index={i}
            />
          ))}
        </ul>
      </div>
    </DetailSection>

    {/* Withheld, not zeroed, when the result carries no pair counts. */}
    {result.groups.length > 2 && result.pairwiseOverlap && (
      <DetailSection title="Pairwise overlap">
        <OverlapMatrix result={result} overlap={result.pairwiseOverlap} />
      </DetailSection>
    )}
  </div>
);

export default GroupComparisonResults;
