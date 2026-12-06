/**
 * @module sidepanel/components/groups/compare/groupComparisonCsv
 * @description The comparison rung's in-place file: the computed overlap as a two-column CSV.
 *
 * @remarks
 * - A comparison is a computed answer the Export engine cannot fetch again. It is the one
 *   group table that downloads in place, as **Download CSV**.
 * - Every cell goes through `generateCSV`, which applies `escapeCSV`. Group names are
 *   end-user-controlled, so a name such as `=HYPERLINK(...)` leaves as text, not as a live
 *   formula.
 *
 * @see docs/action-bars.md
 */
import type { GroupComparisonResult } from '../../../../shared/types';
import { generateCSV } from '../../../../shared/utils/csvUtils';

/**
 * Build the comparison CSV: the totals, each group's size and unique members, and,
 * for three or more groups, each pair's overlap.
 *
 * @param result - A finished comparison.
 * @returns The CSV text, escaped cell by cell.
 */
export function buildGroupComparisonCsv(result: GroupComparisonResult): string {
  const rows: string[][] = [
    ['Total Unique Users', String(result.totalUniqueUsers)],
    ['Users in ALL Groups', String(result.intersection.length)],
  ];
  for (const group of result.groups) {
    rows.push([`${group.name} - Total Members`, String(group.memberCount)]);
    rows.push([`${group.name} - Unique Only`, String(result.uniqueMembers[group.id]?.length ?? 0)]);
  }
  // Pair rows only when the result carries pair counts: a missing count is left
  // out of the file, never written as 0.
  const overlap = result.pairwiseOverlap;
  if (result.groups.length > 2 && overlap) {
    result.groups.forEach((a, i) => {
      for (const b of result.groups.slice(i + 1)) {
        rows.push([`${a.name} & ${b.name} - Shared`, String(overlap[a.id][b.id])]);
      }
    });
  }
  return generateCSV(['Metric', 'Value'], rows);
}
