/**
 * @module sidepanel/components/AppsTab
 * @description The Applications tab: a read-only inventory of the org's Okta apps, and each
 * app's detail rung.
 *
 * @remarks
 * - A thin coordinator. It owns only shell state (search text, status and group-push buckets,
 *   sort, whether the filter panel is open, the error banner) and composes {@link useAppsData}
 *   with {@link AppsToolbar}, {@link AppsFilterPanel} and {@link AppsListPanel}.
 * - There are no writes anywhere in this tab. The inventory comes from the org snapshot.
 * - Sub-navigation is a {@link sidepanel/hooks/useViewStack.useViewStack} stack whose one
 *   pushed view is {@link AppDetailView}, as in the Groups tab. The list is hidden, never
 *   unmounted, so its search, filters and selection survive the round trip, and one
 *   `PageHeader` stays mounted and swaps its contents.
 * - The rung's reads are held here ({@link useAppRung}) because the header's facts come from
 *   them: the group and individual-assignment counts and the certificate.
 * - The list panel's checkboxes are backed by the panel-wide basket through
 *   {@link module:sidepanel/selection/useRungSelection}. Select-all replaces the app partition
 *   with the currently filtered apps and reports a refusal (the basket's cap) through this
 *   tab's `error` banner, the channel a load failure already uses.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { AlertMessage, PageHeader, ReadFailureAlert, Rung } from './shared';
import type { ReadFailure } from '../../shared/readFailure';
import AppsToolbar from './apps/AppsToolbar';
import AppsFilterPanel, { countDisclosedAppAxes } from './apps/AppsFilterPanel';
import AppsListPanel from './apps/AppsListPanel';
import AppsListActionBar from './apps/AppsListActionBar';
import AppDetailView from './apps/detail/AppDetailView';
import { useAppRung } from './apps/detail/useAppRung';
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
import { useReloadAfterSignIn } from '../hooks/useReloadAfterSignIn';
import { useOrgSnapshot } from '../cache/useOrgSnapshot';
import { splitShardedId } from '../../shared/snapshot/types';
import { useRungSelection } from '../selection/useRungSelection';
import type { OktaAppGroupAssignment } from '../../shared/schemas/okta';
import type { AppDestination } from '../contexts/NavigationContext';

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
   * A single app to arrive at, deep-linked from elsewhere in the panel: its detail
   * rung opens, one level deep. Applied once, then cleared via
   * {@link AppsTabProps.onAppSelected}.
   */
  selectedAppId?: string | null;
  /**
   * Where in {@link AppsTabProps.selectedAppId}'s rung to land: a pane, and for
   * Profiles whether to start the scan. Captured when the id is applied; cleared
   * with it by {@link AppsTabProps.onAppSelected}.
   */
  selectedAppDestination?: AppDestination | null;
  /** Invoked once {@link AppsTabProps.selectedAppId} has been applied. */
  onAppSelected?: () => void;
  /**
   * The panel's one scroller (`App`'s content region). The list scrolls it, so
   * the offset that has to survive a push into an app's rung lives here. A
   * no-op when omitted.
   */
  scrollRootRef?: React.RefObject<HTMLElement | null>;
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
  selectedAppId,
  selectedAppDestination,
  onAppSelected,
  scrollRootRef,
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
  // Dismissing hides this failure only; the next failed load is a new object and shows.
  const [dismissedFailure, setDismissedFailure] = useState<ReadFailure | null>(null);

  const { apps, isLoading, loadApps, loadFailure } = useAppsData({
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
  const { selectShown, deselectShown } = selection;

  /*
    Evidence, not arithmetic: the basket spans screens, so a partition the same
    size as the filter is not evidence it holds the same apps. This asks the
    filtered list directly.
  */
  const allFilteredSelected =
    filteredApps.length > 0 && filteredApps.every((app) => selection.selectedIds.has(app.id));
  const anyShownSelected = filteredApps.some((app) => selection.selectedIds.has(app.id));

  const handleSelectShown = useCallback(() => {
    // The basket refuses a batch that would cross its cap rather than
    // truncating it, so the count can never quietly under-report what was
    // banked — this is the one caller that must not drop the outcome.
    const outcome = selectShown(filteredApps.map((app) => app.id));
    if (outcome.refused > 0) {
      setError(
        `Selecting ${outcome.refused} apps would take the selection past its limit, so nothing changed. Narrow the filters and try again.`,
      );
    }
  }, [selectShown, filteredApps]);

  const handleDeselectShown = useCallback(() => {
    deselectShown(filteredApps.map((app) => app.id));
  }, [deselectShown, filteredApps]);

  // Sub-navigation, the rung's reads and the one-shot deep link (`useAppRung`).
  const { nav, detailViewRef, detailApp, detail, arrival, openDetail } = useAppRung({
    apps,
    oktaOrigin,
    targetTabId,
    isActive,
    api,
    scrollRootRef,
    selectedAppId,
    selectedAppDestination,
    onAppSelected,
  });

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
  useReloadAfterSignIn(loadFailure, reloadApps, isActive);

  const showLoadFailure = Boolean(loadFailure && loadFailure !== dismissedFailure);
  const hasToolbarZone = showFilters || showLoadFailure || Boolean(error && !loadFailure);

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      {/* One header for the whole tab; its contents swap as the rung is pushed and
          popped. On the rung it states the app's facts from one `appIdentity()`
          descriptor, which also feeds the address bar the name, id and link. */}
      <PageHeader
        title={detail.identity ? detail.identity.name : 'Applications'}
        subtitle={
          detail.identity ? undefined : "Browse the org's application inventory (read-only)"
        }
        onBack={detailApp ? nav.pop : undefined}
        sticky={isActive}
        tabId="apps"
        isActive={isActive}
        descriptor={detail.identity}
        trail={detailApp ? nav.trail : undefined}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        {/* No fixed-height scroll box: the list scrolls the page, as the Groups,
            Rules and Policies lists do, so the rows take the whole rung rather
            than a viewport-derived slice of it. Hidden, never unmounted, while a
            rung is pushed. */}
        <Rung
          hidden={!nav.isRoot}
          enter={nav.transition === 'pop' ? 'pop' : null}
          // No page verbs (the tab is read-only — see the strip's own enumeration)
          // and no selection register (the furniture rides the list panel's count
          // row), so the band is the search row and nothing else.
          strip={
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
          }
        >
          {/* The toolbar zone: the panel the band's `FilterToggle` discloses,
              rendered as a sibling below the band rather than inside the strip's
              tier, so it cannot outlive the control that closes it. Rendered only
              with something in it, so an empty zone adds no gap. */}
          {hasToolbarZone && (
            <div className="space-y-(--sp-toolbar)">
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

              {loadFailure && showLoadFailure && (
                <ReadFailureAlert
                  subject="The apps did not load."
                  failure={loadFailure}
                  onRetry={reloadApps}
                  onDismiss={() => setDismissedFailure(loadFailure)}
                />
              )}
              {/* A failed load renders above from its reason code; the message that came
                 with it can be Okta's own text, so it is not shown beside it. */}
              {error && !loadFailure && (
                <AlertMessage
                  message={{ text: error, type: 'danger' }}
                  onDismiss={() => setError(null)}
                />
              )}
            </div>
          )}

          {/* The skeleton stands in for rows that do not exist yet, never for stored
              ones — the sync it waits on answers only once the whole org has walked. */}
          <AppsListPanel
            loading={isLoading && apps.length === 0}
            apps={filteredApps}
            totalCount={apps.length}
            hasApps={apps.length > 0}
            activeFilterCount={activeFilterCount}
            hasSearchQuery={searchQuery.trim().length > 0}
            onClearFilters={handleClearFilters}
            onReload={reloadApps}
            selectedIds={selection.selectedIds}
            onToggleSelect={selection.toggleSelect}
            onOpenDetail={openDetail}
            selection={{
              allFilteredSelected,
              anyShownSelected,
              onSelectShown: handleSelectShown,
              onDeselectShown: handleDeselectShown,
            }}
          />
        </Rung>

        {/* The pushed rung — a sibling of the list, never a replacement for it. */}
        {detailApp && (
          <div
            ref={detailViewRef}
            tabIndex={-1}
            className={`focus:outline-none ${
              nav.transition === 'pop' ? 'animate-pop-in' : 'animate-push-in'
            }`}
          >
            <AppDetailView
              app={detailApp}
              detail={detail}
              targetTabId={targetTabId}
              oktaOrigin={oktaOrigin}
              isActive={isActive}
              api={api}
              arrival={arrival}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default AppsTab;
