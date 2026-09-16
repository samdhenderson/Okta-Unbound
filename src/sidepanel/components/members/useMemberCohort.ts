/**
 * @module sidepanel/components/members/useMemberCohort
 * @description Which members survive the explorer's search and facets — the one
 * question two surfaces now have to agree on.
 *
 * `MemberExplorer` used to own this outright, which was correct while it was the
 * only thing that needed the answer. The group detail rung's action strip now
 * offers a verb scoped to exactly this set, and a strip cannot read state held
 * inside the pane below it. So the derivation moves here and the owner decides
 * where it lives: uncontrolled (the explorer instantiates its own) or lifted
 * (the rung instantiates one and hands it down).
 *
 * **Everything here decides *which members*; nothing here decides how they
 * look.** The paging window, the drawer's open state, the attribute reveal and
 * the basket ticks stay in the explorer — a second surface has no reason to know
 * any of them, and lifting them would make the rung re-render on a scroll.
 *
 * Derived during render, never published from an effect. An effect that lifts a
 * derived value is a frame stale by construction, and the strip would quote a
 * count for a filter the reader had already changed — the confidently-wrong
 * claim `docs/claims.md` forbids. The explorer's own paging reset already works
 * this way ({@link MemberCohort.resetKey}).
 */
import { useCallback, useMemo, useState } from 'react';
import type { MemberMfaResult, OktaUser } from '../../../shared/types';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useMemberFilters, type MemberFiltersApi } from '../../hooks/useMemberFilters';
import type { MemberSourceContext } from './memberSourceContext';
import { type MemberFilter, type SortField, filterMembers, sortMembers } from './memberAnalytics';

/** How long a keystroke waits before it re-filters the roster. */
const QUERY_DEBOUNCE_MS = 200;

/**
 * Shared empty result, so a disabled instance returns a referentially stable
 * array rather than a fresh one per render.
 */
const NO_MEMBERS: OktaUser[] = [];

/** Options for {@link useMemberCohort}. */
export interface UseMemberCohortOptions {
  /**
   * The group's full roster. `null` before the gated member read has run, which
   * is not the same fact as an empty group and must not derive as one.
   */
  members: OktaUser[] | null;
  /** Per-member MFA scan results; both `filterMembers` and `sortMembers` read them. */
  mfaResults: Map<string, MemberMfaResult> | null;
  /**
   * Per-member membership source. Absent ⇒ the source dimension cannot be
   * evaluated, so a source filter matches nothing rather than everything.
   */
  memberSource?: MemberSourceContext;
  /** A one-shot filter request from a neighbouring pane. See {@link useMemberFilters}. */
  pendingFilter?: MemberFilter | null;
  /**
   * Whether this instance is the authoritative one. Defaults to `true`.
   *
   * `false` short-circuits every derivation to the shared empty array — the
   * inert half of a controlled/uncontrolled pair, never a second opinion about
   * the same roster. The explorer holds one of these so that a caller-supplied
   * cohort does not leave it calling a hook conditionally.
   */
  enabled?: boolean;
}

/** The filtered cohort, and every control that narrows it. */
export interface MemberCohort {
  /** The live search box value, per keystroke. */
  query: string;
  setQuery: (value: string) => void;
  /** The debounced value the derivation actually ran against. */
  debouncedQuery: string;
  /** The facet filter set and its mutators. */
  filters: MemberFiltersApi;
  sortBy: SortField;
  sortDesc: boolean;
  /** Sort by a field, or flip the direction when it is already the field. */
  toggleSort: (field: SortField) => void;
  /** Survivors of the search and the facets, in roster order. */
  filtered: OktaUser[];
  /**
   * {@link MemberCohort.filtered} in the reader's chosen order.
   *
   * **The cohort every verb means.** Narrowing the list is how the reader says
   * who they mean, so this — not the full roster — is what Select-all ticks and
   * what a filter-scoped verb writes to.
   */
  sorted: OktaUser[];
  /**
   * Order-sensitive identity of the current result set. Cheap to compare, and
   * the explorer folds it into the key that resets its paging window during
   * render.
   */
  resetKey: string;
}

/**
 * Own the member explorer's search, facets and sort, and derive the cohort they
 * select.
 *
 * @param options - The roster and the reads the facets evaluate against.
 * @returns The controls and the derived cohort.
 *
 * @example
 * ```tsx
 * // The rung owns it, so its action strip can see what the reader narrowed to.
 * const cohort = useMemberCohort({ members, mfaResults, memberSource });
 * <MemberExplorer members={members} cohort={cohort} … />
 * ```
 */
export function useMemberCohort(options: UseMemberCohortOptions): MemberCohort {
  const { members, mfaResults, memberSource, pendingFilter, enabled = true } = options;

  const [query, setQuery] = useState('');
  const filters = useMemberFilters({ pendingFilter });
  const [sortBy, setSortBy] = useState<SortField>('name');
  const [sortDesc, setSortDesc] = useState(false);

  // Debounced so filtering runs at most a few times per second, rather than once
  // per keystroke over a roster that may hold thousands of rows.
  const debouncedQuery = useDebouncedValue(query, QUERY_DEBOUNCE_MS);

  /*
    Resolve the meter's aggregated tail. `memberSourceIndex` assigns nobody to
    `otherRules` because which rules fold into it depends on how many segments
    the meter drew — presentation, not a fact about a member. So the `rule:<id>`
    buckets the segments did not name are unioned here.
  */
  const sourceBuckets = useMemo(() => {
    if (!memberSource) return null;
    const named = new Set(memberSource.segments.map((segment) => segment.key));
    const merged = new Map<string, ReadonlySet<string>>(memberSource.index.userIdsByBucket);
    const tail = new Set<string>();
    for (const [key, userIds] of memberSource.index.userIdsByBucket) {
      if (key.startsWith('rule:') && !named.has(key)) {
        for (const userId of userIds) tail.add(userId);
      }
    }
    if (tail.size > 0) merged.set('otherRules', tail);
    return merged;
  }, [memberSource]);

  const activeFilters = filters.filters;

  const filtered = useMemo(
    () =>
      enabled && members
        ? filterMembers(members, debouncedQuery, activeFilters, mfaResults, sourceBuckets)
        : NO_MEMBERS,
    [enabled, members, debouncedQuery, activeFilters, mfaResults, sourceBuckets],
  );

  const sorted = useMemo(
    () => (enabled ? sortMembers(filtered, sortBy, sortDesc, mfaResults) : NO_MEMBERS),
    [enabled, filtered, sortBy, sortDesc, mfaResults],
  );

  const toggleSort = useCallback((field: SortField) => {
    setSortBy((prevField) => {
      if (prevField === field) {
        setSortDesc((descending) => !descending);
        return prevField;
      }
      setSortDesc(false);
      return field;
    });
  }, []);

  // `members.length` rather than the array identity: a re-read that returns the
  // same roster should not throw away the reader's scroll position.
  const resetKey = `${debouncedQuery}__${filters.key}__${members?.length ?? 0}__${sortBy}__${sortDesc}`;

  return {
    query,
    setQuery,
    debouncedQuery,
    filters,
    sortBy,
    sortDesc,
    toggleSort,
    filtered,
    sorted,
    resetKey,
  };
}
