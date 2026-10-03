/**
 * @module sidepanel/components/groups/groupsListCsv
 * @description Pure builder for the Groups tab "export groups list" CSV.
 *
 * Produces the ID/Name/Description/Type/Member Count/Push Status table. Every cell
 * goes through the shared {@link escapeCSV} guard (RFC 4180 quote doubling plus the
 * formula-injection prefix), then is unconditionally quoted to preserve this
 * export's byte format, which the GroupsTab characterization suite pins.
 */
import type { GroupSummary } from '../../../shared/types';
import { escapeCSV } from '../../../shared/utils/csvUtils';

/** Column headers of the groups-list export, in emission order. */
const HEADERS = ['ID', 'Name', 'Description', 'Type', 'Member Count', 'Push Status'];

/**
 * Escape one cell through the shared guard, then force the quote wrap.
 *
 * `escapeCSV` only wraps when RFC 4180 requires it; this export quotes every cell,
 * so an unwrapped result is wrapped here to keep the output format stable.
 */
function quoteCell(value: string | number | null): string {
  const escaped = escapeCSV(value);
  return escaped.startsWith('"') ? escaped : `"${escaped}"`;
}

/**
 * Build the groups-list CSV document for the given groups — one row per group, all
 * cells escaped through the shared `escapeCSV` guard.
 *
 * @param groups - The (already filtered) groups to export.
 * @returns The complete CSV text, ready for `downloadCSV`.
 */
export function buildGroupsListCsv(groups: GroupSummary[]): string {
  const rows = groups.map((g) => [
    g.id,
    g.name,
    g.description || '',
    g.type || '',
    // An unread count is a blank cell (`escapeCSV(null)` → `""`), never `0`.
    g.memberCount,
    g.pushMappings?.length ? `Pushed (${g.pushMappings.length})` : 'Not Pushed',
  ]);
  return [HEADERS, ...rows].map((row) => row.map(quoteCell).join(',')).join('\n');
}
