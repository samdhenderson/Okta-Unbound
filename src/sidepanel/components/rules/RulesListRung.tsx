/**
 * @module sidepanel/components/rules/RulesListRung
 * @description The Rules tab's root rung: the list strip, what it discloses, the
 * error and actor notices, and the rule list itself.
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
 * Stays mounted and `hidden` behind a pushed rung, so its disclosure, selection and
 * filter state survive the round trip.
 */
import React, { useCallback, useState } from 'react';
import type { ReadFailure } from '../../../shared/readFailure';
import { type AlertMessageData } from '../shared/AlertMessage';
import RulesAlerts from './RulesAlerts';
import RulesMetaRow from './RulesMetaRow';
import RulesStatsGrid from './RulesStatsGrid';
import RulesFilterPanel, { countActiveRuleFilters } from './RulesFilterPanel';
import RulesSearchRow from './RulesSearchRow';
import RulesListActionBar, { type RulesPanel } from './RulesListActionBar';
import RulesListPanel from './RulesListPanel';
import CurrentGroupRuleRelations from './CurrentGroupRuleRelations';
import type { FormattedRule, RuleStats } from '../../../shared/types';
import { countCurrentGroupRuleRelations } from '../../../shared/rules/currentGroupRelations';
import { useRungSelection } from '../../selection/useRungSelection';
import type { ViewStackTransition } from '../../hooks/useViewStack';
import type { RulesListState } from './useRulesListState';

/** How a rule's row is labelled once it is in the selection basket. */
const ruleName = (rule: FormattedRule) => rule.name;

/** Props for {@link RulesListRung}. */
interface RulesListRungProps {
  /** Whether a rung is pushed over the list, which hides it without unmounting it. */
  hidden: boolean;
  /** Direction of the stack's last navigation, for the return animation. */
  transition: ViewStackTransition;
  /** Every loaded rule. */
  rules: FormattedRule[];
  /** The loaded rules' counts. */
  stats: RuleStats;
  /** Search, filter and sort, and the list they produce. */
  listState: RulesListState;
  /** API requests the last load cost, or `null` when it is not known. */
  apiCost: number | null;
  /** Whether a rules load is in flight. */
  isLoading: boolean;
  /** Load rules from the empty-state prompt. */
  onLoad: () => void;
  /** How many duplicate sets the loaded rules hold. */
  duplicateSetCount: number;
  /** Push the Duplicates rung. */
  onViewDuplicates: () => void;
  /** Push the condition builder on a new rule. Omitted, the strip offers no verb for it. */
  onNewRule?: () => void;
  /** Id of the currently detected group. */
  currentGroupId?: string;
  /** Open the Export tab on the Group Rules descriptor; absent omits the verb. */
  onExportRules?: () => void;
  /** Push a rule's detail rung. */
  onOpenRule: (rule: FormattedRule) => void;
  /** Ask for a rule to be opened from an analysis panel. */
  onFocusRule: (ruleId: string | null) => void;
  /** The requested rule, highlighted in the list. */
  activeRuleId: string | null;
  /** The tab's error banner text, or `null`. */
  error: string | null;
  /** Dismiss the error banner. */
  onDismissError: () => void;
  /** Why the rules load failed, as a reason code, or `null`. */
  loadFailure?: ReadFailure | null;
  /** Load the rules again: the failed load's Retry. */
  onRetryLoad?: () => void;
  /** The last lifecycle write's missing-actor notice, or `null`. */
  actorNotice: AlertMessageData | null;
  /** Dismiss the actor notice. */
  onDismissActorNotice: () => void;
}

/**
 * The Rules list rung.
 *
 * @param props - See {@link RulesListRungProps}.
 */
const RulesListRung: React.FC<RulesListRungProps> = ({
  hidden,
  transition,
  rules,
  stats,
  listState,
  apiCost,
  isLoading,
  onLoad,
  duplicateSetCount,
  onViewDuplicates,
  onNewRule,
  currentGroupId,
  onExportRules,
  onOpenRule,
  onFocusRule,
  activeRuleId,
  error,
  onDismissError,
  loadFailure,
  onRetryLoad,
  actorNotice,
  onDismissActorNotice,
}) => {
  const {
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    showFilter,
    setShowFilter,
    sortMode,
    setSortMode,
  } = listState;
  // Which analysis panel the strip has open, and whether the filter panel under the
  // search field is disclosed. Both are properties of the strip you are looking at
  // rather than of the rules, so neither is persisted into TabState.
  const [activePanel, setActivePanel] = useState<RulesPanel>('none');
  const [showFilters, setShowFilters] = useState(false);

  // Backed by the shared selection basket rather than local state (`useGroupSelection`'s
  // reference conversion): a rule ticked here is the same basket entry as the same rule
  // ticked anywhere else in the panel. Resolved against the **full** `rules` list, never
  // `filteredRules`, so a pick survives a search or filter change.
  const { selectedIds: selectedRuleIds, toggleSelect: toggleRuleSelect } = useRungSelection(
    'rule',
    rules,
    ruleName,
  );

  // The count on the strip's *This group* verb, computed by the same helper the panel
  // itself lists with, so the label can never promise more rows than the panel shows.
  const currentGroupRelationCount = React.useMemo(
    () => countCurrentGroupRuleRelations(rules, currentGroupId),
    [rules, currentGroupId],
  );

  /** Open a panel, or close it if it is already the open one. At most one at a time. */
  const togglePanel = useCallback(
    (panel: RulesPanel) => setActivePanel((prev) => (prev === panel ? 'none' : panel)),
    [],
  );

  return (
    <div
      hidden={hidden}
      className={`max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung) ${
        transition === 'pop' ? 'animate-pop-in' : ''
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
              activeFilterCount={countActiveRuleFilters({ statusFilter, showFilter, sortMode })}
            />
          ) : undefined
        }
        hasRules={rules.length > 0}
        duplicateSetCount={duplicateSetCount}
        onViewDuplicates={onViewDuplicates}
        onNewRule={onNewRule}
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
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          showFilter={showFilter}
          onShowFilterChange={setShowFilter}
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
          onFocusRule={onFocusRule}
        />
      )}

      <RulesMetaRow apiCost={apiCost} />

      <RulesAlerts
        error={error}
        onDismissError={onDismissError}
        loadFailure={loadFailure}
        onRetryLoad={onRetryLoad}
        actorNotice={actorNotice}
        onDismissActorNotice={onDismissActorNotice}
      />

      <RulesListPanel
        isLoading={isLoading}
        hasRules={rules.length > 0}
        filteredRules={listState.filteredRules}
        totalCount={rules.length}
        onLoad={onLoad}
        onOpenRule={onOpenRule}
        selectedRuleId={activeRuleId}
        selectedRuleIds={selectedRuleIds}
        onToggleSelect={toggleRuleSelect}
      />
    </div>
  );
};

export default RulesListRung;
