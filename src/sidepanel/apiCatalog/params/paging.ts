/**
 * @module sidepanel/apiCatalog/params/paging
 * @description The two parameters every paginated collection in the Management API
 * accepts, plus the response header that counts a collection without walking it.
 *
 * @remarks
 * - Transcribed from `.claude/skills/okta-api/references/pagination-and-limits.md`. A
 *   change to that reference updates this file in the same commit. The two are one fact
 *   written twice, because `.claude/` is not in the extension bundle and those tables
 *   carry caveats a parser would flatten.
 * - Per-endpoint `limit` defaults and maxima are corrected by `paramOverrides` on the
 *   endpoint, not restated here. The API-wide answer is 200, a group's members default to
 *   1000, and the System Log defaults to 100 with a maximum of 1000.
 *
 * @see docs/api-explorer.md
 */
import type { CatalogParam } from '../types';

/** Paging parameters, scoped to every collection endpoint in the catalog. */
const PAGING_PARAMS: readonly CatalogParam[] = [
  {
    name: 'limit',
    kind: 'number',
    description: 'How many results to return per page.',
    defaultValue: '200',
    max: 200,
    group: 'Paging',
    appliesTo: { kind: 'all-collections' },
    note: 'Always set it explicitly — the default varies per endpoint and has changed over time. limit=1 with the x-total-count response header gives an exact total without walking the collection.',
  },
  {
    name: 'after',
    kind: 'string',
    description: 'Opaque cursor marking where the next page starts.',
    group: 'Paging',
    appliesTo: { kind: 'all-collections' },
    note: 'Copy it from the Link: rel="next" response header, unchanged. It is not a user id and not a timestamp, the format can change without notice, and URL-decoding it turns a + into a space and fetches the wrong page.',
  },
] as const;

export default PAGING_PARAMS;
