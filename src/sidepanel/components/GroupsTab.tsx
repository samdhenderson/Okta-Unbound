/**
 * @module sidepanel/components/GroupsTab
 * @description The Groups tab: browse, search, filter, and bulk-manage Okta groups.
 *
 * @remarks
 * - A thin coordinator. It owns cross-cutting shell state (error, live vs. cached search mode,
 *   filter and panel visibility) and composes the group hooks (`useGroupsLoader`,
 *   `useGroupLiveSearch`, `useGroupFilters`, `useGroupSelection`, `useGroupMembersCache`) with
 *   presentational subcomponents (search bar, filter panel, selection bar, list panel).
 * - Both list exports forward to the Export tab, the single export path. *Export list* hands
 *   over the filtered ids; *Export* opens on the ticked groups, which the selection basket
 *   already holds.
 * - The tab owns a {@link sidepanel/hooks/useViewStack.useViewStack} stack of two rung kinds:
 *   {@link GroupDetailView}, and the comparison rung {@link GroupComparisonView}, pushed from
 *   a 2-5 tick on the list or from a group rung's picker, never a modal. The browse body is
 *   hidden rather than unmounted while a rung is open, so filters, selection, the loaded
 *   window and per-row expansion survive a push and pop. The scroll offset is captured before
 *   the push and restored after the pop. One `PageHeader` stays mounted throughout and swaps
 *   its contents.
 * - `App` hides the tab one level up, so the tab must stay inert while hidden. `isActive`
 *   gates the two things here that can reach Okta without a click, the live-search debounce
 *   and the activation top-up of a stale snapshot, and extends scroll preservation to cover
 *   the tab-level hide as well as the push and pop.
 * - {@link GroupDetailView} owns its own mutations (the page-level "Export members" action
 *   and per-member add and remove); neither is shell state.
 */
import React, { useState, useCallback } from 'react';
import PageHeader from './shared/PageHeader';
import type { ReadFailure } from '../../shared/readFailure';
import Button from './shared/Button';
import { groupIdentity } from './groups/groupIdentity';
import { useOktaApi } from '../hooks/useOktaApi';
import type { OperationResult } from '../hooks/useOktaApi/types';
import { useGroupsLoader } from '../hooks/useGroupsLoader';
import { useGroupLiveSearch } from '../hooks/useGroupLiveSearch';
import { useGroupFilters } from '../hooks/useGroupFilters';
import { useGroupSelection } from '../hooks/useGroupSelection';
import { useGroupMembersCache } from '../hooks/useGroupMembersCache';
import { useRefreshSubject } from '../hooks/useRefreshSubject';
import { useReloadAfterSignIn } from '../hooks/useReloadAfterSignIn';
import GroupFilterPanel from './groups/GroupFilterPanel';
import GroupsListActionBar from './groups/GroupsListActionBar';
import GroupsListPanel from './groups/GroupsListPanel';
import type { GroupsTabProps } from './groupsTab/GroupsTabProps';
import { useGroupsTabNavigation } from './groupsTab/useGroupsTabNavigation';
import { useGroupsActivationTopUp } from './groupsTab/useGroupsActivationTopUp';
import { useGroupDeepLink } from './groupsTab/useGroupDeepLink';
import GroupsTabSearchRow from './groupsTab/GroupsTabSearchRow';
import GroupsTabNotices from './groupsTab/GroupsTabNotices';
import GroupsTabRungs from './groupsTab/GroupsTabRungs';

/**
 * Renders the Groups tab and orchestrates the group loading/search/selection hooks
 * and their presentational panels. Its two list exports forward to the Export tab.
 */
