/**
 * @module sidepanel/components/panelTop/useLaunchpadSearch
 * @description The launchpad's data half: the org search behind search mode,
 * shaped into the groups {@link module:sidepanel/components/panelTop/Launchpad}
 * renders.
 *
 * Three sources (`useOrgEntityIndex`, `useEntitySearchSources`,
 * `useJumpResolver`), with their cost gated on `enabled`: a closed menu issues
 * no search, and closing clears the resolver so a reopened menu starts clean.
 * The shell passes the menu's open state into `OrgEntityIndexContext`'s
 * `enabled` as well.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOktaApi } from '../../hooks/useOktaApi';
import { useEntitySearchSources, type SearchSourceNote } from '../../hooks/useEntitySearchSources';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import {
  JUMP_SEARCH_DEBOUNCE_MS,
  JUMP_SEARCH_MIN_CHARS,
  useJumpResolver,
  type JumpResult,
} from '../../hooks/useJumpResolver';
import type { ReadFailure } from '../../../shared/readFailure';
import { useEntityNavigation } from '../../contexts/NavigationContext';
import { useOrgEntityIndex } from '../../contexts/OrgEntityIndexContext';
import { navigationTarget } from '../home/jumpDestinations';
import { buildResultGroups, deriveSearchStatus, type SettledSearch } from './launchpadSearch';
import type {
  LaunchpadEntity,
  LaunchpadResultGroup,
  LaunchpadSearchStatus,
  LaunchpadVerb,
} from './launchpadModel';

/**
 * The kinds the launchpad searches — every kind the panel can open.
 * Module-level because `useEntitySearchSources` memoizes on this reference.
 */
const LAUNCHPAD_KINDS = ['group', 'app', 'rule', 'policy', 'user'] as const;

/** One empty row list, so the grouping memo is not invalidated by a fresh `[]`. */
const NO_ROWS: ReadonlyArray<JumpResult> = [];

/** One empty note list, so the result keeps its identity between renders. */
const NO_SOURCE_NOTES: ReadonlyArray<SearchSourceNote> = [];

/** Options for {@link useLaunchpadSearch}. */
export interface UseLaunchpadSearchOptions {
  /** Whether the menu is open. Gates every request this hook can cause. */
  enabled: boolean;
  /** The search box's value, from `useLaunchpad`. */
  query: string;
  /** Recently opened entities, current one excluded — shown when the box is cleared. */
  recents: ReadonlyArray<LaunchpadEntity>;
  /** Panel commands, which search also matches on label. */
  commands: ReadonlyArray<LaunchpadVerb>;
  /** Live Okta tab the background routes through. */
  targetTabId: number | null;
  /** Connected org origin. */
  oktaOrigin?: string | null;
}

/** What {@link useLaunchpadSearch} returns. */
export interface UseLaunchpadSearchResult {
  /** Result groups for search mode, in render order, empty groups omitted. */
  groups: LaunchpadResultGroup[];
  /** Where search stands. */
  status: LaunchpadSearchStatus;
  /** What failed, when `status` is `error`: a fixed sentence, never an error's message. */
  error: string | null;
  /** Why it failed, when `status` is `error`: the alert's reason line and its Retry gate. */
  failure: ReadFailure | null;
  /** Run the failed search or lookup again. */
  retry: () => void;
  /** Sources that were refused or failed, named once the search settles; else empty. */
  sourceNotes: ReadonlyArray<SearchSourceNote>;
  /** Shortest name query the org search acts on. */
  minChars: number;
  /** Resolve an Okta id in the box — Enter with nothing highlighted. */
  submitId: () => void;
  /** Open an entity in the panel. */
  openEntity: (entity: LaunchpadEntity) => void;
}

/**
 * Wire the launchpad's search to the org.
 *
 * @param options - See {@link UseLaunchpadSearchOptions}.
 * @returns See {@link UseLaunchpadSearchResult}.
 */
export function useLaunchpadSearch({
  enabled,
  query,
  recents,
  commands,
  targetTabId,
  oktaOrigin,
}: UseLaunchpadSearchOptions): UseLaunchpadSearchResult {
  const nav = useEntityNavigation();
  // No `onResult`/`onProgress`: the facade memoizes its operations on those
  // callbacks' identities, and this surface has nowhere to render either.
  const api = useOktaApi({ targetTabId, oktaOrigin: oktaOrigin ?? undefined });
  const index = useOrgEntityIndex();
  const { searchers, fetchers, sourceNotes } = useEntitySearchSources({
    api,
    index,
    kinds: LAUNCHPAD_KINDS,
    oktaOrigin,
  });
  const jump = useJumpResolver({ index, searchers, fetchers, enabled });
  const { setQuery, clear, submit, isIdQuery, mode, results } = jump;

  const trimmed = query.trim();
  // The same debounce the resolver runs its name search behind, so the needle a
  // settled answer belongs to is known here rather than guessed.
  const debounced = useDebouncedValue(trimmed, JUMP_SEARCH_DEBOUNCE_MS);

  useEffect(() => {
    if (enabled) setQuery(query);
    else clear();
  }, [enabled, query, setQuery, clear]);

  // Record which query an answer belongs to the render it lands. Adjusted during
  // render rather than in an effect, so no frame pairs new rows with an old needle.
  const [settled, setSettled] = useState<SettledSearch | null>(null);
  const [seen, setSeen] = useState({ mode, results });
  if (seen.mode !== mode || seen.results !== results) {
    setSeen({ mode, results });
    if (mode === 'results' || mode === 'error') {
      // An id is resolved on Enter from the box's text; a name search ran on the
      // debounced value.
      setSettled({ needle: isIdQuery ? trimmed : debounced, mode, results });
    } else if (mode === 'idle') {
      setSettled(null);
    }
  }

  const status = deriveSearchStatus({
    trimmed,
    isIdQuery,
    mode,
    settled,
    minChars: JUMP_SEARCH_MIN_CHARS,
  });

  // Rows from the last answer stay up while a refinement runs, so the list does
  // not empty mid-word; below the floor they go, as the resolver drops them.
  const rows =
    status === 'below-floor' || status === 'id-ready' ? NO_ROWS : (settled?.results ?? NO_ROWS);

  const groups = useMemo(
    () => buildResultGroups({ trimmed, results: rows, recents, commands }),
    [trimmed, rows, recents, commands],
  );

  // Only a settled answer can be missing a source, and only a note from that
  // answer's own query belongs beside it: an earlier search's refusal, or one that
  // landed after a newer query settled, describes rows that are not on screen.
  const settledNeedle = status === 'settled' ? (settled?.needle ?? null) : null;
  const settledNotes = useMemo(
    () =>
      settledNeedle === null
        ? NO_SOURCE_NOTES
        : sourceNotes.filter((note) => note.query === settledNeedle),
    [settledNeedle, sourceNotes],
  );

  const submitId = useCallback(() => {
    if (isIdQuery) submit();
  }, [isIdQuery, submit]);

  const openEntity = useCallback(
    (entity: LaunchpadEntity) => {
      nav.navigateTo({ type: navigationTarget(entity.kind), id: entity.id });
    },
    [nav],
  );

  return {
    groups,
    status,
    error: status === 'error' ? jump.error : null,
    failure: status === 'error' ? jump.failure : null,
    retry: jump.retry,
    sourceNotes: settledNotes,
    minChars: JUMP_SEARCH_MIN_CHARS,
    submitId,
    openEntity,
  };
}
