/**
 * @module sidepanel/hooks/useMemberFilters
 * @description The member explorer's facet-filter set, and every way it changes.
 *
 * A {@link MemberFilter} is a `(dimension, value, label)` triple and the set is
 * flat: `filterMembers` reads OR within a dimension and AND across dimensions
 * (per-factor MFA constraints excepted; see `memberAnalytics`). Every mutator is
 * a projection onto that flat set — toggle, clear one dimension, or set one
 * factor's `off | has | missing` mode, where `has:` and `missing:` are mutually
 * exclusive so setting one drops the other. The last-login filter is
 * single-choice: setting it replaces whatever last-login entry was there.
 *
 * {@link UseMemberFiltersOptions.pendingFilter} is the seam another pane uses to
 * apply a filter to the already-mounted explorer.
 *
 * No derivation lives here: filtering, sorting and the breakdowns stay in the
 * pure `memberAnalytics` helpers. The hook adds the two read-side projections
 * consumers would otherwise recompute — {@link MemberFiltersApi.valuesFor} and
 * {@link MemberFiltersApi.key}.
 */
import { useCallback, useMemo, useState } from 'react';
import {
  type BreakdownRow,
  type Dimension,
  type MemberFilter,
  SOURCE_DIMENSION,
  dimensionTitle,
} from '../components/members/memberAnalytics';
import {
  LAST_LOGIN_DIMENSION,
  type LastLoginFilter,
  encodeLastLoginFilter,
  lastLoginFilterLabel,
} from '../components/members/lastLoginFilter';

/**
 * Per-factor filter intent: unset, require-present, or require-absent. The hook
 * turns a mode into the `has:`/`missing:` values the analytics layer evaluates.
 */
export type FactorMode = 'off' | 'has' | 'missing';

/** Options for {@link useMemberFilters}. */
export interface UseMemberFiltersOptions {
  /**
   * A filter another surface is asking to have applied, or `null`/absent when
   * nobody is asking.
   *
   * **It is a request, not a value.** The hook applies it once, when the object
   * reference changes, and then forgets it: the reader may remove the chip it
   * produced, and the same object arriving again must not put it back. Applying
   * is idempotent — a filter already in the set is left alone, never toggled
   * off — because a jump means "show me this", never "flip this".
   */
  pendingFilter?: MemberFilter | null;
}

/** The filter set plus every mutation the explorer's controls perform on it. */
export interface MemberFiltersApi {
  /** The active facet filters, in the order they were applied. */
  filters: MemberFilter[];
  /** How many filters are applied — the count the Filters control badges. */
  activeCount: number;
  /**
   * Canonical values active for one dimension, for reflecting pressed states.
   * Memoised per call site by {@link MemberFiltersApi.filters}' identity.
   */
  valuesFor: (dimension: Dimension | null) => Set<string>;
  /** The active membership-source bucket keys. */
  sourceKeys: Set<string>;
  /**
   * A stable string identifying the current filter set — order-sensitive and
   * cheap to compare. The explorer folds it into the key that resets its paging
   * window during render.
   */
  key: string;
  /** Add a value to the set, or remove it if it is already there. */
  toggle: (dimension: Dimension, value: string, label: string) => void;
  /** Toggle a breakdown row, labelling the chip `<Dimension>: <value>`. */
  toggleRow: (dimension: Dimension, row: BreakdownRow) => void;
  /** Toggle a status value (`Status: <value>`). */
  toggleStatus: (row: BreakdownRow) => void;
  /** Drop every status filter — the status row's "All" pill. */
  clearStatus: () => void;
  /** Toggle a count-based MFA value (`none`, `multiple`), with its own label. */
  toggleMfaValue: (value: string, label: string) => void;
  /** Set one factor label's has/missing/off mode, replacing the other two. */
  setFactorMode: (label: string, mode: FactorMode) => void;
  /**
   * Set the last-login filter, replacing any existing one, or clear it with
   * `null`. One entry at most, so the badge counts it as one axis.
   */
  setLastLogin: (filter: LastLoginFilter | null) => void;
  /** Toggle one membership-source bucket (`Source: <label>`). */
  toggleSource: (key: string, label: string) => void;
  /** Drop every membership-source filter — the source row's "All" pill. */
  clearSource: () => void;
  /** Remove one filter, by identity — what a chip's remove control calls. */
  remove: (filter: MemberFilter) => void;
  /** Drop every filter in every dimension. */
  clearAll: () => void;
}