const GroupsTab: React.FC<GroupsTabProps> = ({
  targetTabId,
  oktaOrigin,
  onNavigateToRule,
  selectedGroupId,
  selectedGroupPane,
  selectedGroupMemberFilter,
  selectedGroupSection,
  onGroupSelected,
  isActive = true,
  scrollRootRef,
  onExportGroup,
  onNavigateToExport,
}) => {
  // Shell-owned: `error` has three producers (loader, live search, `useOktaApi`
  // onResult); `searchMode` is read by three hooks; the rest is pure UI state.
  const [error, setError] = useState<string | null>(null);
  const [searchMode, setSearchMode] = useState<'live' | 'cached'>('live');
  const [showFilters, setShowFilters] = useState(false);

  // Must be stable: useOktaApi memoizes its operations on this callback's identity.
  const handleResult = useCallback(({ message, type }: OperationResult) => {
    if (type === 'error') setError(message);
  }, []);

  const api = useOktaApi({ targetTabId, onResult: handleResult });

  const [searchFailure, setSearchFailure] = useState<ReadFailure | null>(null);
  const liveSearch = useGroupLiveSearch({
    targetTabId,
    searchMode,
    setError,
    onFailure: setSearchFailure,
    enabled: isActive,
  });
  const loader = useGroupsLoader({
    targetTabId,
    oktaOrigin,
    setError,
    setSearchMode,
    onLoaded: liveSearch.resetLiveSearch,
    enabled: isActive,
  });
  const filters = useGroupFilters({
    groups: loader.groups,
    searchMode,
    liveSearchResults: liveSearch.liveSearchResults,
  });
  const selection = useGroupSelection(loader.groups);
  const membersCache = useGroupMembersCache(api);

  const { groups, loading, loadAllGroups } = loader;
  const { filteredGroups, activeFilterCount } = filters;
  const { selectedGroupIds, selectedGroups } = selection;

  const {
    nav,
    pushView,
    panePush,
    setPanePush,
    detailViewRef,
    listRef,
    detailGroup,
    comparedGroups,
    handleOpenDetail,
    handleCompare,
    handleAnalyzeSource,
  } = useGroupsTabNavigation({ groups, isActive, scrollRootRef });

  const reloadGroups = useCallback(() => {
    void loadAllGroups(true);
  }, [loadAllGroups]);

  // The list rung's answer to the app-level refresh control. The initial load stays
  // in the header — loading a list you have never loaded is not refreshing it — and
  // only the forced re-walk lives here. Gated on `isActive` like every other fetch:
  // a hidden tab must not own the refresh.
  useRefreshSubject('the groups list', reloadGroups, isActive);
  useReloadAfterSignIn(loader.loadFailure, reloadGroups, isActive);

  const { complete: snapshotComplete, lastFullWalkAt } = loader;
  useGroupsActivationTopUp({
    isActive,
    loading,
    targetTabId,
    oktaOrigin,
    snapshotComplete,
    lastFullWalkAt,
    loadAllGroups,
  });

  // The group's whole description — name, type, member count and deep link — from
  // one pure builder, so the header's facts and the address bar never disagree.
  const identity = detailGroup ? groupIdentity(detailGroup) : undefined;

  useGroupDeepLink({
    selectedGroupId,
    selectedGroupPane,
    selectedGroupMemberFilter,
    selectedGroupSection,
    onGroupSelected,
    groups,
    loading,
    loadAllGroups,
    setSearchMode,
    nav,
    pushView,
    setPanePush,
  });

  // The ticked groups are already in the selection basket, which is what the
  // Selected Groups export reads — every tick, including any the filter hides.
  // The Export tab's hub offers the per-membership file beside it.
  const handleExportSelection = useCallback(() => {
    onNavigateToExport?.({ descriptorId: 'groups-selected' });
  }, [onNavigateToExport]);

  // The list's ids, in the order shown: the Groups export walks the org and keeps
  // exactly these, so the file is the same escaped engine output as every export.
  const handleExportGroupsList = useCallback(() => {
    onNavigateToExport?.({
      descriptorId: 'groups',
      ids: filteredGroups.map((g) => g.id),
      idsFrom: 'the Groups list',
    });
  }, [onNavigateToExport, filteredGroups]);

  const searchRow = (
    <GroupsTabSearchRow
      searchMode={searchMode}
      liveSearchQuery={liveSearch.liveSearchQuery}
      onLiveSearchQueryChange={liveSearch.setLiveSearchQuery}
      isLiveSearching={liveSearch.isLiveSearching}
      filters={filters}
      showFilters={showFilters}
      onToggleFilters={() => setShowFilters((prev) => !prev)}
    />
  );

  return (
    <div className="tab-content active" style={{ fontFamily: 'var(--font-primary)', padding: 0 }}>
      {/* One header for the whole tab; its contents swap as views push/pop. On the
          detail rung it states the group's facts — type, member count, timestamps —
          from one `groupIdentity()` descriptor, which also feeds the panel's address
          bar the name and id, so the body below opens on the membership source
          rather than on a card repeating them. */}
      <PageHeader
        title={identity ? identity.name : comparedGroups ? 'Compare groups' : 'Groups'}
        subtitle={
          identity
            ? undefined
            : comparedGroups
              ? `${comparedGroups.length} groups: ${comparedGroups.map((g) => g.name).join(', ')}`
              : 'Browse, search, and manage groups'
        }
        onBack={nav.isRoot ? undefined : nav.pop}
        sticky={isActive}
        tabId="groups"
        isActive={isActive}
        descriptor={identity}
        trail={nav.trail}
      />

      <div className="max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung)">
        {/* Hidden, never unmounted: `visibleCount`, per-row `expanded` and the focus
            target the view stack restores to all live inside this subtree. The class
            is swapped wholesale because Tailwind's `flex` would otherwise out-specify
            the `hidden` display rule. */}
        <div
          className={
            nav.isRoot
              ? // `animate-pop-in` (arrive from the left) only after a real pop — the
                // tab's first render is not a navigation.
                //
                // No fixed height and no nested scroller: the rung scrolls the panel's
                // one scroller, which is what lets the toolbar above it be `sticky`.
                `space-y-(--sp-rung) ${nav.transition === 'pop' ? 'animate-pop-in' : ''}`
              : 'hidden'
          }
        >
          {/* A direct child of the rung, not of the toolbar group below it: a `sticky`
              element only travels within its own parent's box, so its parent has to be
              the box the list is in. The `.dock-sentinel` timeline hoists onto this
              parent too (`:has(> .dock-sentinel)` in `tailwind.css`). */}
          {searchMode === 'cached' ? (
            <GroupsListActionBar
              search={searchRow}
              selectedCount={selectedGroupIds.size}
              filteredCount={filteredGroups.length}
              onCompare={() => handleCompare(selectedGroups)}
              onExportSelection={onNavigateToExport ? handleExportSelection : undefined}
              onExportGroupsList={onNavigateToExport ? handleExportGroupsList : undefined}
            />
          ) : (
            // Live mode has no selection and so no verbs to strip; the search field
            // stands on its own rather than inside an empty band, beside the one verb
            // live mode has — loading the whole org into the cached list.
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">{searchRow}</div>
              <Button
                variant="primary"
                onClick={() => void loadAllGroups()}
                disabled={loading || !targetTabId}
                loading={loading}
                className="shrink-0"
              >
                Load All Groups
              </Button>
            </div>
          )}

          <div className="space-y-(--sp-toolbar)">
            {/* Expandable Filter Panel */}
            {searchMode === 'cached' && showFilters && (
              <GroupFilterPanel
                activeFilterCount={activeFilterCount}
                typeFilter={filters.typeFilter}
                setTypeFilter={filters.setTypeFilter}
                sizeFilter={filters.sizeFilter}
                setSizeFilter={filters.setSizeFilter}
                pushFilter={filters.pushFilter}
                setPushFilter={filters.setPushFilter}
                ruleFilter={filters.ruleFilter}
                setRuleFilter={filters.setRuleFilter}
                pushAppFilter={filters.pushAppFilter}
                setPushAppFilter={filters.setPushAppFilter}
                availablePushApps={filters.availablePushApps}
                sortBy={filters.sortBy}
                sortDesc={filters.sortDesc}
                toggleSort={filters.toggleSort}
                clearFilters={filters.clearFilters}
              />
            )}

            <GroupsTabNotices
              loadFailure={loader.loadFailure}
              onRetryLoad={reloadGroups}
              searchFailure={searchFailure}
              onRetrySearch={liveSearch.retryLiveSearch}
              onDismissSearchFailure={() => setSearchFailure(null)}
              error={error}
              onDismissError={() => setError(null)}
            />
          </div>

          {/* Scrollable Group List. The skeleton stands in for rows that do not
              exist yet, never for rows already stored: a sync answers only once the
              whole org has walked, and a list hidden until then is hidden for the
              slowest collection, not for its own. */}
          <GroupsListPanel
            loading={loading && groups.length === 0}
            searchMode={searchMode}
            liveSearchQuery={liveSearch.liveSearchQuery}
            isLiveSearching={liveSearch.isLiveSearching}
            hasGroups={groups.length > 0}
            activeFilterCount={activeFilterCount}
            filteredGroups={filteredGroups}
            selectedGroupIds={selectedGroupIds}
            selectedCount={selectedGroupIds.size}
            onToggleSelect={selection.toggleSelect}
            onSelectShown={() => {
              // The basket refuses a batch that would cross its cap rather than
              // truncating it, so the count can never quietly under-report what
              // was banked. Nothing else can say that on screen, so this is the
              // one caller that must not drop the outcome.
              const outcome = selection.selectShown(filteredGroups.map((g) => g.id));
              if (outcome.refused > 0) {
                setError(
                  `Selecting ${outcome.refused} groups would take the selection past its limit, so nothing changed. Narrow the filter and try again.`,
                );
              }
            }}
            onDeselectShown={() => selection.deselectShown(filteredGroups.map((g) => g.id))}
            oktaOrigin={oktaOrigin}
            onLoadAllGroups={() => void loadAllGroups()}
            onClearFilters={filters.clearFilters}
            onOpenDetail={handleOpenDetail}
            onAnalyzeSource={handleAnalyzeSource}
            scrollRef={listRef}
          />
        </div>

        <GroupsTabRungs
          targetTabId={targetTabId}
          oktaOrigin={oktaOrigin}
          onNavigateToRule={onNavigateToRule}
          onExportGroup={onExportGroup}
          detailGroup={detailGroup}
          comparedGroups={comparedGroups}
          panePush={panePush}
          detailViewRef={detailViewRef}
          transition={nav.transition}
          isActive={isActive}
          onCompareGroups={handleCompare}
          compareGroups={api.compareGroups}
          memberCache={membersCache.groupMembersCache}
        />
      </div>
    </div>
  );
};

export default GroupsTab;
