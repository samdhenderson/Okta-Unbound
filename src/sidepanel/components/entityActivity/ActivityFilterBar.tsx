/**
 * @module sidepanel/components/entityActivity/ActivityFilterBar
 * @description An Activity pane's filter bar: the search field, the range, the Filters toggle
 * and the view pills (one sticky band), then the facet panel and the chips under it.
 *
 * @remarks
 * - The sticky band is two rows. It publishes its height as `--filter-bar-h`, so the day
 *   headers dock under it. The panel and the chips scroll with the list.
 * - Search is client-side over the events read; the field's text is held by the caller and
 *   committed to the filters after a pause (`useActivityFilters`).
 * - The row wraps: on a narrow panel the leading view select, the range and Filters drop to a
 *   second line before the search field gets narrower than 120px.
 *
 * @see docs/activity.md
 */
import React, { useId, useRef, useState } from 'react';
import { FilterToggle, IconButton, Input, Select } from '../shared';
import Icon from '../shared/Icon';
import { usePublishedHeight } from '../../hooks/usePublishedHeight';
import {
  activeFilterCount,
  NO_FILTERS,
  type ActivityFilters,
  type FacetKey,
} from '../../activity/activityFilterModel';
import type { Facet } from '../../activity/activityFacets';
import {
  ACTIVITY_PRESETS,
  ACTIVITY_PRESET_LABELS,
  type ActivityRangePreset,
} from '../../activity/activityWindow';
import { toggleFacet, type LabelOf } from './activityFilterEdits';
import ActivityFilterChips from './ActivityFilterChips';
import FacetPanel from './FacetPanel';
import ViewPills, { type ViewPillsProps } from './ViewPills';

/** Props for {@link ActivityFilterBar}. */
export interface ActivityFilterBarProps {
  filters: ActivityFilters;
  onChange: (filters: ActivityFilters) => void;
  /** What the search field shows. */
  searchText: string;
  onSearchText: (text: string) => void;
  /** The range in force; omitted where the window is set elsewhere. */
  preset?: ActivityRangePreset;
  onPresetChange?: (preset: ActivityRangePreset) => void;
  /** Something to the left of the search field. */
  leading?: React.ReactNode;
  facets: readonly Facet[];
  labelOf: LabelOf;
  views: ViewPillsProps;
  searchRef: React.RefObject<HTMLInputElement | null>;
  /** Why the kind was picked out of the read here, for the kind chip's `title`. */
  kindTitle?: string | null;
}

/** The bar, the panel and the chips. */
const ActivityFilterBar: React.FC<ActivityFilterBarProps> = ({
  filters,
  onChange,
  searchText,
  onSearchText,
  preset,
  onPresetChange,
  leading,
  facets,
  labelOf,
  views,
  searchRef,
  kindTitle = null,
}) => {
  const [panelOpen, setPanelOpen] = useState(false);
  const panelId = useId();
  const bandRef = useRef<HTMLDivElement>(null);
  usePublishedHeight(bandRef, '--filter-bar-h', {
    scopeSelector: '[data-header-scope]',
    shared: true,
  });
  const onToggle = (key: FacetKey, value: string, side: 'include' | 'exclude') =>
    onChange(toggleFacet(filters, key, value, side));

  return (
    <>
      <div
        ref={bandRef}
        className="sticky top-[calc(var(--header-h,0px)+var(--strip-h,0px))] z-20 border-b border-neutral-200 bg-white px-(--sp-row-x) pt-(--sp-inline)"
      >
        <div className="flex flex-wrap items-center gap-x-(--sp-inline) gap-y-1">
          {leading && <div className="shrink-0">{leading}</div>}
          <div className="min-w-30 flex-1">
            <Input
              size="sm"
              fullWidth
              type="search"
              ariaLabel="Search events"
              placeholder="Search events"
              value={searchText}
              onChange={onSearchText}
              inputRef={searchRef}
              icon={<Icon type="search" size="sm" />}
              trailingInteractive
              trailing={
                searchText ? (
                  <IconButton
                    label="Clear search"
                    variant="subtle"
                    size="sm"
                    onClick={() => onSearchText('')}
                  >
                    <Icon type="close" size="sm" />
                  </IconButton>
                ) : undefined
              }
            />
          </div>
          {preset && onPresetChange && (
            <div className="shrink-0">
              <Select
                size="sm"
                ariaLabel="Time range"
                value={preset}
                onChange={(value) => onPresetChange(value as ActivityRangePreset)}
                options={ACTIVITY_PRESETS.map((value) => ({
                  value,
                  label: ACTIVITY_PRESET_LABELS[value],
                }))}
              />
            </div>
          )}
          <FilterToggle
            open={panelOpen}
            activeCount={activeFilterCount(filters)}
            onToggle={() => setPanelOpen((value) => !value)}
            controls={panelId}
          />
        </div>
        <ViewPills {...views} />
      </div>
      {panelOpen && (
        <FacetPanel id={panelId} facets={facets} filters={filters} onToggle={onToggle} />
      )}
      <ActivityFilterChips
        filters={filters}
        labelOf={labelOf}
        onChange={onChange}
        onClear={() => {
          onChange(NO_FILTERS);
          onSearchText('');
        }}
        kindTitle={kindTitle}
      />
    </>
  );
};

export default ActivityFilterBar;
