/**
 * @module sidepanel/components/apps/AppsToolbar
 * @description The Applications rung's search field and its filter disclosure,
 * side by side — the node the action strip renders in its `subRow`.
 *
 * The shape — `Input size="lg"` with a leading glyph, then a {@link FilterToggle}
 * — is the Groups and Rules rungs' search row, so three list rungs that filter
 * the same way do not read as three different controls. The status, group-push
 * and sort pills live in {@link sidepanel/components/apps/AppsFilterPanel},
 * disclosed below the band by this row's toggle; the count on the toggle is what
 * stays visible once that panel is closed.
 *
 * The search {@link Input} accepts a `/regex/` query, matched by `appFilters`.
 *
 * It states no counts: `AppsListPanel`'s `ListCountLine`, directly above the
 * rows, is the rung's one statement of how many matched and how many are ticked.
 * This row used to carry its own *Showing X of Y*, two inches from that line and
 * free to disagree with it.
 */
import React from 'react';
import { Input } from '../shared';
import FilterToggle from '../shared/FilterToggle';
import Icon from '../shared/Icon';

/** Props for {@link AppsToolbar}. */
export interface AppsToolbarProps {
  /** Current search text (`/pattern/flags` is treated as a regex). */
  searchQuery: string;
  /** Called with the new search text. */
  onSearchQueryChange: (value: string) => void;
  /** Whether the filter panel below the band is open. */
  filtersOpen: boolean;
  /** Toggles that panel. */
  onToggleFilters: () => void;
  /**
   * How many of the panel's axes are away from their default — the toggle's
   * badge, and the panel's only trace once it is closed.
   */
  activeFilterCount: number;
}

/**
 * Renders the Applications rung's search field beside its filter disclosure.
 *
 * Stateless by design — the tab shell owns the query and the panel's open state,
 * so the same values drive both this row and the filtered list.
 */
const AppsToolbar: React.FC<AppsToolbarProps> = ({
  searchQuery,
  onSearchQueryChange,
  filtersOpen,
  onToggleFilters,
  activeFilterCount,
}) => (
  <div className="flex gap-2">
    <div className="min-w-0 flex-1">
      <Input
        type="search"
        value={searchQuery}
        onChange={onSearchQueryChange}
        ariaLabel="Search applications"
        placeholder="Search applications…"
        size="lg"
        icon={<Icon type="search" size="md" />}
      />
    </div>
    <FilterToggle
      open={filtersOpen}
      activeCount={activeFilterCount}
      onToggle={onToggleFilters}
      size="lg"
    />
  </div>
);

export default AppsToolbar;
