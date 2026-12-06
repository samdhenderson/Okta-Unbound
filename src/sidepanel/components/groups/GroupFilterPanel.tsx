/**
 * @module sidepanel/components/groups/GroupFilterPanel
 * @description Expandable cached-mode filter and sort panel for the groups list.
 *
 * @remarks
 * - A controlled component: all filter and sort state lives in the parent hook and is passed
 *   down with its setters. `filterAndSortGroups` applies the axes.
 * - The pills and the applied-filter chips render from the same option lists in
 *   `groupFilters`, so a chip says what its pill said (`Type: Okta`, `Size: 1-50`,
 *   `Push: Not pushed`) and never the stored value.
 *
 * @see docs/component-primitives.md
 */
import React from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { FilterPill, SortPill } from '../shared';
import Icon from '../shared/Icon';
import {
  GROUP_PUSH_OPTIONS,
  GROUP_RULE_OPTIONS,
  GROUP_SIZE_OPTIONS,
  GROUP_TYPE_OPTIONS,
  groupFilterChips,
  type GroupChipAxis,
  type PushFilter,
  type RuleFilter,
  type SortField,
} from './groupFilters';

interface GroupFilterPanelProps {
  /** Number of active filters (drives the active-chips row). */
  activeFilterCount: number;
  /** Selected group-type filter (`''` = all). */
  typeFilter: string;
  setTypeFilter: (value: string) => void;
  /** Selected member-count bucket (`''` = all). */
  sizeFilter: string;
  setSizeFilter: (value: string) => void;
  /** Push-status filter. */
  pushFilter: PushFilter;
  setPushFilter: (value: PushFilter) => void;
  /** Rule-attribution filter. */
  ruleFilter: RuleFilter;
  setRuleFilter: (value: RuleFilter) => void;
  /** Set of push-target app ids to filter by (empty = all). */
  pushAppFilter: Set<string>;
  setPushAppFilter: Dispatch<SetStateAction<Set<string>>>;
  /** Push-target apps available as filter chips. */
  availablePushApps: { id: string; name: string }[];
  /** Active sort field. */
  sortBy: SortField;
  /** Whether the active sort is descending. */
  sortDesc: boolean;
  /** Toggles the sort field (or flips direction if already active). */
  toggleSort: (field: SortField) => void;
  /** Resets all filters (and the search query). */
  clearFilters: () => void;
}

/**
 * The expandable filter panel: active-filter chips, the type/size/push/rule grid,
 * the push-target-app row, and the sort row. Filters route through the shared
 * `FilterPill` and sorts through `SortPill`. Two controls stay raw as documented
 * exceptions: the "Clear all" text-link and the chip's close button.
 */
