/**
 * @module sidepanel/hooks/useJumpResolver
 * @description The Home tab's jump bar: resolves an Okta id, or searches names
 * and emails.
 *
 * A well-formed id takes a different path from a name, and the two cost
 * differently:
 *
 * | Input | Before Enter | On Enter |
 * | --- | --- | --- |
 * | A well-formed id | nothing | one local lookup; a request only on a miss |
 * | 3+ characters of a name | one debounced search | re-runs it immediately |
 * | 0–2 characters | nothing | nothing |
 *
 * An id issues nothing while it is typed because every intermediate prefix of an
 * id matches nothing. Groups, rules and apps resolve from the local org snapshot
 * at zero requests; users are not stored there, so a user id always costs one, and
 * {@link JumpResolution.cost} reports what actually happened.
 *
 * A name search queries exactly the kinds this build can navigate to
 * (`NavigationContext.canNavigateTo`), so no result row can do nothing when
 * pressed. A pasted id is always resolved, reachable or not — an unreachable one
 * still gets an "Open in Okta" route.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { oktaIdKind, type OktaIdKind } from '../../shared/utils/oktaId';
import { useDebouncedValue } from './useDebouncedValue';
import { createLogger } from '../../shared/utils/logger';
import { readFailureOf, readFailureOfStatus, type ReadFailure } from '../../shared/readFailure';
import { EntityReadError } from '../entityFacts/entityFacts';
import type { OrgEntityIndex } from './useOrgEntityIndex';

const log = createLogger('useJumpResolver');

/**
 * Shortest query that may reach Okta. Three, not the Users tab's two: this bar
 * fans out over several endpoints at once, so a two-character query is more
 * expensive here and matches too much of the org to be an answer.
 */
export const JUMP_SEARCH_MIN_CHARS = 3;

/**
 * How long typing must pause before a search is issued: 600ms, the same window the
 * Users tab uses. This bar fans out over several endpoints per settle and replaces
 * the whole result list, so a window short enough to fit between two keystrokes
 * re-resolves the list under the reader mid-word. Enter bypasses it.
 */
export const JUMP_SEARCH_DEBOUNCE_MS = 600;

/**
 * A kind this surface can search for by name. Wider than {@link OktaIdKind}
 * because searchable is not identifiable: a policy id cannot be classified (its
 * prefixes collide with other objects), but a policy name is searchable. The search
 * half is keyed on this union, the id-resolution half on `OktaIdKind`.
 */
export type JumpKind = OktaIdKind | 'policy';

/** What the jump bar is currently doing. */
export type JumpMode = 'idle' | 'searching' | 'resolving' | 'results' | 'error';

/** One row in the jump bar's result list. */
export interface JumpResult {
  /** Which kind of entity, deciding the glyph and the destination tab. */
  kind: JumpKind;
  /** The Okta id, and the row's React key. */
  id: string;
  /** Primary line. */
  name: string;
  /** Secondary line — a status, a description, a login. */
  secondary?: string;
  /**
   * An app row's Okta `name` — the app type key, not the display {@link name}.
   * Present only on `kind: 'app'` rows, and only when the source reported one. The
   * Admin Console route is `/admin/app/{appName}/instance/{id}`, so when this is
   * absent that link is withheld.
   */
  appName?: string;
}

/** How an id resolution was paid for, so the footnote can say so honestly. */
export interface JumpResolution {
  /** Requests actually issued: `0` from the local snapshot, `1` from Okta. */
  cost: 0 | 1;
}

