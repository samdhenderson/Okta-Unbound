/**
 * @module docsite/internals/filters
 * @description The filter boxes on the folder overviews and the symbol index.
 * @see docs/docs-site.md
 */
import type { IndexRow, OverviewRow } from './types';

/** True when `q` (lower case) is in the module's name, path, first sentence, or a declaration's name. */
export const rowMatches = (row: OverviewRow, q: string): boolean =>
  !q ||
  [row.name, row.path, row.summary ?? '', ...(row.glance ?? []).map((g) => g.name)].some((s) =>
    s.toLowerCase().includes(q),
  );

/** True when `q` (lower case) is in the symbol's name or its module's path. */
export const symbolMatches = (row: IndexRow, q: string): boolean =>
  !q || row.name.toLowerCase().includes(q) || row.module.toLowerCase().includes(q);

/** The index letter a name files under: A–Z, or # for anything else. */
export const letterOf = (name: string): string => {
  const c = name.replace(/^_+/, '').charAt(0).toUpperCase();
  return c >= 'A' && c <= 'Z' ? c : '#';
};
