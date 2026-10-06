/**
 * @module sidepanel/components/rules/useRuleGroupSearch
 * @description The group searcher every rule picker runs on — the builder's
 * envelope targets, its membership blocks and preview scope, and the rule detail
 * page's target editor.
 *
 * Okta's `GET /api/v1/groups?q=` matches only the **start** of a group's name, so
 * "atology" never finds "Dermatology". When the org snapshot's groups collection
 * has finished its walk, this searcher answers from it instead: anywhere in the
 * name, case-insensitively, at zero requests, from one character. While that walk
 * is unfinished — or there is no snapshot for the connected org — it hands the
 * query to the live `q=` search unchanged, because a partial snapshot must never
 * read as an absence.
 *
 * Reads the panel's one {@link OrgEntityIndex}; it builds no index of its own.
 */
import { useMemo } from 'react';
import type { OrgEntityIndex } from '../../hooks/useOrgEntityIndex';
import type { RawOktaGroup } from '../groups/groupSummary';
import type { GroupHit, GroupSearch } from './RuleTargetPicker';

/** Most hits one search returns — the cap Okta's own `q=` search uses. */
export const GROUP_SEARCH_LIMIT = 20;

/** The shortest query the local matcher answers. */
const LOCAL_MIN_QUERY = 1;

/** The shortest query Okta's live `q=` search answers. */
const LIVE_MIN_QUERY = 2;

/**
 * Fold a name or a query for matching. Unicode-normalized, then lowercased with
 * the locale-independent `toLowerCase`, so a Turkish-locale browser never turns
 * "I" into a dotless "ı" and misses a match.
 */
function fold(text: string): string {
  return text.normalize('NFC').toLowerCase();
}

/** Whether a character is part of a word — a letter or a digit, in any script. */
const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * How well `needle` matches `name`: `0` at the start of the name, `1` at the
 * start of a later word, `2` anywhere else, `null` not at all. Every occurrence
 * is checked, so a mid-word hit does not hide a later word-start one.
 */
function matchRank(name: string, needle: string): 0 | 1 | 2 | null {
  let at = name.indexOf(needle);
  if (at === -1) return null;
  if (at === 0) return 0;
  while (at !== -1) {
    if (!WORD_CHAR.test(name[at - 1] ?? '')) return 1;
    at = name.indexOf(needle, at + 1);
  }
  return 2;
}

/** One snapshot group, with its name folded once rather than per keystroke. */
interface FoldedGroup {
  hit: GroupHit;
  folded: string;
}

/** Orders names within a rank the way an admin reads a list. */
const byName = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * Match groups by name, anywhere in it, ranked: prefix matches first, then
 * word-start matches, then the rest, alphabetical within each.
 *
 * @param groups - The snapshot's groups, folded by {@link foldGroups}.
 * @param query - The typed text. Blank returns `[]`, never the whole org.
 * @param limit - Most hits to return.
 */
export function matchGroupsByName(
  groups: readonly FoldedGroup[],
  query: string,
  limit: number = GROUP_SEARCH_LIMIT,
): GroupHit[] {
  const needle = fold(query.trim());
  if (!needle) return [];
  const ranked: Array<{ rank: number; hit: GroupHit }> = [];
  for (const group of groups) {
    const rank = matchRank(group.folded, needle);
    if (rank !== null) ranked.push({ rank, hit: group.hit });
  }
  ranked.sort((a, b) => a.rank - b.rank || byName.compare(a.hit.name, b.hit.name));
  return ranked.slice(0, limit).map((entry) => entry.hit);
}

/** Flatten the snapshot's raw groups to hits with their names folded. */
export function foldGroups(rows: readonly RawOktaGroup[]): FoldedGroup[] {
  const folded: FoldedGroup[] = [];
  for (const group of rows) {
    if (!group.id) continue;
    const name = group.profile?.name || group.id;
    const hit: GroupHit = group.type
      ? { id: group.id, name, type: group.type }
      : { id: group.id, name };
    folded.push({ hit, folded: fold(name) });
  }
  return folded;
}

/** Options for {@link useRuleGroupSearch}. */
export interface UseRuleGroupSearchOptions {
  /**
   * Okta's live `q=` search, through the scheduler. Absent means no Okta tab is
   * connected, and no picker is offered at all.
   */
  searchGroups?: (query: string) => Promise<GroupHit[]>;
  /** The connected org. The snapshot answers only when it describes this org. */
  oktaOrigin?: string | null;
  /**
   * The panel's org snapshot index, from `useOrgEntityIndexIfMounted`. Absent (a
   * story, a test without the shell) means every query goes live.
   */
  index?: OrgEntityIndex;
}

/**
 * Build the rule pickers' group searcher.
 *
 * The local path is taken only when the index describes the connected org, its
 * first read has landed, and its groups walk finished. Its searcher carries
 * `minQuery: 1`; the live one carries `minQuery: 2`.
 *
 * @param options - See {@link UseRuleGroupSearchOptions}.
 * @returns The searcher, or `undefined` when `searchGroups` is.
 */
export function useRuleGroupSearch(
  options: UseRuleGroupSearchOptions & { searchGroups: (query: string) => Promise<GroupHit[]> },
): GroupSearch;
// eslint-disable-next-line no-redeclare -- a TypeScript overload, which the base rule misreads
export function useRuleGroupSearch(options: UseRuleGroupSearchOptions): GroupSearch | undefined;
// eslint-disable-next-line no-redeclare -- the overloads' implementation
export function useRuleGroupSearch({
  searchGroups,
  oktaOrigin,
  index,
}: UseRuleGroupSearchOptions): GroupSearch | undefined {
  const groups = index?.groups;
  const sameOrg = !!oktaOrigin && index?.origin === oktaOrigin;
  const authoritative = sameOrg && !!groups && !groups.isReading && groups.complete;
  // Read only on the local path, so a walk still filling rows re-derives nothing.
  const rows = authoritative ? groups.rows : null;
  const folded = useMemo(() => (rows ? foldGroups(rows) : null), [rows]);

  return useMemo(() => {
    if (!searchGroups) return undefined;
    if (folded) {
      return Object.assign(async (query: string) => matchGroupsByName(folded, query), {
        minQuery: LOCAL_MIN_QUERY,
      });
    }
    return Object.assign((query: string) => searchGroups(query), { minQuery: LIVE_MIN_QUERY });
  }, [searchGroups, folded]);
}
