/**
 * @module sidepanel/hooks/useHoleCandidates
 * @description Finds the ids that could fill a `{hole}` in an Explorer path, from
 * the cheapest source that has one.
 *
 * Three sources, and the order is the point:
 *
 * 1. **The Okta tab that is open.** Zero requests. If you are looking at a group
 *    and type `/api/v1/groups/`, that group is the answer, and asking Okta for it
 *    would be asking about something already on screen.
 * 2. **The org snapshot.** Zero requests. Groups, rules and apps are held locally;
 *    `searchByName` scans what has been synced.
 * 3. **A name search.** One request, debounced, and only past two characters.
 *    Users are here and nowhere else — they are deliberately not indexed
 *    (`useOrgEntityIndex`), so a user hole always costs a call.
 *
 * The **selection basket is deliberately not a source.** The basket is a set of
 * entities a reader has gathered to act on together; the Explorer is one request
 * at a time against one id. Wiring them together would make each surface's
 * contents a side effect of the other's, and neither reads better for it.
 *
 * What the snapshot cannot do is report absence: a collection whose walk never
 * finished still matches what it has. So this hook returns candidates and never a
 * "no such group" — an empty list means nothing was found, which is not the same
 * claim (`docs/claims.md`).
 */
import { useEffect, useMemo, useState } from 'react';
import { useOktaApi } from './useOktaApi';
import { useEntitySearchSources } from './useEntitySearchSources';
import { useOrgEntityIndex } from '../contexts/OrgEntityIndexContext';
import type { HoleCandidate } from '../apiCatalog/suggest';
import type { HoleKind } from '../apiCatalog/pathTemplate';
import type { IndexedKind } from './useOrgEntityIndex';
import type { JumpKind } from './useJumpResolver';

/**
 * Kinds this surface searches live. Module-level, because
 * `useEntitySearchSources` memoizes on the reference.
 */
const HOLE_JUMP_KINDS = ['group', 'app', 'rule', 'policy', 'user'] as const;

/** Kinds the local snapshot can answer without a request. */
const INDEXED: ReadonlyArray<HoleKind> = ['group', 'rule', 'app'];

/** Shortest query worth spending a request on. */
const MIN_SEARCH_LENGTH = 2;

/** How long the field must be still before a search is issued. */
const DEBOUNCE_MS = 250;

/** The entity the connected Okta tab is showing, when it is showing one. */
export interface TabEntity {
  /** What it is. */
  readonly kind: HoleKind;
  /** Its Okta id. */
  readonly id: string;
  /** What to call it. */
  readonly label: string;
}

/** Options for {@link useHoleCandidates}. */
export interface UseHoleCandidatesOptions {
  /** What the hole wants, or `null` when the caret is not in one. */
  readonly kind: HoleKind | null;
  /** What has been typed into the hole so far. */
  readonly query: string;
  /** The live tab's entity, passed down rather than re-detected here. */
  readonly tabEntity?: TabEntity | null;
  /** Connected Okta tab, or `null`. No tab, no search. */
  readonly targetTabId: number | null;
  /** Org origin, for the API facade. */
  readonly oktaOrigin?: string;
  /** Whether the Explorer is the visible tab. A hidden tab searches nothing. */
  readonly enabled: boolean;
}

/** What {@link useHoleCandidates} returns. */
export interface UseHoleCandidatesResult {
  /** Everything found, from every source, for the current hole. */
  readonly candidates: readonly HoleCandidate[];
  /** Whether a request is in flight. */
  readonly isSearching: boolean;
}

/** Whether a hole kind is one the live searchers can answer. */
function asJumpKind(kind: HoleKind): JumpKind | null {
  return (HOLE_JUMP_KINDS as readonly string[]).includes(kind) ? (kind as JumpKind) : null;
}

/**
 * Candidates for one hole, cheapest source first.
 *
 * @param options - See {@link UseHoleCandidatesOptions}.
 * @returns The candidates and whether a search is running.
 * @example
 * ```tsx
 * const { candidates } = useHoleCandidates({
 *   kind: hole?.kind ?? null, query: hole?.query ?? '',
 *   tabEntity, targetTabId, oktaOrigin, enabled: isActive,
 * });
 * ```
 */
export function useHoleCandidates({
  kind,
  query,
  tabEntity,
  targetTabId,
  oktaOrigin,
  enabled,
}: UseHoleCandidatesOptions): UseHoleCandidatesResult {
  const index = useOrgEntityIndex();
  const api = useOktaApi({ targetTabId, oktaOrigin });
  const { searchers } = useEntitySearchSources({
    api,
    index,
    kinds: HOLE_JUMP_KINDS,
    oktaOrigin,
  });

  /**
   * The last search's rows, tagged with the hole they answer. Kept as one piece
   * of state rather than two so a result can never be shown against a different
   * hole than the one it was fetched for.
   */
  const [searched, setSearched] = useState<{ key: string; rows: readonly HoleCandidate[] } | null>(
    null,
  );
  const [searchingKey, setSearchingKey] = useState<string | null>(null);

  const trimmed = query.trim();
  const searchable = enabled && kind !== null && targetTabId !== null;
  const jumpKind = kind ? asJumpKind(kind) : null;
  const key = `${kind ?? ''}:${trimmed}`;

  const worthSearching =
    searchable &&
    jumpKind !== null &&
    trimmed.length >= MIN_SEARCH_LENGTH &&
    !trimmed.startsWith('{');

  useEffect(() => {
    if (!worthSearching || !jumpKind) return;
    const search = searchers[jumpKind];
    if (!search) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      setSearchingKey(key);
      void search(trimmed)
        .then((results) => {
          if (cancelled) return;
          setSearched({
            key,
            rows: results.map((result) => ({
              kind: jumpKind as HoleKind,
              id: result.id,
              label: result.name,
              secondary: result.secondary,
              source: 'search' as const,
            })),
          });
        })
        .catch(() => {
          // A failed search is an empty one here. The field still works, an id
          // can still be pasted, and an error banner over a type-ahead would be
          // louder than the fact deserves.
          if (!cancelled) setSearched({ key, rows: [] });
        })
        .finally(() => {
          if (!cancelled) setSearchingKey((current) => (current === key ? null : current));
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [jumpKind, key, searchers, trimmed, worthSearching]);

  const isSearching = searchingKey === key;

  return useMemo(() => {
    if (!kind) return { candidates: [], isSearching: false };

    // Results belong to the hole they were fetched for, and to no other.
    const found = searched?.key === key ? searched.rows : [];

    const fromTab: HoleCandidate[] =
      tabEntity && tabEntity.kind === kind
        ? [{ kind, id: tabEntity.id, label: tabEntity.label, source: 'tab' }]
        : [];

    const fromSnapshot: HoleCandidate[] = INDEXED.includes(kind)
      ? index.searchByName(kind as IndexedKind, trimmed).map((entity) => ({
          kind,
          id: entity.id,
          label: entity.name,
          secondary: entity.secondary,
          source: 'snapshot' as const,
        }))
      : [];

    // One row per id, keeping the cheapest source that offered it.
    const seen = new Set<string>();
    const candidates = [...fromTab, ...fromSnapshot, ...found].filter((candidate) => {
      if (seen.has(candidate.id)) return false;
      seen.add(candidate.id);
      return true;
    });

    return { candidates, isSearching };
  }, [index, isSearching, key, kind, searched, tabEntity, trimmed]);
}
