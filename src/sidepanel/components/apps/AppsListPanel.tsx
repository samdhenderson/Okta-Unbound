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
 * The rung's count line sits above the rows. The selection controls it used to
 * share that line with now live in `AppsListActionBar`, above the whole rung: a
 * register is where selection furniture belongs, and the line is left saying the
 * numbers nothing else states.
 */
import React, { memo } from 'react';
import { useStaggerReveal } from '../../hooks/useStaggerReveal';
import { EmptyState, ListCountLine, ScrollableList, Skeleton } from '../shared';
import AppListItem from './AppListItem';
import type { AppAssignmentCounts } from '../../hooks/useOktaApi/appOperations';
import type { OktaAppListItem } from '../../../shared/schemas/okta';

/** Props for {@link AppsListPanel}. */
export interface AppsListPanelProps {
  /** Whether the inventory load is in progress. */
  loading: boolean;
  /** Apps to render, already filtered and sorted. */
  apps: OktaAppListItem[];
  /**
   * How many apps are loaded before any filtering — the denominator in
   * *Showing 12 of 40*. The inventory is walked to exhaustion, so this is a real
   * total rather than a page size.
   */
  totalCount: number;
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
  totalCount,
  hasApps,
  activeFilterCount,
  hasSearchQuery,
  onClearFilters,
  onReload,
  oktaOrigin,
  fetchAssignmentCounts,
  selectedIds,
  onToggleSelect,
}) {
  const setStaggerRef = useStaggerReveal();
  const selectedHere = selectedIds.size;

  return (
    <>
      {apps.length > 0 && (
        /* The rung's one statement of both counts. The strip above states
           neither, so the two can never disagree. */
        <ListCountLine
          shown={apps.length}
          of={totalCount}
          selected={selectedHere}
          testId="apps-count-line"
        />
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
