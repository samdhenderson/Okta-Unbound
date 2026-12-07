/**
 * @module sidepanel/components/rules/useRulesListState
 * @description The Rules list rung's view state (search, the two filter axes, sort) and its
 * TabState round trip: restore on mount, persist on change, and the visit mark on every
 * arrival.
 *
 * @remarks
 * - Also derives the list the rung renders: each rule's current-group relation is
 *   re-stamped from its own target `groupIds`, then search, the two axes and the sort apply
 *   in that order.
 */
import { useEffect, useMemo, useState } from 'react';
import type { FormattedRule, RuleStats } from '../../../shared/types';
import {
  restoreRuleFilters,
  ruleMatchesStatus,
  type RuleShowFilter,
  type RuleStatusFilter,
} from './ruleListFilters';
import { filterRules } from '../../../shared/ruleUtils';
import { sortRules, type RuleSortMode } from '../../../shared/rules/similarity';
import type { RulesDataSnapshot } from '../../hooks/useRulesData';
import { TabStateManager, saveRulesTabState } from '../../../shared/tabState/tabStateManager';
import type { RulesTabState } from '../../../shared/tabState/types';
import { createLogger } from '../../../shared/utils/logger';

const log = createLogger('RulesTab');

/**
 * Does this rule assign users into the given group? Derived from the rule's own
 * target `groupIds` rather than its `affectsCurrentGroup` flag: the org-wide
 * rules payload is formatted without a current group, and persisted TabState
 * freezes whatever flag was current when it was written.
 */
const targetsGroup = (rule: FormattedRule, groupId?: string): boolean =>
  groupId ? rule.groupIds.includes(groupId) : false;

/** Options for {@link useRulesListState}. */
interface UseRulesListStateOptions {
  /** Every loaded rule. */
  rules: FormattedRule[];
  /** The loaded rules' counts, persisted alongside them. */
  stats: RuleStats;
  /** When the loaded rules were fetched, persisted alongside them. */
  lastFetchTime: string | null;
  /** Restore a persisted rules payload into the data hook. */
  hydrate: (snapshot: RulesDataSnapshot) => void;
  /** Id of the currently detected group; scopes the "Current Group" chip. */
  currentGroupId?: string;
  /** Whether the tab is on screen; every arrival records a visit. */
  isActive: boolean;
}

/** What {@link useRulesListState} returns. */
export interface RulesListState {
  /** The search field's text. */
  searchQuery: string;
  /** Set the search field's text. */
  setSearchQuery: (query: string) => void;
  /** The `Status` axis. */
  statusFilter: RuleStatusFilter;
  /** Set the `Status` axis. */
  setStatusFilter: (filter: RuleStatusFilter) => void;
  /** The `Show` axis. */
  showFilter: RuleShowFilter;
  /** Set the `Show` axis. */
  setShowFilter: (filter: RuleShowFilter) => void;
  /** The chosen sort order. */
  sortMode: RuleSortMode;
  /** Set the sort order. */
  setSortMode: (mode: RuleSortMode) => void;
  /**
   * Set once the mount-time persisted-state restore has run, so the deep-link
   * auto-load doesn't race a fetch ahead of the hydrate.
   */
  restoreAttempted: boolean;
  /** The list the rung renders: scoped, searched, filtered and sorted. */
  filteredRules: FormattedRule[];
}

/**
 * Hold the Rules list's view state and keep it in TabState.
 *
 * @param options - See {@link UseRulesListStateOptions}.
 */
export function useRulesListState({
  rules,
  stats,
  lastFetchTime,
  hydrate,
  currentGroupId,
  isActive,
}: UseRulesListStateOptions): RulesListState {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RuleStatusFilter>('all');
  const [showFilter, setShowFilter] = useState<RuleShowFilter>('all');
  const [sortMode, setSortMode] = useState<RuleSortMode>('default');
  // Set once the mount-time persisted-state restore has run, so the deep-link
  // auto-load doesn't race a fetch ahead of the hydrate, and a scope request
  // applies *after* (and thus wins over) any restored filter.
  const [restoreAttempted, setRestoreAttempted] = useState(false);

  // Restore persisted rules + UI state on mount.
  useEffect(() => {
    const loadPersistedState = async () => {
      try {
        const savedState = await TabStateManager.loadTabState<RulesTabState>('rules');
        if (savedState) {
          log.debug('Loaded persisted state from TabStateManager');
          hydrate({
            rules: savedState.cachedRules,
            stats: savedState.cachedStats,
            lastFetchTime: savedState.lastFetchTime,
          });
          if (savedState.searchQuery) setSearchQuery(savedState.searchQuery);
          const restored = restoreRuleFilters(savedState);
          setStatusFilter(restored.statusFilter);
          setShowFilter(restored.showFilter);
          if (savedState.sortMode) setSortMode(savedState.sortMode);
        }
      } catch {
        // Throws: a TabStateManager read (chrome.storage.session); no Okta text. Fixed string only.
        log.error('Failed to load persisted state');
      } finally {
        setRestoreAttempted(true);
      }
    };

    loadPersistedState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Record the visit on every arrival, not just the first: the tab is mounted once and
  // then hidden/shown, so a mount-only call would see only the first visit.
  useEffect(() => {
    if (isActive) void TabStateManager.markTabVisited('rules');
  }, [isActive]);

  // Persist rules + UI state whenever they change.
  useEffect(() => {
    if (rules.length > 0) {
      // Throws: a TabStateManager write (chrome.storage.session); no Okta text. Fixed string only.
      saveRulesTabState({
        cachedRules: rules,
        cachedStats: stats,
        lastFetchTime,
        searchQuery,
        statusFilter,
        showFilter,
        sortMode,
      }).catch(() => log.error('Failed to persist state'));
    }
  }, [rules, stats, lastFetchTime, searchQuery, statusFilter, showFilter, sortMode]);

  // Re-derive each rule's current-group relation before anything reads it: this tab is
  // the only place that knows the detected group, so it stamps the truth onto the rules
  // it hands down rather than trusting a flag baked at cache-write time.
  const scopedRules = useMemo(
    () =>
      rules.map((r) => {
        const affectsCurrentGroup = targetsGroup(r, currentGroupId);
        return Boolean(r.affectsCurrentGroup) === affectsCurrentGroup
          ? r
          : { ...r, affectsCurrentGroup };
      }),
    [rules, currentGroupId],
  );

  // Apply search, then both axes — they combine — then the chosen sort order (which
  // can pair up similar rules so near-duplicates sit next to each other for review).
  const filteredRules = useMemo(() => {
    let result = filterRules(scopedRules, searchQuery).filter((r) =>
      ruleMatchesStatus(r, statusFilter),
    );
    switch (showFilter) {
      case 'conflicts':
        result = result.filter((r) => r.conflicts && r.conflicts.length > 0);
        break;
      case 'current-group':
        result = result.filter((r) => targetsGroup(r, currentGroupId));
        break;
    }
    return sortRules(result, sortMode);
  }, [scopedRules, searchQuery, statusFilter, showFilter, sortMode, currentGroupId]);

  return {
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    showFilter,
    setShowFilter,
    sortMode,
    setSortMode,
    restoreAttempted,
    filteredRules,
  };
}