/** What {@link useJumpResolver} exposes. */
export interface UseJumpResolverResult {
  /** The raw input value. */
  query: string;
  /** Controlled setter for the input. */
  setQuery: (value: string) => void;
  /** Current state of the bar. */
  mode: JumpMode;
  /** Rows to render; empty unless `mode === 'results'`. */
  results: JumpResult[];
  /**
   * A fixed sentence naming what failed, or `null`. Never an error's message,
   * which can carry Okta's own text.
   */
  error: string | null;
  /** Why it failed, as a reason code, or `null`. What a surface renders beside `error`. */
  failure: ReadFailure | null;
  /** Run the last search or resolve again (a failure's Retry). */
  retry: () => void;
  /**
   * Whether the current input is a well-formed id. The UI uses this to explain
   * that Enter will resolve it, and to suppress the "no results" state for an
   * id that has not been submitted yet.
   */
  isIdQuery: boolean;
  /** How the last id resolution was paid for, or `null` if none has run. */
  resolution: JumpResolution | null;
  /** Resolve an id, or run the name search immediately. Bound to Enter. */
  submit: () => void;
  /** Reset to the resting state. */
  clear: () => void;
}

/** Options for {@link useJumpResolver}. */
export interface UseJumpResolverOptions {
  /**
   * Local org snapshot index — the zero-request half of resolution.
   *
   * Like `fetchers`, read only from `submit`, so it needs no memoization.
   */
  index: OrgEntityIndex;
  /**
   * Search one kind by name. Omit a kind to exclude it from the fan-out.
   *
   * Must be referentially stable (`useMemo`): the debounced search effect depends
   * on it, so a fresh object literal per render re-issues the search per render.
   */
  searchers: Partial<Record<JumpKind, (query: string) => Promise<JumpResult[]>>>;
  /**
   * Fetch one entity by id from Okta, for a local miss.
   *
   * Needs no stability guarantee — it is only ever reached from `submit`, an
   * event handler, so its identity churning between renders costs nothing.
   */
  fetchers: Partial<Record<OktaIdKind, (id: string) => Promise<JumpResult | null>>>;
  /**
   * Whether the tab hosting this bar is on screen. A hidden tab issues no search;
   * typing is still recorded, so returning to the tab keeps the query.
   */
  enabled?: boolean;
}

/** What failed, when every search leg did. A fixed sentence: never an error's message. */
const SEARCH_FAILED_TEXT = 'The search did not finish.';
/** What failed, when an id lookup did. */
const RESOLVE_FAILED_TEXT = 'That id did not resolve.';

/**
 * The reason code for a failed jump. A pin read throws `EntityReadError`, whose
 * `reason` and `status` are the evidence; anything else goes through
 * `readFailureOf`.
 */
function jumpFailureOf(err: unknown): ReadFailure {
  if (err instanceof EntityReadError) {
    if (err.reason === 'session-expired') return { code: 'session-expired' };
    if (err.reason === 'unreadable') return { code: 'unreadable' };
    return err.status === undefined ? { code: 'unreported' } : readFailureOfStatus(err.status);
  }
  return readFailureOf(err);
}

/**
 * Drive the Home tab's jump bar.
 *
 * @param options - See {@link UseJumpResolverOptions}.
 * @returns See {@link UseJumpResolverResult}.
 */
