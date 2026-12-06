/**
 * @module sidepanel/components/rules/RulesFilterPanel
 * @description The Rules rung's disclosed filter panel: the `Status` and `Show`
 * axes, which combine, and the list sort order.
 *
 * The other half of the rung's filtering is `RulesSearchRow`, which docks inside
 * the action strip's `subRow`; everything here sits behind that row's
 * `FilterToggle`, whose count is what stays visible once this panel closes.
 *
 * Axes route through the shared {@link FilterPill} and the sort row through
 * {@link SortPill}, in the same container recipe the Groups and Apps panels use,
 * so the three rungs read as one pattern (`docs/component-primitives.md`). The status
 * words are the row badge's — Active, Inactive, Broken (`docs/claims.md`).
 */
import React from 'react';
import { FilterPill, SortPill } from '../shared';
import { RULE_SORT_LABELS, type RuleSortMode } from '../../../shared/rules/similarity';
import { RULE_STATUS_OPTIONS, type RuleShowFilter, type RuleStatusFilter } from './ruleListFilters';

/** Order in which the sort options are offered. */
const SORT_OPTIONS: RuleSortMode[] = ['default', 'similarity', 'name'];

/** The three axes {@link countActiveRuleFilters} reads. */
export interface RuleFilterAxes {
  /** The `Status` axis. */
  statusFilter: RuleStatusFilter;
  /** The `Show` axis. */
  showFilter: RuleShowFilter;
  /** The sort order. */
  sortMode: RuleSortMode;
}

/**
 * How many axes the reader has moved off their default — the number on the
 * strip's {@link sidepanel/components/shared/FilterToggle} badge, and the only
 * statement of this panel's state once it is closed.
 *
 * One per axis, never one per pill. A non-default sort counts: `Group similar`
 * is the whole affordance for the fuzzy near-duplicate detector, and a reader
 * who left it on has a list whose order they cannot otherwise explain.
 *
 * @param axes - The panel's three axes.
 * @returns The badge count, 0–3.
 */
export const countActiveRuleFilters = ({
  statusFilter,
  showFilter,
  sortMode,
}: RuleFilterAxes): number =>
  (statusFilter !== 'all' ? 1 : 0) +
  (showFilter !== 'all' ? 1 : 0) +
  (sortMode !== 'default' ? 1 : 0);

/** Props for {@link RulesFilterPanel}. */
export interface RulesFilterPanelProps {
  /** The `Status` axis. */
  statusFilter: RuleStatusFilter;
  /** Called with the newly chosen status bucket. */
  onStatusFilterChange: (filter: RuleStatusFilter) => void;
  /** The `Show` axis. */
  showFilter: RuleShowFilter;
  /** Called with the newly chosen `Show` bucket. */
  onShowFilterChange: (filter: RuleShowFilter) => void;
  /** Conflict count shown on (and gating) the Conflicts pill. */
  conflictsCount: number;
  /** Whether to offer the "Current group" pill (a group is detected). */
  showCurrentGroup: boolean;
  /** Active list sort mode. */
  sortMode: RuleSortMode;
  /** Change the list sort mode. */
  onSortChange: (mode: RuleSortMode) => void;
}

/** Renders the Rules rung's two filter axes and its sort pills. */
const RulesFilterPanel: React.FC<RulesFilterPanelProps> = ({
  statusFilter,
  onStatusFilterChange,
  showFilter,
  onShowFilterChange,
  conflictsCount,
  showCurrentGroup,
  sortMode,
  onSortChange,
}) => (
  <div className="animate-rise-in space-y-(--sp-field) rounded-md border border-neutral-200 bg-white p-(--sp-card)">
    <div className="flex flex-wrap items-center gap-(--sp-field)">
      <div
        className="flex flex-wrap items-center gap-(--sp-inline)"
        role="group"
        aria-label="Filter by status"
      >
        <span className="text-xs font-medium text-neutral-600">Status</span>
        {RULE_STATUS_OPTIONS.map((option) => (
          <FilterPill
            key={option.value}
            active={statusFilter === option.value}
            onClick={() => onStatusFilterChange(option.value)}
          >
            {option.label}
          </FilterPill>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-(--sp-inline)" role="group" aria-label="Show">
        <span className="text-xs font-medium text-neutral-600">Show</span>
        <FilterPill active={showFilter === 'all'} onClick={() => onShowFilterChange('all')}>
          All
        </FilterPill>
        {/*
          Disabled rather than omitted, and it keeps its `(0)`. Unlike a
          selection-scoped verb, "how many rules conflict" is a finding about the
          loaded set, and zero is the good answer — worth stating rather than
          making the reader wonder whether the check ran.
        */}
        <FilterPill
          active={showFilter === 'conflicts'}
          onClick={() => onShowFilterChange('conflicts')}
          disabled={conflictsCount === 0}
        >
          Conflicts ({conflictsCount})
        </FilterPill>
        {showCurrentGroup && (
          <FilterPill
            active={showFilter === 'current-group'}
            onClick={() => onShowFilterChange('current-group')}
          >
            Current group
          </FilterPill>
        )}
      </div>

      <div
        className="flex flex-wrap items-center gap-(--sp-inline)"
        role="group"
        aria-label="Sort rules"
      >
        <span className="text-xs font-medium text-neutral-600">Sort</span>
        {SORT_OPTIONS.map((mode) => (
          <SortPill
            key={mode}
            field={mode}
            label={RULE_SORT_LABELS[mode]}
            activeField={sortMode}
            // Only Name has a direction, and it is always A to Z. The other two
            // are orders with no direction, so no caret claims one.
            descending={mode === 'name' ? false : undefined}
            onToggle={onSortChange}
          />
        ))}
      </div>
    </div>
  </div>
);

export default RulesFilterPanel;
