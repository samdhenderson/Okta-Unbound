/**
 * @module sidepanel/components/groupsTab/GroupsTabSearchRow
 * @description The Groups tab's search field and its filter toggle.
 * @see docs/state-management.md
 */
import React from 'react';
import FilterToggle from '../shared/FilterToggle';
import GroupSearchBar from '../groups/GroupSearchBar';
import { countDisclosedGroupAxes } from '../groups/groupFilters';
import type { useGroupFilters } from '../../hooks/useGroupFilters';

interface GroupsTabSearchRowProps {
  searchMode: 'live' | 'cached';
  liveSearchQuery: string;
  onLiveSearchQueryChange: (query: string) => void;
  isLiveSearching: boolean;
  filters: ReturnType<typeof useGroupFilters>;
  showFilters: boolean;
  onToggleFilters: () => void;
}

// The search field and its filter toggle, built once because they render in two
// places: inside the strip's `subRow` in cached mode, and on their own in live
// mode, where there is no selection and so no strip to sit in.
const GroupsTabSearchRow: React.FC<GroupsTabSearchRowProps> = ({
  searchMode,
  liveSearchQuery,
  onLiveSearchQueryChange,
  isLiveSearching,
  filters,
  showFilters,
  onToggleFilters,
}) => (
  <div className="flex gap-2">
    <GroupSearchBar
      searchMode={searchMode}
      liveSearchQuery={liveSearchQuery}
      onLiveSearchQueryChange={onLiveSearchQueryChange}
      searchQuery={filters.searchQuery}
      onSearchQueryChange={filters.setSearchQuery}
      isLiveSearching={isLiveSearching}
    />

    {searchMode === 'cached' && (
      <FilterToggle
        open={showFilters}
        // Counts the sort too, as Apps and Rules do (`docs/component-primitives.md`).
        activeCount={countDisclosedGroupAxes(filters)}
        onToggle={onToggleFilters}
        size="lg"
      />
    )}
  </div>
);

export default GroupsTabSearchRow;
