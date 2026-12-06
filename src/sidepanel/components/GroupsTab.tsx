/**
 * @module sidepanel/components/GroupsTab
 * @description Groups tab shell: browse, search, filter, and bulk-manage Okta groups.
 *
 * Acts as a thin coordinator that owns cross-cutting shell state (error, live vs.
 * cached search mode, filter/panel visibility) and composes the group hooks
 * (`useGroupsLoader`, `useGroupLiveSearch`, `useGroupFilters`, `useGroupSelection`,
 * `useGroupMembersCache`) with presentational subcomponents (search bar, filter
 * panel, selection bar, list panel). Both list exports forward to the Export tab
 * (ADR-0024's single export path): *Export list* hands over the filtered ids, and
 * *Export* opens on the ticked groups, which the selection basket already holds.
 *
 * **Sub-navigation.** The tab owns a
 * {@link sidepanel/hooks/useViewStack.useViewStack} stack of two rung kinds:
 * {@link GroupDetailView}, and the comparison rung {@link GroupComparisonView} —
 * pushed from a 2–5 tick on the list or from a group rung's picker, never a modal
 * (ADR-0024). The browse body is hidden rather than unmounted while a
 * detail view is open, so filters, selection, the loaded window and per-row
 * expansion survive a push→pop round trip; scroll offset is DOM state that
 * `display: none` destroys, so it is captured before the push and restored after the
 * pop. One `PageHeader` stays mounted throughout and swaps its contents.
 *
 * `App` applies the same treatment one level up, so the tab must stay inert while
 * hidden: `isActive` gates the two things here that can reach Okta without a click —
 * the live-search debounce and the activation top-up of a stale snapshot — and
 * extends scroll preservation to cover the tab-level hide as well as the push/pop one.
 *
 * {@link GroupDetailView} owns its own mutations (the page-level "Export members"
 * action and per-member add/remove); neither is shell state.
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import PageHeader from './shared/PageHeader';
import AlertMessage from './shared/AlertMessage';
import ReadFailureAlert from './shared/ReadFailureAlert';
import type { ReadFailure } from '../../shared/readFailure';
import Button from './shared/Button';
import FilterToggle from './shared/FilterToggle';
import { groupIdentity } from './groups/groupIdentity';
import { useOktaApi } from '../hooks/useOktaApi';
import type { OperationResult } from '../hooks/useOktaApi/types';
import { useGroupsLoader } from '../hooks/useGroupsLoader';
import { useGroupLiveSearch } from '../hooks/useGroupLiveSearch';
import { useGroupFilters } from '../hooks/useGroupFilters';
import { useGroupSelection } from '../hooks/useGroupSelection';
import { useGroupMembersCache } from '../hooks/useGroupMembersCache';
import { useViewStack } from '../hooks/useViewStack';
import { useScrollPreservation } from '../hooks/useScrollPreservation';
import { useRefreshSubject } from '../hooks/useRefreshSubject';
import { useReloadAfterSignIn } from '../hooks/useReloadAfterSignIn';
import type { GroupSummary } from '../../shared/types';
import type { ExportRequest } from './export/ExportTab';
import GroupComparisonView from './groups/compare/GroupComparisonView';
import GroupSearchBar from './groups/GroupSearchBar';
import GroupFilterPanel from './groups/GroupFilterPanel';
import GroupsListActionBar from './groups/GroupsListActionBar';
import GroupsListPanel from './groups/GroupsListPanel';
import GroupDetailView from './groups/detail/GroupDetailView';
import type { GroupDetailTab, GroupInsightsSection } from './groups/detail/groupDetailTab';
import type { InsightsSectionArrival } from './groups/detail/useInsightsSectionArrival';
import type { MemberFilter } from './members/memberAnalytics';
import { countDisclosedGroupAxes } from './groups/groupFilters';
import { DRIFT_CHECK_INTERVAL_MS } from '../../shared/snapshot/syncMeta';

interface GroupsTabProps {
  /** Chrome tab id of the connected Okta tab; API/search actions are disabled when null. */
  targetTabId: number | null;
  /** Okta org origin used to build deep links to group admin pages. */
  oktaOrigin?: string;
  /** Deep-link to a rule in the Rules tab, from a group's feeding rules. */
  onNavigateToRule?: (ruleId: string) => void;
  /** Group id to open in its detail rung, when a group link elsewhere in the panel was followed. */
  selectedGroupId?: string | null;
  /**
   * The detail pane the arrival asked for; omitted, the rung opens on its default
   * pane. Home's task rows are the callers (`'members'`, `'rules'`, `'access'`,
   * `'insights'`).
   */
  selectedGroupPane?: GroupDetailTab;
  /**
   * With {@link GroupsTabProps.selectedGroupPane} `'members'`, the filter the
   * Members pane arrives already applied — a forwarded answer naming the members
   * who hold one attribute value.
   */
  selectedGroupMemberFilter?: MemberFilter;
  /**
   * With {@link GroupsTabProps.selectedGroupPane} `'insights'`, the section the
   * pane arrives at — open, in view, and readied for its next press (for MFA
   * coverage: the scan's confirm, never the scan).
   */
  selectedGroupSection?: GroupInsightsSection;
  /** Called once the requested group's rung has been pushed, so the parent can clear the request. */
  onGroupSelected?: () => void;
  /**
   * Opens the Export tab pre-scoped to a group's members — the detail view's
   * page-level "Export members" action. Optional only so a story or a test can mount
   * this tab without an Export route; omitting it **omits the action** rather than
   * disabling it.
   */
  onExportGroup?: (groupId: string, groupName: string) => void;
  /**
   * Opens the Export tab with a request — the list's *Export list* (scoped to the
   * filtered ids) and *Export* (the ticked groups). Optional only so a story or a
   * test can mount this tab without an Export route; omitting it **omits both
   * verbs** rather than disabling them.
   */
  onNavigateToExport?: (request: ExportRequest) => void;
  /**
   * Whether this is the selected top-level tab. The tab stays mounted while
   * hidden, so background work that could reach Okta (the live-search debounce)
   * is gated on it. Defaults to `true` for standalone use.
   */
  isActive?: boolean;
  /**
   * The panel's one scroller (`App`'s content region). The rung's list scrolls it
   * rather than a box of its own, so the offset that has to survive a push into the
   * detail view lives here. A no-op when omitted.
   */
  scrollRootRef?: React.RefObject<HTMLElement | null>;
}

