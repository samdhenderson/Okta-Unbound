/**
 * @module sidepanel/components/AppsTab
 * @description Applications tab shell: a READ-ONLY inventory of the org's Okta apps.
 *
 * A thin coordinator that owns only shell state (search text, status and
 * group-push buckets, sort, whether the filter panel is disclosed, and the error
 * banner) and composes {@link useAppsData}
 * with the presentational {@link AppsToolbar}, {@link AppsFilterPanel} and
 * {@link AppsListPanel}. There are
 * no writes anywhere in this tab — every operation it reaches for is a read
 * (`getAppAssignmentCounts`); the inventory itself comes from the org snapshot.
 *
 * ## Selection
 *
 * The list panel's checkboxes are backed by the panel-wide basket through
 * {@link module:sidepanel/selection/useRungSelection}. Select-all replaces the
 * app partition with the currently filtered apps and reports a refusal (the
 * basket's cap) through this tab's existing `error` banner — the same channel a
 * load failure already uses — rather than a second, purpose-built notice.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertMessage, PageHeader } from './shared';
import AppsToolbar from './apps/AppsToolbar';
import AppsFilterPanel, { countDisclosedAppAxes } from './apps/AppsFilterPanel';
import AppsListPanel from './apps/AppsListPanel';
import AppsListActionBar from './apps/AppsListActionBar';
import {
  appDisplayLabel,
  computeActiveAppFilterCount,
  filterAndSortApps,
  type AppGroupsFilter,
  type AppSortField,
  type AppStatusFilter,
} from './apps/appFilters';
import { useOktaApi } from '../hooks/useOktaApi';
import type { OperationResult } from '../hooks/useOktaApi/types';
import { useAppsData } from '../hooks/useAppsData';
import { useRefreshSubject } from '../hooks/useRefreshSubject';
import { useOrgSnapshot } from '../cache/useOrgSnapshot';
import { splitShardedId } from '../../shared/snapshot/types';
import { useRungSelection } from '../selection/useRungSelection';
import type { OktaAppGroupAssignment } from '../../shared/schemas/okta';
import type { AppsListView } from '../listViewRequest';

/** Props for {@link AppsTab}. */
export interface AppsTabProps {
  /** Chrome tab id of the connected Okta tab; loading is disabled when null. */
  targetTabId: number | null;
  /** Okta org origin used to build deep links to app admin pages. */
  oktaOrigin?: string;
  /**
   * Whether this is the selected top-level tab. The tab stays mounted while hidden,
   * so the inventory auto-load is deferred until it is shown. Defaults to `true`.
   */
  isActive?: boolean;
  /**
   * A pre-filtered view requested from another tab (the Home card's app
   * sub-counts). Applied once on arrival, then cleared via
   * {@link AppsTabProps.onListViewConsumed}.
   */
  listView?: AppsListView | null;
  /** Invoked once {@link AppsTabProps.listView} has been applied. */
  onListViewConsumed?: () => void;
  /**
   * A single app to arrive at, deep-linked from elsewhere in the panel. This tab has
   * no detail rung, so arriving at an app means arriving with the list filtered to
   * it. Applied once, then cleared via {@link AppsTabProps.onAppSelected}.
   */
  selectedAppId?: string | null;
  /** Invoked once {@link AppsTabProps.selectedAppId} has been applied. */
  onAppSelected?: () => void;
}

/**
 * Renders the read-only Applications tab: loads the org's app inventory, then
 * filters, sorts, and lists it. Load failures surface as a dismissible `danger`
 * banner rather than an empty list presented as truth.
 */
