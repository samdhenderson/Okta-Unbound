/**
 * @module sidepanel/components/RulesTab
 * @description Rules tab shell: browse, search, filter, and manage group rules.
 *
 * A thin coordinator that owns cross-cutting shell state (search/filter, panel
 * disclosure, error, TabState persistence, deep-link navigation) and composes the rule
 * hooks (`useRulesData` for load/cache, `useRuleLifecycle` for activate/deactivate,
 * `useRuleImpact` for the impact preview) with presentational subcomponents
 * (`RulesListActionBar`, `RulesSearchRow`, `RulesFilterPanel`, `RulesMetaRow`,
 * `RulesStatsGrid`, `RulesListPanel`) plus the `RuleImpactModal`. Deactivation is gated
 * behind that modal (Feature B).
 *
 * The strip is **first, and a direct child of the scrolling rung box**: a `sticky`
 * element only travels within its own parent's box, so nesting it one wrapper deeper
 * un-sticks it. Everything the strip discloses renders after it.
 *
 * The stats grid and the current-group relations section are panels behind the
 * strip's **More**, at most one open at a time. Each is rendered only while its own
 * verb still has an object, so a panel cannot be left open over a subject that has
 * gone.
 *
 * The stack holds two kinds of rung ({@link RulesViewEntry}): a rule's detail, and the
 * **Duplicates** rung that **View duplicates** pushes. A rule viewed from the
 * Duplicates rung is pushed over it, so back returns to the sets as they were left.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import RuleImpactModal from './RuleImpactModal';
import PageHeader from './shared/PageHeader';
import Breadcrumbs from './shared/Breadcrumbs';
import EntityIdentity from './shared/EntityIdentity';
import AlertMessage from './shared/AlertMessage';
import RulesMetaRow from './rules/RulesMetaRow';
import RulesStatsGrid from './rules/RulesStatsGrid';
import RulesFilterPanel, {
  countActiveRuleFilters,
  type RulesFilterType,
} from './rules/RulesFilterPanel';
import RulesSearchRow from './rules/RulesSearchRow';
import RulesListActionBar, { type RulesPanel } from './rules/RulesListActionBar';
import RuleDetailView from './rules/RuleDetailView';
import { ruleIdentity } from './rules/ruleIdentity';
import type { RulesListView } from '../listViewRequest';
import RulesListPanel from './rules/RulesListPanel';
import RuleDuplicatesView from './rules/RuleDuplicatesView';
import { duplicatesMeta } from './rules/ruleMergeCopy';
import CurrentGroupRuleRelations from './rules/CurrentGroupRuleRelations';
import type { FormattedRule, GroupRuleStatus } from '../../shared/types';
import { filterRules } from '../../shared/ruleUtils';
import { extractReferencedGroupIds } from '../../shared/rules/groupRuleIndex';
import { findDuplicateSets } from '../../shared/rules/duplicateSets';
import { sortRules, type RuleSortMode } from '../../shared/rules/similarity';
import { countCurrentGroupRuleRelations } from '../../shared/rules/currentGroupRelations';
import { useOktaApi } from '../hooks/useOktaApi';
import type { OperationResult } from '../hooks/useOktaApi/types';
import { useRuleImpact } from '../hooks/useRuleImpact';
import { useOwedLoad } from '../hooks/useOwedLoad';
import { useRefreshSubject } from '../hooks/useRefreshSubject';
import { useRulesData } from '../hooks/useRulesData';
import { useRuleLifecycle } from '../hooks/useRuleLifecycle';
import { useViewStack } from '../hooks/useViewStack';
import { useGroupNameResolver } from '../hooks/useGroupNameResolver';
import { useScrollPreservation } from '../hooks/useScrollPreservation';
import { useRungSelection } from '../selection/useRungSelection';
import type { RuleImpactInput } from '../hooks/useOktaApi/ruleImpact';
import { TabStateManager, saveRulesTabState } from '../../shared/tabState/tabStateManager';
import type { RulesTabState } from '../../shared/tabState/types';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('RulesTab');

/**
 * Does this rule assign users into the given group? Derived from the rule's own
 * target `groupIds` rather than its `affectsCurrentGroup` flag: the org-wide
 * rules payload is formatted without a current group, and persisted TabState
 * freezes whatever flag was current when it was written.
 */