/** A rung on the Groups tab's view stack: one group, or a comparison of 2–5. */
type GroupsRung =
  { kind: 'group'; group: GroupSummary } | { kind: 'compare'; groups: GroupSummary[] };

/** Breadcrumb label for a rung pushed onto the view stack. */
const groupCrumbLabel = (rung: GroupsRung): string =>
  rung.kind === 'group' ? rung.group.name : 'Compare';

/** Stable breadcrumb key for a rung pushed onto the view stack. */
const groupCrumbKey = (rung: GroupsRung): string =>
  rung.kind === 'group' ? rung.group.id : `compare:${rung.groups.map((g) => g.id).join(',')}`;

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

  // Sub-navigation: the list stays mounted (hidden) and the detail view renders as
  // its sibling, so nothing the list accumulated is lost on the way back.
  const detailViewRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // A stable stand-in for a caller that supplied no scroller, so the hook is never
  // called conditionally.
  const noScroller = useRef<HTMLElement | null>(null);
  // Set when a push was requested *in order to* read one pane: the detail view
  // opens there rather than on its landing tab, and Members additionally runs its
  // gated analysis instead of waiting for a second click.
  const [panePush, setPanePush] = useState<{
    groupId: string;
    pane: GroupDetailTab;
    memberFilter?: MemberFilter;
    /** A fresh object per navigation, so the rung can tell a second arrival from a re-render. */
    sectionArrival?: InsightsSectionArrival;
  } | null>(null);
  const nav = useViewStack<GroupsRung>({
    rootLabel: 'Groups',
    getLabel: groupCrumbLabel,
    getKey: groupCrumbKey,
    viewRef: detailViewRef,
  });
  // Visible only when this tab is selected *and* no detail view is pushed. The
  // subject is the panel's shared scroller, which is never `display: none` — the
  // offset is clamped rather than destroyed, because the pushed detail view is a
  // different height. `TabPanel`'s preservation of the same node does not collide:
  // that one transitions on a tab switch, this one on a push or pop.
  const captureListScroll = useScrollPreservation(
    scrollRootRef ?? noScroller,
    isActive && nav.isRoot,
  );

  const { groups, loading, loadAllGroups } = loader;
  const { filteredGroups, activeFilterCount } = filters;
  const { selectedGroupIds, selectedGroups } = selection;

  const reloadGroups = useCallback(() => {
    void loadAllGroups(true);
  }, [loadAllGroups]);

  // The list rung's answer to the app-level refresh control. The initial load stays
  // in the header — loading a list you have never loaded is not refreshing it — and
  // only the forced re-walk lives here. Gated on `isActive` like every other fetch:
  // a hidden tab must not own the refresh.
  useRefreshSubject('the groups list', reloadGroups, isActive);
  useReloadAfterSignIn(loader.loadFailure, reloadGroups, isActive);

  // Activation top-up. The background syncs on an Okta page load and on its alarm,
  // but a panel left open across an idle stretch comes back to a list older than the
  // drift interval. Once per activation, a complete snapshot that old asks for the
  // cheapest honest sync — unforced, so `nextSyncMode` picks delta, drift check or
  // nothing. Never while hidden, and never a first load: a list never loaded stays
  // behind "Load All Groups". Silent: the user did not ask for it, so a failure
  // raises no banner and clears none. `lastFullWalkAt` does not move on a delta, so this
  // tab's own last top-up also counts as fresh — one top-up per interval, at most.
  const { complete: snapshotComplete, lastFullWalkAt } = loader;
  const toppedUpRef = useRef(false);
  const lastTopUpAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isActive) {
      toppedUpRef.current = false;
      return;
    }
    if (toppedUpRef.current || loading || targetTabId === null || !oktaOrigin) return;
    if (!snapshotComplete || lastFullWalkAt === null) return;
    const freshAt = Math.max(lastFullWalkAt, lastTopUpAtRef.current ?? 0);
    const now = Date.now();
    if (now - freshAt < DRIFT_CHECK_INTERVAL_MS) return;
    toppedUpRef.current = true;
    lastTopUpAtRef.current = now;
    void loadAllGroups(false, { silent: true });
  }, [isActive, loading, targetTabId, oktaOrigin, snapshotComplete, lastFullWalkAt, loadAllGroups]);

  // Re-resolve the pushed group against the live list so a refresh while drilled in
  // updates the detail view instead of stranding it on the snapshot that was pushed.
  const pushedRung = nav.currentEntry;
  const pushedGroup = pushedRung?.kind === 'group' ? pushedRung.group : undefined;
  const detailGroup = pushedGroup
    ? (groups.find((g) => g.id === pushedGroup.id) ?? pushedGroup)
    : undefined;
  const comparedGroups = pushedRung?.kind === 'compare' ? pushedRung.groups : undefined;

  // The group's whole description — name, type, member count and deep link — from
  // one pure builder, so the header's facts and the address bar never disagree.
  const identity = detailGroup ? groupIdentity(detailGroup) : undefined;

  const { push: pushView } = nav;
  const handleOpenDetail = useCallback(
    (group: GroupSummary) => {
      // `display: none` destroys the scroll box, so bank scrollTop before the push.
      captureListScroll();
      setPanePush(null);
      pushView({ kind: 'group', group });
    },
    [captureListScroll, pushView],
  );

  // Compare pushes a rung, from the list's 2–5 tick or a group rung's picker. The
  // groups are the ones named at the press; the list keeps its ticks underneath.
  const handleCompare = useCallback(
    (picked: GroupSummary[]) => {
      if (picked.length < 2 || picked.length > 5) return;
      captureListScroll();
      pushView({ kind: 'compare', groups: picked });
    },
    [captureListScroll, pushView],
  );

  // A row's "Analyze member source" action: the analysis costs one paginated
  // member read, so it runs in the detail view — the one surface that can show
  // its cost, progress and failure — and banks its result for the row's meter.
  const handleAnalyzeSource = useCallback(
    (group: GroupSummary) => {
      captureListScroll();
      setPanePush({ groupId: group.id, pane: 'members' });
      pushView({ kind: 'group', group });
    },
    [captureListScroll, pushView],
  );

  // Deep-link from anywhere in the panel: when a group id arrives, open that group's
  // detail rung — at the named pane, or the rung's default. A group not in the loaded
  // list triggers a cached load on demand, then this effect runs again.
  const navHandledRef = useRef<string | null>(null);
  const navLoadRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedGroupId) {
      navHandledRef.current = null;
      navLoadRef.current = null;
      return;
    }
    if (navHandledRef.current === selectedGroupId) return;
    const target = groups.find((g) => g.id === selectedGroupId);
    if (!target) {
      // Target isn't in the loaded list. Kick a cached load once so it can appear,
      // then wait for `groups`/`loading` to update and re-run this effect.
      if (!loading && navLoadRef.current !== selectedGroupId) {
        navLoadRef.current = selectedGroupId;
        setSearchMode('cached');
        void loadAllGroups();
      }
      return;
    }
    navHandledRef.current = selectedGroupId;

    // The deep-link contract targets the group's *rung*: pop whatever rung is open
    // (another group's, say) so the arrival is one level deep, then push.
    nav.reset();
    setPanePush(
      selectedGroupPane
        ? {
            groupId: target.id,
            pane: selectedGroupPane,
            memberFilter: selectedGroupMemberFilter,
            sectionArrival:
              selectedGroupPane === 'insights' && selectedGroupSection
                ? { section: selectedGroupSection }
                : undefined,
          }
        : null,
    );
    pushView({ kind: 'group', group: target });
    onGroupSelected?.();
    // Re-running only on id/groups/loading avoids churn from `nav`'s unstable
    // identity while still reacting when a load completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedGroupId,
    selectedGroupPane,
    selectedGroupMemberFilter,
    selectedGroupSection,
    groups,
    loading,
  ]);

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

  // The search field and its filter toggle, built once because they render in two
  // places: inside the strip's `subRow` in cached mode, and on their own in live
  // mode, where there is no selection and so no strip to sit in.
  const searchRow = (
    <div className="flex gap-2">
      <GroupSearchBar
        searchMode={searchMode}
        liveSearchQuery={liveSearch.liveSearchQuery}
        onLiveSearchQueryChange={liveSearch.setLiveSearchQuery}
        searchQuery={filters.searchQuery}
        onSearchQueryChange={filters.setSearchQuery}
        isLiveSearching={liveSearch.isLiveSearching}
      />

      {searchMode === 'cached' && (
        <FilterToggle
          open={showFilters}
          // Counts the sort too, as Apps and Rules do (`docs/component-primitives.md`).
          activeCount={countDisclosedGroupAxes(filters)}
          onToggle={() => setShowFilters((prev) => !prev)}
          size="lg"
        />
      )}
    </div>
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

            {loader.loadFailure ? (
              <ReadFailureAlert
                subject="The groups did not load."
                failure={loader.loadFailure}
                onRetry={reloadGroups}
              />
            ) : searchFailure && searchFailure.code !== 'no-tab' ? (
              <ReadFailureAlert
                subject="The group search did not finish."
                failure={searchFailure}
                onRetry={liveSearch.retryLiveSearch}
                onDismiss={() => setSearchFailure(null)}
              />
            ) : (
              // A failed load or search renders above from its reason code; the
              // message that came with it can be Okta's own text, so it stays unshown.
              error && (
                <AlertMessage
                  message={{ text: error, type: 'danger' }}
                  onDismiss={() => setError(null)}
                />
              )
            )}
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

        {/* Pushed detail view — a sibling of the list, never a replacement for it.
            The animation is decoration only: `useViewStack`'s focus effect runs on
            this same commit, so focus lands here before the first animated frame. */}
        {detailGroup && (
          <div
            ref={detailViewRef}
            tabIndex={-1}
            className={`focus:outline-none ${
              nav.transition === 'pop' ? 'animate-pop-in' : 'animate-push-in'
            }`}
          >
            <GroupDetailView
              group={detailGroup}
              targetTabId={targetTabId}
              oktaOrigin={oktaOrigin}
              onNavigateToRule={onNavigateToRule}
              initialPane={panePush?.groupId === detailGroup.id ? panePush.pane : undefined}
              initialMemberFilter={
                panePush?.groupId === detailGroup.id ? panePush.memberFilter : undefined
              }
              sectionArrival={
                panePush?.groupId === detailGroup.id ? panePush.sectionArrival : undefined
              }
              isActive={isActive}
              onExportGroup={onExportGroup}
              onCompareGroups={handleCompare}
            />
          </div>
        )}

        {/* The pushed comparison rung — a sibling of the list, like the group rung. */}
        {comparedGroups && (
          <div
            ref={detailViewRef}
            tabIndex={-1}
            data-testid="group-comparison-view"
            className={`focus:outline-none ${
              nav.transition === 'pop' ? 'animate-pop-in' : 'animate-push-in'
            }`}
          >
            <GroupComparisonView
              groups={comparedGroups}
              compareGroups={api.compareGroups}
              memberCache={membersCache.groupMembersCache}
              isActive={isActive}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default GroupsTab;