export function useJumpResolver({
  index,
  searchers,
  fetchers,
  enabled = true,
}: UseJumpResolverOptions): UseJumpResolverResult {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<JumpMode>('idle');
  const [results, setResults] = useState<JumpResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<ReadFailure | null>(null);
  const [resolution, setResolution] = useState<JumpResolution | null>(null);

  const trimmed = query.trim();
  const idKind = useMemo(() => oktaIdKind(trimmed), [trimmed]);
  const isIdQuery = idKind !== null;

  const debounced = useDebouncedValue(trimmed, JUMP_SEARCH_DEBOUNCE_MS);

  // Guards every async settle against a newer query having started. Without it a
  // slow search for "eng" can land after a fast one for "engineering" and
  // replace the better answer with the worse one.
  const runIdRef = useRef(0);

  const runSearch = useCallback(
    async (needle: string) => {
      const runId = ++runIdRef.current;
      setMode('searching');
      setError(null);
      setFailure(null);
      setResolution(null);

      // Only the kinds the caller supplied a searcher for — which is how the
      // fan-out stays tied to what this build can actually navigate to.
      const kinds = Object.keys(searchers) as JumpKind[];
      const settled = await Promise.allSettled(
        // One search per kind, a fixed handful, each already scheduled by its searcher.
        // eslint-disable-next-line no-restricted-syntax
        kinds.map((kind) => searchers[kind]?.(needle) ?? Promise.resolve([])),
      );
      if (runId !== runIdRef.current) return;

      const rows: JumpResult[] = [];
      let failures = 0;
      let firstFailure: unknown = null;
      for (const outcome of settled) {
        if (outcome.status === 'fulfilled') rows.push(...outcome.value);
        else {
          if (failures === 0) firstFailure = outcome.reason;
          failures += 1;
        }
      }

      if (failures === kinds.length && kinds.length > 0) {
        // Every leg failed: there is no partial answer to show, so say so rather
        // than rendering an empty list that reads as "nothing matched".
        log.error('Jump search failed on every kind', { code: 'jump_search_failed' });
        setResults([]);
        setError(SEARCH_FAILED_TEXT);
        setFailure(jumpFailureOf(firstFailure));
        setMode('error');
        return;
      }

      setResults(rows);
      setMode('results');
    },
    [searchers],
  );

  const runResolve = useCallback(
    async (kind: OktaIdKind, id: string) => {
      const runId = ++runIdRef.current;
      setMode('resolving');
      setError(null);
      setFailure(null);

      const local = index.lookup(kind, id);
      if (local.status === 'hit') {
        if (runId !== runIdRef.current) return;
        // The whole point of the snapshot: an exact answer, no request.
        setResults([local.entity]);
        setResolution({ cost: 0 });
        setMode('results');
        return;
      }

      if (local.status === 'miss') {
        // Authoritative absence — the collection's last walk finished and this id
        // is not in it. Spending a request to be told the same thing is waste.
        if (runId !== runIdRef.current) return;
        setResults([]);
        setResolution({ cost: 0 });
        setMode('results');
        return;
      }

      // 'unknown': the snapshot cannot deny this id exists, so ask Okta.
      const fetcher = fetchers[kind];
      if (!fetcher) {
        if (runId !== runIdRef.current) return;
        setResults([]);
        setResolution({ cost: 0 });
        setMode('results');
        return;
      }

      try {
        const found = await fetcher(id);
        if (runId !== runIdRef.current) return;
        setResults(found ? [found] : []);
        setResolution({ cost: 1 });
        setMode('results');
      } catch (err) {
        if (runId !== runIdRef.current) return;
        // Identifiers and outcomes only — never the entity name or a response body.
        log.error('Jump resolve failed', { code: 'jump_resolve_failed', kind });
        setResults([]);
        setResolution({ cost: 1 });
        setError(RESOLVE_FAILED_TEXT);
        setFailure(jumpFailureOf(err));
        setMode('error');
      }
    },
    [index, fetchers],
  );

  // The debounced name search. Does nothing for an id: every intermediate prefix
  // of an id matches nothing, so searching one returns an empty list per
  // keystroke.
  useEffect(() => {
    if (!enabled) return;
    if (oktaIdKind(debounced) !== null) return;
    if (debounced.length < JUMP_SEARCH_MIN_CHARS) {
      // Back below the floor: drop stale rows rather than leaving a longer
      // query's results under a shorter one. Bumping the run id cancels any
      // search still in flight for the longer query.
      runIdRef.current += 1;
      setResults([]);
      setResolution(null);
      setError(null);
      setFailure(null);
      setMode('idle');
      return;
    }
    void runSearch(debounced);
  }, [debounced, enabled, runSearch]);

  const submit = useCallback(() => {
    if (!enabled) return;
    if (idKind) {
      void runResolve(idKind, trimmed);
      return;
    }
    if (trimmed.length >= JUMP_SEARCH_MIN_CHARS) void runSearch(trimmed);
  }, [enabled, idKind, trimmed, runResolve, runSearch]);

  const clear = useCallback(() => {
    runIdRef.current += 1;
    setQuery('');
    setResults([]);
    setError(null);
    setFailure(null);
    setResolution(null);
    setMode('idle');
  }, []);

  const retry = submit;

  return {
    query,
    setQuery,
    mode,
    results,
    error,
    failure,
    retry,
    isIdQuery,
    resolution,
    submit,
    clear,
  };
}