const GroupFilterPanel: React.FC<GroupFilterPanelProps> = ({
  activeFilterCount,
  typeFilter,
  setTypeFilter,
  sizeFilter,
  setSizeFilter,
  pushFilter,
  setPushFilter,
  ruleFilter,
  setRuleFilter,
  pushAppFilter,
  setPushAppFilter,
  availablePushApps,
  sortBy,
  sortDesc,
  toggleSort,
  clearFilters,
}) => {
  const clearAxis: Record<GroupChipAxis, () => void> = {
    type: () => setTypeFilter(''),
    size: () => setSizeFilter(''),
    push: () => setPushFilter(''),
    rule: () => setRuleFilter(''),
    pushApps: () => setPushAppFilter(new Set()),
  };
  const chips = groupFilterChips(
    { typeFilter, sizeFilter, pushFilter, pushAppFilter, ruleFilter },
    availablePushApps,
  );
  return (
    <div className="p-(--sp-card) bg-white rounded-md border border-neutral-200 space-y-(--sp-field) animate-rise-in">
      {/* Active Filters Chips */}
      {activeFilterCount > 0 && (
        <div className="flex flex-wrap items-center gap-(--sp-inline)">
          <span className="text-xs font-medium text-neutral-500">Active:</span>
          {chips.map((chip) => (
            <FilterChip key={chip.axis} label={chip.label} onRemove={clearAxis[chip.axis]} />
          ))}
          {/* §3 exception: chromeless text-link — no shared text-link primitive. */}
          <button
            type="button"
            onClick={clearFilters}
            className="press text-xs text-primary-text hover:underline ml-1"
          >
            Clear all
          </button>
        </div>
      )}

      {/* Filter Grid */}
      <div className="grid grid-cols-2 gap-(--sp-field)">
        {/* Type Filter */}
        <div>
          <label className="block text-xs font-medium text-neutral-600 mb-1.5">Group Type</label>
          <div className="flex flex-wrap gap-(--sp-inline)">
            {GROUP_TYPE_OPTIONS.map((opt) => (
              <FilterPill
                key={opt.value}
                active={typeFilter === opt.value}
                onClick={() => setTypeFilter(opt.value)}
              >
                {opt.label}
              </FilterPill>
            ))}
          </div>
        </div>

        {/* Size Filter */}
        <div>
          <label className="block text-xs font-medium text-neutral-600 mb-1.5">Group Size</label>
          <div className="flex flex-wrap gap-(--sp-inline)">
            {GROUP_SIZE_OPTIONS.map((opt) => (
              <FilterPill
                key={opt.value}
                active={sizeFilter === opt.value}
                onClick={() => setSizeFilter(opt.value)}
              >
                {opt.label}
              </FilterPill>
            ))}
          </div>
        </div>

        {/* Rule Filter */}
        <div>
          <label className="block text-xs font-medium text-neutral-600 mb-1.5">Rules</label>
          <div className="flex flex-wrap gap-(--sp-inline)">
            {GROUP_RULE_OPTIONS.map((opt) => (
              <FilterPill
                key={opt.value}
                active={ruleFilter === opt.value}
                onClick={() => setRuleFilter(opt.value)}
              >
                {opt.label}
              </FilterPill>
            ))}
          </div>
        </div>

        {/* Push Status Filter */}
        <div>
          <label className="block text-xs font-medium text-neutral-600 mb-1.5">Push Status</label>
          <div className="flex flex-wrap gap-(--sp-inline)">
            {GROUP_PUSH_OPTIONS.map((opt) => (
              <FilterPill
                key={opt.value}
                active={pushFilter === opt.value}
                onClick={() => setPushFilter(opt.value)}
              >
                {opt.label}
              </FilterPill>
            ))}
          </div>
        </div>
      </div>

      {/* Push Target App Filter */}
      {availablePushApps.length > 0 && (
        <div>
          <label className="block text-xs font-medium text-neutral-600 mb-1.5">
            Push Target App
          </label>
          <div className="flex flex-wrap gap-(--sp-inline)">
            <FilterPill
              active={pushAppFilter.size === 0}
              onClick={() => setPushAppFilter(new Set())}
            >
              All
            </FilterPill>
            {availablePushApps.map((app) => (
              <FilterPill
                key={app.id}
                active={pushAppFilter.has(app.id)}
                onClick={() => {
                  setPushAppFilter((prev) => {
                    const next = new Set(prev);
                    if (next.has(app.id)) next.delete(app.id);
                    else next.add(app.id);
                    return next;
                  });
                }}
              >
                {app.name}
              </FilterPill>
            ))}
          </div>
        </div>
      )}

      {/* Sort Controls */}
      <div>
        <label className="block text-xs font-medium text-neutral-600 mb-1.5">Sort by</label>
        <div className="flex flex-wrap gap-(--sp-inline)">
          {[
            { value: 'name' as SortField, label: 'Name' },
            { value: 'memberCount' as SortField, label: 'Size' },
            { value: 'lastUpdated' as SortField, label: 'Profile Updated' },
            { value: 'lastMembershipUpdated' as SortField, label: 'Membership Changed' },
          ].map((opt) => (
            <SortPill
              key={opt.value}
              field={opt.value}
              label={opt.label}
              activeField={sortBy}
              descending={sortDesc}
              onToggle={toggleSort}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

/**
 * Small chip for showing an active filter, with a remove button. A documented
 * shared-component exception: no matching `x` glyph in the Icon registry, and
 * `IconButton` is `rounded-md` where this chip is `rounded-full`.
 */
const FilterChip: React.FC<{ label: string; onRemove: () => void }> = ({ label, onRemove }) => (
  <span className="inline-flex items-center gap-1 px-2 py-1 bg-primary-light text-primary-text rounded-full text-xs font-medium border border-primary-highlight">
    {label}
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Remove ${label}`}
      className="press p-0.5 hover:bg-primary-highlight rounded-full"
    >
      <Icon type="close" size="xs" />
    </button>
  </span>
);

export default GroupFilterPanel;
