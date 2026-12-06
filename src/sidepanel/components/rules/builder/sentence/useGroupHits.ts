/**
 * @module sidepanel/components/rules/builder/sentence/useGroupHits
 * @description The org's group search behind a picker's search field, as `RuleTargetPicker`
 * runs it.
 *
 * @remarks
 * - Debounced, and asked only from the searcher's minimum query length.
 * - The last query typed wins. A slow answer to an earlier query is never shown against a
 *   newer one.
 * - A search that rejects says so rather than showing no groups.
 */
import { useEffect, useState } from 'react';
import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import type { GroupHit, GroupSearch } from '../../RuleTargetPicker';
import type { GroupSearchState } from './addOptions';

/** Okta's live `q=` search answers two characters and up. */
const LIVE_MIN_QUERY = 2;

/** The debounce before a query is asked. */
const SEARCH_DEBOUNCE_MS = 300;

/** An answer, tagged with the query it answers. */
type Answer =
  | { readonly query: string; readonly hits: readonly GroupHit[] }
  | { readonly query: string; readonly failed: true };

/**
 * Search the org's groups for a query.
 *
 * @param search - The searcher; absent, the state stays idle.
 * @param query - The query as typed. **Untrusted.**
 * @param exclude - Ids already chosen, left out of the hits.
 * @returns Where the search stands.
 */
export function useGroupHits(
  search: GroupSearch | ((query: string) => Promise<GroupHit[]>) | undefined,
  query: string,
  exclude: readonly string[] = [],
): GroupSearchState {
  const minQuery = (search as GroupSearch | undefined)?.minQuery ?? LIVE_MIN_QUERY;
  const settled = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
  const asking = !!search && settled.length >= minQuery;
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    if (!asking || !search) return;
    let current = true;
    search(settled).then(
      (hits) => {
        if (current) setAnswer({ query: settled, hits });
      },
      () => {
        if (current) setAnswer({ query: settled, failed: true });
      },
    );
    return () => {
      current = false;
    };
  }, [asking, search, settled]);

  if (!search || query.trim().length < minQuery) return { status: 'idle' };
  if (!asking || answer?.query !== settled || settled !== query.trim())
    return { status: 'searching' };
  if ('failed' in answer) return { status: 'failed' };
  return { status: 'done', hits: answer.hits.filter((hit) => !exclude.includes(hit.id)) };
}
