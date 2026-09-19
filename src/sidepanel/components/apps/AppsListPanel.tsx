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
 * The rung's count row sits above the rows: the numbers as prose, with
 * `Select all` / `Deselect all` trailing them on the same line
 * ({@link ListCountRow}). The furniture stands next to the figures it acts on,
 * and `AppsListActionBar` keeps no selection register — this rung has no
 * selection verb for one to protect.
 */
import React, { memo } from 'react';
import { useStaggerReveal } from '../../hooks/useStaggerReveal';
import { EmptyState, ListCountRow, ScrollableList, Skeleton } from '../shared';
import AppListItem from './AppListItem';
import type { AppAssignmentCounts } from '../../hooks/useOktaApi/appOperations';
import type { OktaAppListItem } from '../../../shared/schemas/okta';

/**
 * The selection furniture the count row carries: the two handlers, and the one
 * fact that decides whether `Select all` has anything left to take.
 */
export interface AppsListSelectionControls {
  /**
   * Whether every currently filtered app is already picked. A fact from the
   * filtered list itself, never the two counts compared: the basket spans
   * screens, so a partition the same size as the filter is not evidence it
   * holds the same apps. It states the count row's `Select all` boundary and
   * writes that control's accessible description.
   */
  allFilteredSelected: boolean;
  /** Replaces the app selection with every filtered app. */
  onSelectAll: () => void;
  /** Empties the app partition, leaving other kinds' picks alone. */
  onDeselectAll: () => void;
}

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
  /**
   * The count row's selection controls. Omit them and the row is the numbers
   * alone — a list that states how much it shows with nothing to tick against
   * it.
   */
  selection?: AppsListSelectionControls;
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
  selection,
}) {
  const setStaggerRef = useStaggerReveal();
  const selectedHere = selectedIds.size;

  return (
    /*
      One block, not two loose children. The panel used to return a fragment, so
      its count row and its list became direct children of the tab's flex column
      and inherited that column's gap — which is why the row sat flush against the
      band on this rung and 32px below it on Groups. The wrapper keeps them one
      block for the rung above to space.
    */
    <div className="flex flex-col">
      {apps.length > 0 && (
        /* The rung's one statement of both counts, and the two controls that
           move the selection. The strip above states neither number, so the two
           can never disagree. Gated on there being rows: an empty list is
           described by its empty state, not by `Showing 0 of 0` with a dead
           control beside it. */
        <ListCountRow
          shown={apps.length}
          of={totalCount}
          selected={selectedHere}
          testId="apps-count-line"
          selection={
            selection && {
              /* The boundary is the fact the toolbar already worked out, passed
                 through rather than re-derived: `allFilteredSelected` compares
                 the filtered apps against the basket, which is the only
                 comparison that means anything here. `none-selectable` is
                 unreachable — this row only renders over `apps.length > 0`, so
                 there is always something to take — and a dead branch for it
                 would claim a state this rung cannot be in. */
              boundary: selection.allFilteredSelected ? 'all-taken' : 'available',
              onSelectAll: selection.onSelectAll,
              onDeselectAll: selection.onDeselectAll,
              selectAllTitle: selection.allFilteredSelected
                ? `All ${apps.length.toLocaleString()} apps matching the current search and filters are already selected`
                : `Replace the app selection with the ${apps.length.toLocaleString()} apps matching the current search and filters`,
              deselectAllTitle: 'Clear every selected app, including any picked on another screen',
            }
          }
        />
      )}
      <ScrollableList
        loading={loading}
        loadingMessage="Loading applications from Okta..."
        /* Not a scroll box of its own: the list scrolls the page, like every
           other list rung, so the rows are not boxed into a viewport slice. */
        scrolls={false}
        fillAvailable={false}
        skeleton={
          <Skeleton variant="row" size="lg" count={6} label="Loading applications from Okta..." />
        }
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
    </div>
  );
});

export default AppsListPanel;