/**
 * Owns the member explorer's facet-filter set. Omit `options` entirely for the
 * plain uncontrolled explorer.
 *
 * @example
 * ```tsx
 * const memberFilters = useMemberFilters();
 * const shown = filterMembers(members, query, memberFilters.filters, mfaResults);
 * ```
 */
export function useMemberFilters(options: UseMemberFiltersOptions = {}): MemberFiltersApi {
  const { pendingFilter = null } = options;
  const [filters, setFilters] = useState<MemberFilter[]>([]);

  /*
    Applied during render, not in an effect, so the list never paints one frame
    unfiltered. `appliedRequest` starts as `null` rather than as `pendingFilter`
    so a request already present on the first render is honoured too.
  */
  const [appliedRequest, setAppliedRequest] = useState<MemberFilter | null>(null);
  if (pendingFilter && pendingFilter !== appliedRequest) {
    setAppliedRequest(pendingFilter);
    setFilters((prev) =>
      prev.some((f) => f.dimension === pendingFilter.dimension && f.value === pendingFilter.value)
        ? prev
        : [...prev, pendingFilter],
    );
  }

  const toggle = useCallback((dimension: Dimension, value: string, label: string) => {
    setFilters((prev) => {
      const existing = prev.find((f) => f.dimension === dimension && f.value === value);
      if (existing) return prev.filter((f) => f !== existing);
      return [...prev, { dimension, value, label }];
    });
  }, []);

  const toggleRow = useCallback(
    (dimension: Dimension, row: BreakdownRow) => {
      toggle(dimension, row.value, `${dimensionTitle(dimension)}: ${row.label}`);
    },
    [toggle],
  );

  const toggleStatus = useCallback(
    (row: BreakdownRow) => toggle('status', row.value, `Status: ${row.label}`),
    [toggle],
  );

  const clearStatus = useCallback(
    () => setFilters((prev) => prev.filter((f) => f.dimension !== 'status')),
    [],
  );

  const toggleMfaValue = useCallback(
    (value: string, label: string) => toggle('mfa', value, label),
    [toggle],
  );

  const setFactorMode = useCallback((label: string, mode: FactorMode) => {
    setFilters((prev) => {
      const without = prev.filter(
        (f) =>
          !(
            f.dimension === 'mfa' &&
            (f.value === `has:${label}` || f.value === `missing:${label}`)
          ),
      );
      if (mode === 'off') return without;
      const value = mode === 'has' ? `has:${label}` : `missing:${label}`;
      const chip = `${mode === 'has' ? 'Has' : 'Missing'} ${label}`;
      return [...without, { dimension: 'mfa', value, label: chip }];
    });
  }, []);

  const setLastLogin = useCallback((filter: LastLoginFilter | null) => {
    setFilters((prev) => {
      const without = prev.filter((f) => f.dimension !== LAST_LOGIN_DIMENSION);
      if (filter === null) return without;
      return [
        ...without,
        {
          dimension: LAST_LOGIN_DIMENSION,
          value: encodeLastLoginFilter(filter),
          label: lastLoginFilterLabel(filter),
        },
      ];
    });
  }, []);

  const toggleSource = useCallback(
    (key: string, label: string) => toggle(SOURCE_DIMENSION, key, `Source: ${label}`),
    [toggle],
  );

  const clearSource = useCallback(
    () => setFilters((prev) => prev.filter((f) => f.dimension !== SOURCE_DIMENSION)),
    [],
  );

  const remove = useCallback(
    (filter: MemberFilter) => setFilters((prev) => prev.filter((f) => f !== filter)),
    [],
  );

  const clearAll = useCallback(() => setFilters([]), []);

  const valuesFor = useCallback(
    (dimension: Dimension | null) =>
      new Set(filters.filter((f) => f.dimension === dimension).map((f) => f.value)),
    [filters],
  );

  const sourceKeys = useMemo(
    () => new Set(filters.filter((f) => f.dimension === SOURCE_DIMENSION).map((f) => f.value)),
    [filters],
  );

  const key = useMemo(() => filters.map((f) => `${f.dimension}:${f.value}`).join('|'), [filters]);

  return {
    filters,
    activeCount: filters.length,
    valuesFor,
    sourceKeys,
    key,
    toggle,
    toggleRow,
    toggleStatus,
    clearStatus,
    toggleMfaValue,
    setFactorMode,
    setLastLogin,
    toggleSource,
    clearSource,
    remove,
    clearAll,
  };
}
