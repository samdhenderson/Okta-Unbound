/**
 * @module sidepanel/components/apps/AppsListPanel
 * @description The scrollable Applications list plus its empty states.
 *
 * Renders one {@link AppListItem} per filtered app inside a shared
 * {@link ScrollableList}, staggered in via `.rise-in-stagger`, and picks between
 * the "nothing loaded" and "nothing matches" empty states — the same split
 * `GroupsListPanel` makes.
 *
 * The row shape is known before the inventory resolves, so loading shows a row
 * `Skeleton` rather than a spinner; its `label` renders as visually-hidden text
 * in a `role="status"` node, so the message is still announced.
 *
 * A Select-all/Deselect-all control line sits above the list, drawn only once
 * there is a list to act on. `onSelectAll` is a request, not a resolved outcome:
 * the tab reports the basket's refusal through its own `AlertMessage`.
 */
import React, { memo } from 'react';
import { useStaggerReveal } from '../../hooks/useStaggerReveal';
import { Button, EmptyState, ScrollableList, Skeleton } from '../shared';
import AppListItem from './AppListItem';
import type { AppAssignmentCounts } from '../../hooks/useOktaApi/appOperations';
import type { OktaAppListItem } from '../../../shared/schemas/okta';

/** Props for {@link AppsListPanel}. */
export interface AppsListPanelProps {
  /** Whether the inventory load is in progress. */
  loading: boolean;
  /** Apps to render, already filtered and sorted. */
  apps: OktaAppListItem[];
  /** Whether any apps are loaded at all — picks which empty state to show. */
  hasApps: boolean;
  /** Active-filter count — gates the "Clear filters" empty-state action. */
  activeFilterCount: number;
  /** Whether a search query is active — also gates "Clear filters". */
  hasSearchQuery: boolean;
  /** Clears the search and status filters (empty-state action). */
  onClearFilters: () => void;
  /** Reloads the inventory (empty-state action when nothing is loaded). */
  onReload: () => void;
  /** Okta origin passed to each row for its "Open in Okta" deep link. */
  oktaOrigin?: string;
  /** Loads a single app's assignment counts, lazily, once its row is expanded. */
  fetchAssignmentCounts?: (appId: string) => Promise<AppAssignmentCounts | null>;
  /** Every basket id of kind `'app'` — including apps ticked elsewhere in the panel. */
  selectedIds: Set<string>;
  /** Tick or untick one row's app. */
  onToggleSelect: (appId: string) => void;
  /**
   * Replaces the app selection with every currently filtered app. A request,
   * not a resolved outcome — the tab reports a refusal (the basket's cap)
   * through its own error banner.
   */
  onSelectAll: () => void;
  /** Empties the app partition, leaving other kinds' picks alone. */
  onDeselectAll: () => void;
}

/**
 * The scrollable applications list and its two mutually-exclusive empty states:
 * "no applications loaded" (offering a reload) and "no applications match"
 * (offering a filter reset).
 *
 * `memo`ised on the default shallow compare — the toolbar's `searchQuery` state
 * lives in the same component as this list, so without it every keystroke
 * re-renders a whole org's worth of rows.
 */
const AppsListPanel: React.FC<AppsListPanelProps> = memo(function AppsListPanel({
  loading,
  apps,
  hasApps,
  activeFilterCount,
  hasSearchQuery,
  onClearFilters,
  onReload,
  oktaOrigin,
  fetchAssignmentCounts,
  selectedIds,
  onToggleSelect,
  onSelectAll,
  onDeselectAll,
}) {
  const setStaggerRef = useStaggerReveal();
  const selectedHere = selectedIds.size;
  const allFilteredSelected = apps.length > 0 && apps.every((app) => selectedIds.has(app.id));

  return (
    <>
      {apps.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          {/* Omitted at zero rather than rendered `0 selected` — an empty
              basket is an absence, not a figure the reader asked for. */}
          {selectedHere > 0 ? (
            <p className="text-xs tabular-nums text-primary-text">
              {selectedHere.toLocaleString()} selected
            </p>
          ) : (
            <span />
          )}
          <div className="flex shrink-0 items-center gap-(--sp-inline)">
            {selectedHere > 0 && (
              <Button
                variant="link"
                size="xs"
                onClick={onDeselectAll}
                title="Clear every selected app, including any picked on another screen"
              >
                Deselect all
              </Button>
            )}
            <Button
              variant="link"
              size="xs"
              onClick={onSelectAll}
              disabled={allFilteredSelected}
              title={
                allFilteredSelected
                  ? `All ${apps.length.toLocaleString()} apps matching the current search and filters are already selected`
                  : `Replace the app selection with the ${apps.length.toLocaleString()} apps matching the current search and filters`
              }
            >
              Select all
            </Button>
          </div>
        </div>
      )}
      <ScrollableList
        loading={loading}
        loadingMessage="Loading applications from Okta..."
        skeleton={
          <Skeleton variant="row" size="lg" count={6} label="Loading applications from Okta..." />
        }
        className="mt-4"
        testId="apps-list"
        emptyState={
          hasApps ? (
            <EmptyState
              icon="app"
              title="No applications match your filters"
              description="Try adjusting your search or status filter."
              actions={
                activeFilterCount > 0 || hasSearchQuery
                  ? [{ label: 'Clear filters', onClick: onClearFilters, variant: 'secondary' }]
                  : undefined
              }
            />
          ) : (
            <EmptyState
              icon="app"
              title="No applications loaded"
              description="Load the org's application inventory to browse it here."
              actions={[{ label: 'Load applications', onClick: onReload, variant: 'primary' }]}
            />
          )
        }
      >
        {apps.length > 0 && (
          <div ref={setStaggerRef} className="space-y-(--sp-rung) rise-in-stagger">
            {apps.map((app) => (
              <AppListItem
                key={app.id}
                app={app}
                oktaOrigin={oktaOrigin}
                fetchAssignmentCounts={fetchAssignmentCounts}
                selected={selectedIds.has(app.id)}
                onToggleSelect={onToggleSelect}
              />
            ))}
          </div>
        )}
      </ScrollableList>
    </>
  );
});

export default AppsListPanel;
