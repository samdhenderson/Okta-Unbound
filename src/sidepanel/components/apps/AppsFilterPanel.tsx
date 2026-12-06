/**
 * @module sidepanel/components/apps/AppsFilterPanel
 * @description The Applications rung's disclosed filter panel: the status and group-push
 * buckets, and the list sort order.
 *
 * @remarks
 * - The other half of the rung's filtering is {@link sidepanel/components/apps/AppsToolbar},
 *   which docks inside the action strip's `subRow`. Everything here sits behind that row's
 *   `FilterToggle`, whose count is what stays visible once this panel closes.
 * - Buckets route through the shared {@link FilterPill} and the sort row through
 *   {@link SortPill}, in the same container recipe the Groups and Rules panels use, so the
 *   three rungs read as one pattern.
 * - Fully controlled: the tab shell owns every axis, so the same values drive both this panel
 *   and the filtered list.
 *
 * @see docs/component-primitives.md
 */
import React from 'react';
import { FilterPill, SortPill } from '../shared';
import {
  computeActiveAppFilterCount,
  type AppFilterState,
  type AppGroupsFilter,
  type AppSortField,
  type AppStatusFilter,
} from './appFilters';

/** The status buckets offered, in display order. */
const STATUS_OPTIONS: ReadonlyArray<{ value: AppStatusFilter; label: string }> = [
  { value: '', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

/**
 * The group-push buckets offered.
 *
 * "Pushes nothing" is scoped to apps with Group Push enabled on purpose; see
 * {@link AppGroupsFilter} for why a wider reading would be false.
 */
const GROUPS_OPTIONS: ReadonlyArray<{ value: AppGroupsFilter; label: string }> = [
  { value: '', label: 'All' },
  { value: 'no-groups', label: 'Pushes nothing' },
];

/** The sortable fields, in display order. */
const SORT_OPTIONS: ReadonlyArray<{ field: AppSortField; label: string }> = [
  { field: 'label', label: 'Name' },
  { field: 'status', label: 'Status' },
  { field: 'created', label: 'Created' },
];

/**
 * How many of this panel's axes the reader has moved off their default: the
 * number on the strip's {@link sidepanel/components/shared/FilterToggle} badge,
 * and the only statement of this panel's state once it is closed.
 *
 * One per axis, never one per pill: `Status: Inactive` is one filter, not three
 * buttons. A non-default sort counts too: a reader who left `Created, newest
 * first` on has a list whose order they cannot otherwise explain with the panel
 * shut. `label` ascending is the rung's default order.
 *
 * @param state - The rung's filter and sort state.
 * @returns The badge count, 0–3.
 */
export const countDisclosedAppAxes = (
  state: Pick<AppFilterState, 'statusFilter' | 'groupsFilter' | 'sortBy' | 'sortDesc'>,
): number =>
  computeActiveAppFilterCount(state) + (state.sortBy !== 'label' || state.sortDesc ? 1 : 0);

/** Props for {@link AppsFilterPanel}. */
export interface AppsFilterPanelProps {
  /** Selected status bucket (`''` = all). */
  statusFilter: AppStatusFilter;
  /** Called with the newly selected status bucket. */
  onStatusFilterChange: (value: AppStatusFilter) => void;
  /** Selected group-push bucket (`''` = all). */
  groupsFilter: AppGroupsFilter;
  /** Called with the newly selected group-push bucket. */
  onGroupsFilterChange: (value: AppGroupsFilter) => void;
  /** The active sort field. */
  sortBy: AppSortField;
  /** Whether the active sort is descending. */
  sortDesc: boolean;
  /** Select a sort field, or flip the direction when it is already active. */
  onToggleSort: (field: AppSortField) => void;
  /**
   * How many filter axes are away from their default bucket. Gates the
   * "Clear all" affordance: with nothing applied there is nothing to clear.
   * The sort order is not counted here: `onClearFilters` does not reset it.
   */
  activeFilterCount: number;
  /** Returns every filter axis, and the search query, to its default. */
  onClearFilters: () => void;
}

/**
 * Renders the Applications rung's status and group-push buckets and its sort
 * pills, with a "Clear all" link once at least one filter is applied.
 */
const AppsFilterPanel: React.FC<AppsFilterPanelProps> = ({
  statusFilter,
  onStatusFilterChange,
  groupsFilter,
  onGroupsFilterChange,
  sortBy,
  sortDesc,
  onToggleSort,
  activeFilterCount,
  onClearFilters,
}) => (
  <div className="animate-rise-in space-y-(--sp-field) rounded-md border border-neutral-200 bg-white p-(--sp-card)">
    {activeFilterCount > 0 && (
      <div className="flex justify-end">
        {/* §3 exception: chromeless text-link — no shared text-link primitive yet
            (the same call GroupFilterPanel's "Clear all" makes). */}
        <button
          type="button"
          onClick={onClearFilters}
          className="press text-xs text-primary-text hover:underline"
        >
          Clear all
        </button>
      </div>
    )}

    <div className="flex flex-wrap items-center gap-(--sp-field)">
      <div
        className="flex items-center gap-(--sp-inline)"
        role="group"
        aria-label="Filter by status"
      >
        <span className="text-xs font-medium text-neutral-600">Status</span>
        {STATUS_OPTIONS.map((option) => (
          <FilterPill
            key={option.value || 'all'}
            active={statusFilter === option.value}
            onClick={() => onStatusFilterChange(option.value)}
          >
            {option.label}
          </FilterPill>
        ))}
      </div>

      <div
        className="flex items-center gap-(--sp-inline)"
        role="group"
        aria-label="Filter by group push"
      >
        <span className="text-xs font-medium text-neutral-600">Group push</span>
        {GROUPS_OPTIONS.map((option) => (
          <FilterPill
            key={option.value || 'all'}
            active={groupsFilter === option.value}
            onClick={() => onGroupsFilterChange(option.value)}
          >
            {option.label}
          </FilterPill>
        ))}
      </div>

      <div
        className="flex items-center gap-(--sp-inline)"
        role="group"
        aria-label="Sort applications"
      >
        <span className="text-xs font-medium text-neutral-600">Sort</span>
        {SORT_OPTIONS.map((option) => (
          <SortPill
            key={option.field}
            field={option.field}
            label={option.label}
            activeField={sortBy}
            descending={sortDesc}
            onToggle={onToggleSort}
          />
        ))}
      </div>
    </div>
  </div>
);

export default AppsFilterPanel;