const AppsTab: React.FC<AppsTabProps> = ({
  targetTabId,
  oktaOrigin,
  isActive = true,
  listView,
  onListViewConsumed,
  selectedAppId,
  onAppSelected,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AppStatusFilter>('');
  const [groupsFilter, setGroupsFilter] = useState<AppGroupsFilter>('');
  const [sortBy, setSortBy] = useState<AppSortField>('label');
  const [sortDesc, setSortDesc] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  // Must be stable: useOktaApi memoizes its operations on this callback's identity.
  const handleResult = useCallback(({ message, type }: OperationResult) => {
    if (type === 'error') setError(message);
  }, []);

  const api = useOktaApi({ targetTabId, onResult: handleResult });

  // Also stable — `loadApps` lists it as a dependency. An empty message clears the
  // banner, matching the `useRulesData` onError contract.
  const handleError = useCallback((message: string) => {
    setError(message || null);
  }, []);

  const { apps, isLoading, loadApps } = useAppsData({
    onError: handleError,
    targetTabId,
    oktaOrigin,
    enabled: isActive,
  });

  // Records, not rows: which app an assignment belongs to lives in the storage key
  // (`${appId}::${groupId}`), because Okta returns only the assigned group's id.
  const { records: assignmentRecords } = useOrgSnapshot<OktaAppGroupAssignment>(
    'appGroups',
    oktaOrigin,
    targetTabId,
    { enabled: isActive },
  );

  const appsWithPushedGroups = useMemo(() => {
    const ids = new Set<string>();
    for (const record of assignmentRecords) {
      const split = splitShardedId(record.id);
      if (split) ids.add(split.shardKey);
    }
    return ids;
  }, [assignmentRecords]);

  const filteredApps = useMemo(
    () =>
      filterAndSortApps(
        apps,
        { searchQuery, statusFilter, groupsFilter, sortBy, sortDesc },
        appsWithPushedGroups,
      ),
    [apps, searchQuery, statusFilter, groupsFilter, sortBy, sortDesc, appsWithPushedGroups],
  );

  // What `Clear filters` puts back, and so what the list panel's empty state
  // offers to clear: the filter axes away from their default bucket. The sort is
  // out of it — clearing the filters does not reorder the list. The toggle's
  // badge counts the sort as well, via `countDisclosedAppAxes`.
  const activeFilterCount = useMemo(
    () => computeActiveAppFilterCount({ statusFilter, groupsFilter }),
    [statusFilter, groupsFilter],
  );

  /*
    Resolution runs against `apps`, the full inventory, never `filteredApps` —
    ids resolve against whatever list `useRungSelection` is handed, so a pick
    must survive a filter change. Select-all, below, acts on `filteredApps`:
    narrowing the list is how the reader says who they mean.
  */
  const selection = useRungSelection('app', apps, appDisplayLabel);
  const { replaceSelection } = selection;

  /*
    Evidence, not arithmetic: the basket spans screens, so a partition the same
    size as the filter is not evidence it holds the same apps. This asks the
    filtered list directly.
  */
  const allFilteredSelected =
    filteredApps.length > 0 && filteredApps.every((app) => selection.selectedIds.has(app.id));

  const handleSelectAll = useCallback(() => {
    // The basket refuses a batch that would cross its cap rather than
    // truncating it, so the count can never quietly under-report what was
    // banked — this is the one caller that must not drop the outcome.
    const outcome = replaceSelection(filteredApps.map((app) => app.id));
    if (outcome.refused > 0) {
      setError(
        `Selecting ${outcome.refused} apps would take the selection past its limit, so nothing changed. Narrow the filters and try again.`,
      );
    }
  }, [replaceSelection, filteredApps]);

  // A pre-filtered view requested from the Home card. Both axes are set on every
  // request — the one the card asked for, and the other back to "All" — so arriving
  // here shows exactly the population the figure counted. The search box is cleared
  // for the same reason.
  const listViewHandledRef = useRef<AppsListView | null>(null);
  useEffect(() => {
    if (!listView) {
      listViewHandledRef.current = null;
      return;
    }
    if (listViewHandledRef.current === listView) return;
    listViewHandledRef.current = listView;
    setSearchQuery('');
    setStatusFilter(listView === 'inactive' ? 'INACTIVE' : '');
    setGroupsFilter(listView === 'pushes-nothing' ? 'no-groups' : '');
    onListViewConsumed?.();
  }, [listView, onListViewConsumed]);

  // Arriving at one app: filter the inventory down to it, clearing the other axes.
  // Keyed on the app's *label*, not its id, so the filter the reader lands on is one
  // they can widen by pressing backspace. An id the inventory does not contain leaves
  // the list alone rather than filtering it to empty — the snapshot may still be
  // walking, so an absence here is not evidence the app does not exist.
  const selectedAppHandledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedAppId) {
      selectedAppHandledRef.current = null;
      return;
    }
    if (selectedAppHandledRef.current === selectedAppId) return;
    const match = apps.find((app) => app.id === selectedAppId);
    // Not yet loaded: wait rather than consuming the request against an empty
    // inventory. `useAppsData` fills in on activation and this effect re-runs.
    if (!match) {
      if (apps.length === 0) return;
      selectedAppHandledRef.current = selectedAppId;
      onAppSelected?.();
      return;
    }
    selectedAppHandledRef.current = selectedAppId;
    setSearchQuery(match.label || match.name || match.id);
    setStatusFilter('');
    setGroupsFilter('');
    onAppSelected?.();
  }, [selectedAppId, apps, onAppSelected]);

  const handleToggleSort = useCallback((field: AppSortField) => {
    setSortBy((prev) => {
      if (prev === field) {
        setSortDesc((desc) => !desc);
        return prev;
      }
      setSortDesc(false);
      return field;
    });
  }, []);

  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setStatusFilter('');
    setGroupsFilter('');
  }, []);

  /** A forced re-walk of the inventory. Also the list panel's own reload prompt. */
  const reloadApps = useCallback(() => {
    void loadApps(true);
  }, [loadApps]);

  // The rung's answer to the app-level refresh control. Gated on `isActive` like
  // every other fetch here: a hidden tab must not own the refresh.
  useRefreshSubject('the apps list', reloadApps, isActive);

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      <PageHeader
        title="Applications"
        subtitle="Browse the org's application inventory (read-only)"
        badge={{ text: `${apps.length.toLocaleString()} Apps`, variant: 'primary' }}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        {/* No fixed-height scroll box: the list scrolls the page, as the Groups,
            Rules and Policies lists do, so the rows take the whole rung rather
            than a viewport-derived slice of it. */}
        <div className="flex flex-col gap-(--sp-rung)">
          <div className="space-y-(--sp-toolbar)">
            {/* The rung's strip: no page verbs (the tab is read-only — see the
                strip's own enumeration) and no selection register (the
                furniture rides the list panel's count row), so the band is the
                search row and nothing else. */}
            <AppsListActionBar
              search={
                <AppsToolbar
                  searchQuery={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                  filtersOpen={showFilters}
                  onToggleFilters={() => setShowFilters((prev) => !prev)}
                  activeFilterCount={countDisclosedAppAxes({
                    statusFilter,
                    groupsFilter,
                    sortBy,
                    sortDesc,
                  })}
                />
              }
            />

            {/* The toolbar zone: the panel the band's `FilterToggle` discloses,
                rendered as a sibling below the band rather than inside the strip's
                tier, so it cannot outlive the control that closes it. */}
            {showFilters && (
              <AppsFilterPanel
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
                groupsFilter={groupsFilter}
                onGroupsFilterChange={setGroupsFilter}
                sortBy={sortBy}
                sortDesc={sortDesc}
                onToggleSort={handleToggleSort}
                activeFilterCount={activeFilterCount}
                onClearFilters={handleClearFilters}
              />
            )}

            {error && (
              <AlertMessage
                message={{ text: error, type: 'danger' }}
                onDismiss={() => setError(null)}
              />
            )}
          </div>

          <AppsListPanel
            loading={isLoading}
            apps={filteredApps}
            totalCount={apps.length}
            hasApps={apps.length > 0}
            activeFilterCount={activeFilterCount}
            hasSearchQuery={searchQuery.trim().length > 0}
            onClearFilters={handleClearFilters}
            onReload={reloadApps}
            oktaOrigin={oktaOrigin}
            fetchAssignmentCounts={api.getAppAssignmentCounts}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggleSelect}
            selection={{
              allFilteredSelected,
              onSelectAll: handleSelectAll,
              onDeselectAll: selection.deselectAll,
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default AppsTab;