const targetsGroup = (rule: FormattedRule, groupId?: string): boolean =>
  groupId ? rule.groupIds.includes(groupId) : false;

/** How a rule's row is labelled once it is in the selection basket. */
const ruleName = (rule: FormattedRule) => rule.name;

/**
 * One pushed rung of the Rules tab's stack: a rule's **detail**, or the
 * **Duplicates** rung. The house shape for a stack holding more than one kind of
 * entry (`UsersViewEntry`).
 */
export type RulesViewEntry =
  | {
      kind: 'rule';
      /** The rule as it was pushed. Re-resolved against the live list on render. */
      rule: FormattedRule;
    }
  | { kind: 'duplicates' };

/** Breadcrumb label for a pushed rung. */
const viewCrumbLabel = (entry: RulesViewEntry): string =>
  entry.kind === 'rule' ? entry.rule.name : 'Duplicates';

/** Stable key for a pushed rung. */
const viewCrumbKey = (entry: RulesViewEntry): string =>
  entry.kind === 'rule' ? `rule:${entry.rule.id}` : 'duplicates';

interface RulesTabProps {
  /** Chrome tab id of the connected Okta tab; required to fetch or mutate rules. */
  targetTabId?: number;
  /** Id of the currently detected group; enables the "Current Group" filter. */
  currentGroupId?: string;
  /** Okta org origin passed to each {@link RuleCard} for its "View in Okta" link. */
  oktaOrigin?: string | null;
  /** Rule id to open the detail rung for when navigated here from another tab. */
  selectedRuleId?: string | null;
  /** Called once the requested rule has been shown, so the parent can clear it. */
  onRuleSelected?: () => void;
  /** Deep-link to a group in the Groups tab (from a rule's target groups, B → A2). */
  onNavigateToGroup?: (groupId: string) => void;
  /**
   * Open the Export tab on the whole-org Group Rules descriptor. Absent → the strip
   * omits the verb entirely rather than shipping it disabled.
   */
  onExportRules?: () => void;
  /**
   * A pre-filtered view requested from another tab (the Home card's "N paused").
   * Applied once on arrival, then cleared via
   * {@link RulesTabProps.onListViewConsumed}.
   */
  listView?: RulesListView | null;
  /** Invoked once {@link RulesTabProps.listView} has been applied. */
  onListViewConsumed?: () => void;
  /**
   * Whether this is the selected top-level tab. The tab stays mounted while hidden, so
   * anything that means "on arrival" rather than "on mount" keys off this. Scroll is
   * not this component's concern — {@link sidepanel/components/TabPanel} preserves the
   * shared scroller's offset per tab. Defaults to `true`.
   */
  isActive?: boolean;
  /**
   * The app's one scroller, handed down so the list rung's offset can be captured before
   * a push and restored on pop. The detail rung is shorter than the list, so the shared
   * scroller clamps rather than remembering.
   */
  scrollRootRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Whether a rule with this status is actually maintaining its groups right now. A
 * `Record` over the whole status union, so a fourth Okta status is a compile error
 * here rather than a rule that quietly falls out of every chip.
 *
 * `INVALID` sits on the *not in force* side (D-085): the two chips partition the list
 * by one question — is this rule placing anyone? — and a rule Okta can no longer
 * evaluate answers no. It is not labelled a pause anywhere; the card carries
 * `ruleStatusBadge`'s `danger` **Broken** mark.
 */
const IN_FORCE: Record<GroupRuleStatus, boolean> = {
  ACTIVE: true,
  INACTIVE: false,
  INVALID: false,
};

const RulesTab: React.FC<RulesTabProps> = ({
  targetTabId,
  currentGroupId,
  oktaOrigin,
  selectedRuleId,
  onRuleSelected,
  onNavigateToGroup,
  onExportRules,
  listView,
  onListViewConsumed,
  isActive = true,
  scrollRootRef,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<RulesFilterType>('all');
  const [sortMode, setSortMode] = useState<RuleSortMode>('default');
  // Which analysis panel the strip has open, and whether the filter panel under the
  // search field is disclosed. Both are properties of the strip you are looking at
  // rather than of the rules, so neither is persisted into TabState.
  const [activePanel, setActivePanel] = useState<RulesPanel>('none');
  const [showFilters, setShowFilters] = useState(false);
  // The rule strip's disclosure tier, and its one armed confirm. Both are properties of
  // the strip you are looking at rather than of the rule, so they reset on a rung change
  // (see the adjust-during-render block below) and neither is persisted.
  const [tierOpen, setTierOpen] = useState(false);
  const [isConfirmingActivate, setIsConfirmingActivate] = useState(false);
  // Set once the mount-time persisted-state restore has run, so the deep-link
  // auto-load doesn't race a fetch ahead of the hydrate, and a scope request
  // applies *after* (and thus wins over) any restored filter.
  const [restoreAttempted, setRestoreAttempted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Local "scroll to this rule" focus (e.g. from the merge banner's View link),
  // combined with the cross-tab deep-link so both drive one highlight path.
  const [focusRuleId, setFocusRuleId] = useState<string | null>(null);
  const activeRuleId = selectedRuleId ?? focusRuleId;

  // Single error channel; '' clears it. Stable so the hooks below keep their
  // memoized identities (useOktaApi in particular memoizes on this callback).
  const handleError = useCallback((message: string) => setError(message || null), []);

  // Must be stable: useOktaApi memoizes its operations on this callback's identity.
  const handleResult = useCallback(({ message, type }: OperationResult) => {
    if (type === 'error') setError(message || null);
  }, []);

  // `oktaOrigin` lets `captureRuleImpact` read the org snapshot's rules instead of
  // re-paginating `/api/v1/groups/rules` (D-029a).
  const api = useOktaApi({
    targetTabId: targetTabId ?? null,
    oktaOrigin,
    onResult: handleResult,
  });
  const impact = useRuleImpact(api.captureRuleImpact);
  const data = useRulesData({ targetTabId, onError: handleError, oktaOrigin, isActive });
  const { rules, stats, loadRules } = data;
  // Backed by the shared selection basket rather than local state (`useGroupSelection`'s
  // reference conversion): a rule ticked here is the same basket entry as the same rule
  // ticked anywhere else in the panel. Resolved against the **full** `rules` list, never
  // `filteredRules`, so a pick survives a search or filter change.
  const { selectedIds: selectedRuleIds, toggleSelect: toggleRuleSelect } = useRungSelection(
    'rule',
    rules,
    ruleName,
  );
  const lifecycle = useRuleLifecycle({
    targetTabId,
    rules,
    reload: loadRules,
    onError: handleError,
  });
  // Sets of rules sharing a condition, mergeable or not. The list does not carry
  // `people.groups.include`, so these are candidates: a merge re-reads every member
  // raw and re-checks before it writes (`useRuleMerge`).
  const duplicateSets = React.useMemo(() => findDuplicateSets(rules), [rules]);

  // Restore persisted rules + UI state on mount.
  useEffect(() => {
    const loadPersistedState = async () => {
      try {
        const savedState = await TabStateManager.loadTabState<RulesTabState>('rules');
        if (savedState) {
          log.debug('Loaded persisted state from TabStateManager');
          data.hydrate({
            rules: savedState.cachedRules,
            stats: savedState.cachedStats,
            lastFetchTime: savedState.lastFetchTime,
          });
          if (savedState.searchQuery) setSearchQuery(savedState.searchQuery);
          if (savedState.activeFilter) setActiveFilter(savedState.activeFilter);
          if (savedState.sortMode) setSortMode(savedState.sortMode);
        }
      } catch (err) {
        log.error('Failed to load persisted state:', err);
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

  // A pre-filtered view requested from the Home card. It waits for the persisted-state
  // restore so it beats any filter the last session left behind, and clears the search
  // box: a stale query would silently subtract from the count the card just showed.
  const listViewHandledRef = useRef<RulesListView | null>(null);
  useEffect(() => {
    if (!listView) {
      listViewHandledRef.current = null;
      return;
    }
    if (!restoreAttempted || listViewHandledRef.current === listView) return;
    listViewHandledRef.current = listView;
    setSearchQuery('');
    setActiveFilter(listView);
    onListViewConsumed?.();
  }, [listView, restoreAttempted, onListViewConsumed]);

  // Persist rules + UI state whenever they change.
  useEffect(() => {
    if (rules.length > 0) {
      saveRulesTabState({
        cachedRules: rules,
        cachedStats: stats,
        lastFetchTime: data.lastFetchTime,
        searchQuery,
        activeFilter,
        sortMode,
      }).catch((err) => log.error('Failed to persist state:', err));
    }
  }, [rules, stats, data.lastFetchTime, searchQuery, activeFilter, sortMode]);

  /** Build the minimal rule shape the impact preview needs. */
  const toRuleImpactInput = (rule: FormattedRule): RuleImpactInput => ({
    id: rule.id,
    name: rule.name,
    groupIds: rule.groupIds,
    groupNames: rule.groupNames,
  });

  // `impact` itself is a fresh object every render (its hook returns a plain object
  // literal), so depending on it would defeat the point — only `impact.open` needs to
  // be stable, and it already is (memoised inside `useRuleImpact`).
  const handlePreviewImpact = useCallback(
    (rule: FormattedRule) => impact.open(toRuleImpactInput(rule), 'preview'),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see the note above.
    [impact.open],
  );

  /** Gate deactivation behind the impact preview; commit only after confirm. */
  const handleRequestDeactivate = useCallback(
    (ruleId: string) => {
      const rule = rules.find((r) => r.id === ruleId);
      if (rule) impact.open(toRuleImpactInput(rule), 'deactivate');
    },
    // Same as `handlePreviewImpact` above: `impact.open` is the only stable piece of
    // `impact` this callback needs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules, impact.open],
  );

  const handleConfirmDeactivate = () => {
    const ruleId = impact.rule?.id;
    impact.close();
    if (ruleId) void lifecycle.deactivateRule(ruleId);
  };

  // Activation is confirm-gated because it is asymmetric: Okta's rule engine only ever
  // adds, so activating writes memberships into every target group and pausing the rule
  // again removes none of them (D-052). Deactivation keeps `RuleImpactModal` as its
  // confirm — a dialog that names who is affected beats a sentence describing it.
  const handleConfirmActivate = () => {
    const ruleId = openRule?.id;
    setIsConfirmingActivate(false);
    if (ruleId) void lifecycle.activateRule(ruleId);
  };

  // Re-derive each rule's current-group relation before anything reads it: this tab is
  // the only place that knows the detected group, so it stamps the truth onto the rules
  // it hands down rather than trusting a flag baked at cache-write time.
  const scopedRules = React.useMemo(
    () =>
      rules.map((r) => {
        const affectsCurrentGroup = targetsGroup(r, currentGroupId);
        return Boolean(r.affectsCurrentGroup) === affectsCurrentGroup
          ? r
          : { ...r, affectsCurrentGroup };
      }),
    [rules, currentGroupId],
  );

  // Apply search, the active filter chip, then the chosen sort order (which can
  // pair up similar rules so near-duplicates sit next to each other for review).
  const filteredRules = React.useMemo(() => {
    let result = filterRules(scopedRules, searchQuery);
    switch (activeFilter) {
      case 'active':
        result = result.filter((r) => IN_FORCE[r.status]);
        break;
      // A rule that has stopped maintaining its groups. Nothing in Okta says when
      // it was paused or by whom, so the list is the finding.
      case 'paused':
        result = result.filter((r) => !IN_FORCE[r.status]);
        break;
      case 'conflicts':
        result = result.filter((r) => r.conflicts && r.conflicts.length > 0);
        break;
      case 'current-group':
        result = result.filter((r) => targetsGroup(r, currentGroupId));
        break;
    }
    return sortRules(result, sortMode);
  }, [scopedRules, searchQuery, activeFilter, sortMode, currentGroupId]);

  // The count on the strip's *This group* verb, computed by the same helper the panel
  // itself lists with, so the label can never promise more rows than the panel shows.
  const currentGroupRelationCount = React.useMemo(
    () => countCurrentGroupRuleRelations(rules, currentGroupId),
    [rules, currentGroupId],
  );

  // The rung stack. The list stays mounted and hidden behind a pushed rule: unmounting
  // it would throw away the reveal window, the filter state and the focus-restore
  // target, and "back" would return to a reset list.
  const ruleViewRef = useRef<HTMLDivElement>(null);
  const nav = useViewStack<RulesViewEntry>({
    rootLabel: 'Group Rules',
    getLabel: viewCrumbLabel,
    getKey: viewCrumbKey,
    viewRef: ruleViewRef,
  });
  const { push: pushView, pop: popRule, currentEntry } = nav;
  const pushRule = useCallback(
    (rule: FormattedRule) => pushView({ kind: 'rule', rule }),
    [pushView],
  );
  const onDuplicates = currentEntry?.kind === 'duplicates';
  // The Duplicates rung stays mounted (hidden) while a rule is pushed over it, so its
  // choices — the kept rule, a typed name, the merged sets — survive the round trip.
  const duplicatesInStack = nav.entries.some((entry) => entry.kind === 'duplicates');

  const captureListScroll = useScrollPreservation(scrollRootRef ?? ruleViewRef, nav.isRoot);

  // Re-resolve the pushed rule against the live list rather than the snapshot taken at
  // push time: a refresh, activate or merge replaces the objects in `rules`, and a rung
  // showing the pre-write copy would state the old status. Falls back to the pushed
  // entry so the rung survives a rule vanishing mid-read.
  const openRule =
    currentEntry?.kind === 'rule'
      ? (rules.find((r) => r.id === currentEntry.rule.id) ?? currentEntry.rule)
      : null;

  // Names the groups the open rule's condition points at — `isMemberOfGroup("00g…")`
  // is about a group nothing on this rung already holds the name of, so this is the one
  // condition surface that needs the resolver's fetch. Bounded to the rule on screen.
  const { resolveGroupName: resolveRuleGroupName, request: requestGroupNames } =
    useGroupNameResolver({ targetTabId, oktaOrigin, enabled: isActive });

  const referencedGroupIds = React.useMemo(
    () =>
      openRule
        ? [
            ...new Set(
              extractReferencedGroupIds(openRule.conditionExpression || openRule.condition),
            ),
          ]
        : [],
    [openRule],
  );

  useEffect(() => {
    if (referencedGroupIds.length > 0) requestGroupNames(referencedGroupIds);
  }, [referencedGroupIds, requestGroupNames]);

  // The header's identity, from a pure per-entity builder. Its presence is also what
  // every branch in the header below switches on — one test for "am I on the detail
  // rung", rather than four.
  const identity = openRule ? ruleIdentity(openRule) : null;

  // Collapse the strip's tier and disarm any confirm whenever the rung changes. Adjusted
  // during render rather than in an effect, so React re-renders immediately instead of
  // committing a frame with the previous rule's tier open over the new one's verbs.
  const [tierRung, setTierRung] = useState<string | null>(null);
  const openRuleKey = openRule?.id ?? null;
  if (tierRung !== openRuleKey) {
    setTierRung(openRuleKey);
    setTierOpen(false);
    setIsConfirmingActivate(false);
  }

  /** Push a rule's detail rung, remembering where the list was. */
  const handleOpenRule = useCallback(
    (ruleToOpen: FormattedRule) => {
      captureListScroll();
      pushRule(ruleToOpen);
    },
    [captureListScroll, pushRule],
  );

  /** Open a panel, or close it if it is already the open one. At most one at a time. */
  const togglePanel = useCallback(
    (panel: RulesPanel) => setActivePanel((prev) => (prev === panel ? 'none' : panel)),
    [],
  );

  /**
   * Load rules on demand from the empty-state prompt inside the list panel — the one
   * place an initial load lives. Stabilised so it does not hand `RuleCard`'s memoised
   * siblings a fresh function identity on every render (`D-046`).
   */
  const handleLoadFromEmptyState = useCallback(() => {
    loadRules(false);
  }, [loadRules]);

  /*
    The rung fetches when it is opened rather than waiting for a press. Tabs stay
    mounted, so a plain mount effect would fire while the reader is on Groups and fire
    nothing on the actual switch; `useOwedLoad` owes the load against `(tab, target)`,
    defers it while hidden, and pays it once on the first render where the tab is on
    screen. Snapshot-first, so a walked org makes the arrival free, and the empty
    state below keeps its own prompt so a failed fetch is not a dead end.

    Readiness carries three conditions beyond `isActive`: the persisted-state restore
    must have been attempted, the list must be empty, and no load may be in flight. The
    latch means a fetch that legitimately returns nothing does not retry in a loop.
  */
  useOwedLoad(
    targetTabId == null ? null : `rules:${targetTabId}`,
    isActive && restoreAttempted && rules.length === 0 && !data.isLoading,
    () => {
      void loadRules(false);
    },
  );

  // The rung's answer to the app-level refresh control. Forced, so the chrome control
  // means "again" rather than "serve me the cache I already have". Gated on `isActive`:
  // a hidden tab must not own the refresh.
  const reloadRules = useCallback(() => {
    void loadRules(true);
  }, [loadRules]);
  useRefreshSubject('the rules list', reloadRules, isActive);

  // After a write this panel made. Not forced: the write already invalidated the
  // org-rules source, so a plain read reflects it, and a forced one would turn a
  // snapshot-backed list into a walk of the whole org.
  const reloadAfterWrite = useCallback(() => {
    void loadRules(false);
  }, [loadRules]);

  // A requested rule — a cross-tab deep-link, or a "View" press inside an analysis
  // panel — opens its rung. The rung does not care what the list is filtered to, so no
  // filter clearing or scroll-to-row is needed to make the target reachable.
  useEffect(() => {
    if (!activeRuleId) return;
    const target = rules.find((r) => r.id === activeRuleId);
    if (!target) return; // not loaded yet; the loader effect above handles it
    if (openRule?.id === activeRuleId) return; // already showing it
    log.debug('Opening rule rung:', activeRuleId);
    captureListScroll();
    pushRule(target);
    onRuleSelected?.();
    setFocusRuleId(null);
  }, [activeRuleId, rules, openRule, captureListScroll, pushRule, onRuleSelected]);

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      {/* One `PageHeader` for both rungs, swapping its contents as a rule is pushed
          and popped — never a second header inside the detail view, and never a second
          identity card inside its body. No `actions` on either rung: the list's verbs
          live in the strip, and `ruleIdentity` emits no `link` because Okta has no
          per-rule route. */}
      <PageHeader
        title={identity ? identity.name : onDuplicates ? 'Duplicate rules' : 'Group Rules'}
        subtitle={
          identity
            ? undefined
            : onDuplicates
              ? // Counts of what is loaded; with nothing loaded there is nothing to count.
                duplicateSets.length > 0
                ? duplicatesMeta(duplicateSets)
                : undefined
              : 'Analyze group rules and detect potential conflicts'
        }
        onBack={nav.isRoot ? undefined : popRule}
        backLabel={
          nav.entries.length > 1 && nav.entries[nav.entries.length - 2].kind === 'duplicates'
            ? 'Back to duplicates'
            : 'Back to rules'
        }
        breadcrumbs={nav.isRoot ? undefined : <Breadcrumbs items={nav.trail} />}
        sticky={isActive}
        identityKey={identity?.key}
        identity={identity ? <EntityIdentity rows={identity.rows} /> : undefined}
        badge={
          identity
            ? identity.badge
            : stats.conflicts > 0
              ? { text: `${stats.conflicts} Conflicts`, variant: 'warning' }
              : undefined
        }
      />

      <div
        hidden={!nav.isRoot}
        className={`max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung) ${
          nav.transition === 'pop' ? 'animate-pop-in' : ''
        }`}
      >
        {/* First in the rung, and a direct child of it. `sticky` only travels inside
            its own parent's box, and the `.dock-sentinel` timeline hoists onto that same
            parent — nest this in a wrapper and the strip scrolls away. */}
        <RulesListActionBar
          search={
            rules.length > 0 ? (
              <RulesSearchRow
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                filtersOpen={showFilters}
                onToggleFilters={() => setShowFilters((prev) => !prev)}
                activeFilterCount={countActiveRuleFilters(activeFilter, sortMode)}
              />
            ) : undefined
          }
          hasRules={rules.length > 0}
          duplicateSetCount={duplicateSets.length}
          onViewDuplicates={() => {
            captureListScroll();
            pushView({ kind: 'duplicates' });
          }}
          hasCurrentGroup={Boolean(currentGroupId)}
          currentGroupRelationCount={currentGroupRelationCount}
          activePanel={activePanel}
          onTogglePanel={togglePanel}
          onExportRules={onExportRules}
        />

        {/* The toolbar zone: the disclosed filter panel and whichever analysis panel
            the strip has open. Each is gated on the same condition that puts its verb on
            the strip, so a panel can never outlive the control that closes it. */}
        {rules.length > 0 && showFilters && (
          <RulesFilterPanel
            activeFilter={activeFilter}
            onFilterChange={setActiveFilter}
            conflictsCount={stats.conflicts}
            showCurrentGroup={Boolean(currentGroupId)}
            sortMode={sortMode}
            onSortChange={setSortMode}
          />
        )}

        {activePanel === 'stats' && rules.length > 0 && <RulesStatsGrid stats={stats} />}

        {activePanel === 'currentGroup' && (
          <CurrentGroupRuleRelations
            rules={rules}
            currentGroupId={currentGroupId}
            onFocusRule={setFocusRuleId}
          />
        )}

        <RulesMetaRow apiCost={data.apiCost} />

        {error && (
          <AlertMessage
            message={{ text: error, type: 'danger' }}
            onDismiss={() => setError(null)}
          />
        )}

        {/* The activate/deactivate just performed was audited without an actor.
            Informational only — the rule change already happened. */}
        {lifecycle.actorNotice && (
          <AlertMessage message={lifecycle.actorNotice} onDismiss={lifecycle.dismissActorNotice} />
        )}

        <RulesListPanel
          isLoading={data.isLoading}
          hasRules={rules.length > 0}
          filteredRules={filteredRules}
          onLoad={handleLoadFromEmptyState}
          onOpenRule={handleOpenRule}
          selectedRuleId={activeRuleId}
          selectedRuleIds={selectedRuleIds}
          onToggleSelect={toggleRuleSelect}
        />
      </div>

      {/* The pushed rung, a **sibling** of the list rather than its replacement, which
          is what lets the list keep its scroll offset, filter and reveal window while
          this is on screen. `tabIndex={-1}` is the focus target `useViewStack` moves to
          when nothing inside is focusable. */}
      {/* The Duplicates rung: a sibling like the rule rung, hidden rather than unmounted
          while a member rule is pushed over it. Holds the focus target only while it is
          the rung on screen. */}
      {duplicatesInStack && (
        <div
          ref={onDuplicates ? ruleViewRef : undefined}
          tabIndex={-1}
          hidden={!onDuplicates}
          className={`max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) ${
            nav.transition === 'pop' ? 'animate-pop-in' : 'animate-push-in'
          }`}
        >
          <RuleDuplicatesView
            sets={duplicateSets}
            rules={rules}
            api={api}
            connected={targetTabId != null}
            oktaOrigin={oktaOrigin}
            resolveGroupName={resolveRuleGroupName}
            requestGroupNames={requestGroupNames}
            onViewRule={pushRule}
            onSettled={reloadAfterWrite}
          />
        </div>
      )}

      {openRule && (
        <div
          ref={ruleViewRef}
          tabIndex={-1}
          className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) animate-push-in"
        >
          <RuleDetailView
            // Keyed by rule, so a target-group draft never carries to the next rule.
            key={openRule.id}
            rule={openRule}
            oktaOrigin={oktaOrigin}
            onPreviewImpact={
              openRule.groupIds.length > 0 ? () => handlePreviewImpact(openRule) : undefined
            }
            tierOpen={tierOpen}
            onTierOpenChange={setTierOpen}
            isConfirmingActivate={isConfirmingActivate}
            onRequestActivate={() => setIsConfirmingActivate(true)}
            onCancelActivate={() => setIsConfirmingActivate(false)}
            onConfirmActivate={handleConfirmActivate}
            onRequestDeactivate={() => handleRequestDeactivate(openRule.id)}
            // A target-group write changes the rule, so the list re-reads; a rule the
            // edit left paused resumes through the same lifecycle write as Activate.
            onTargetsSaved={reloadAfterWrite}
            onResumeRule={(ruleId) => void lifecycle.activateRule(ruleId)}
            // The loaded rules are the move's destinations, filtered in memory.
            rules={rules}
            resolveGroupName={resolveRuleGroupName}
            targetTabId={targetTabId ?? null}
            isActive={isActive}
            sticky={isActive}
          />
        </div>
      )}

      <RuleImpactModal
        isOpen={impact.rule !== null}
        ruleName={impact.rule?.name ?? ''}
        mode={impact.mode}
        status={impact.status}
        summary={impact.summary}
        error={impact.error}
        progress={impact.progress}
        onClose={impact.close}
        onConfirmDeactivate={handleConfirmDeactivate}
        onNavigateToGroup={
          onNavigateToGroup
            ? (groupId) => {
                impact.close();
                onNavigateToGroup(groupId);
              }
            : undefined
        }
      />
    </div>
  );
};

export default RulesTab;
