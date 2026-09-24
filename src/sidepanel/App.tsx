/**
 * @module sidepanel/App
 * @description Root side-panel component: wires page context to the tabbed UI shell.
 *
 * Owns the active-tab selection (persisted to `chrome.storage.local` with legacy-tab
 * migration) and the highlighted rule id, and mounts the shell chrome — {@link ContextBar},
 * {@link TabNavigation}, the per-tab content, {@link ActivityBar}, the ⌘K
 * {@link CommandPalette}, the modal layer ({@link MODAL_LAYER_ID}), and the single
 * session-expiry banner (a 401 is a property of the connection, so it is stated once
 * here rather than on each of nine surfaces) — inside the SchedulerProvider and the
 * panel's one {@link OrgEntityIndexProvider} (`I-033`). App-wide keyboard shortcuts
 * are owned here too ({@link useCommandPalette}), because a `window` listener may not
 * live in a tab.
 *
 * A tab mounts on first activation and stays mounted; inactive ones are hidden via
 * `.tab-content`. Nine live tabs mean nine sets of live effects, so every tab is told
 * whether it is active and gates its own background work on it — no hidden tab issues
 * Okta traffic. The masthead is the exception: `useOktaPageContext` is ungated by tab
 * because {@link ContextBar} renders above the rail on every tab, and gating it on one
 * would leave it describing a page the browser left minutes ago. The `document.hidden`
 * gate lives inside `useOktaTabContext`, so a hidden panel still probes nothing.
 *
 * There is exactly **one** `useOktaTabContext` instance in the panel, reached through
 * `useOktaPageContext`; `useGroupContext` is a selector over its result. Nothing
 * selects between a live identity and a held one, so no surface can disagree with
 * another about which entity the panel is on.
 */
import React, { useState, useEffect, useCallback, useMemo, useRef, lazy } from 'react';
import ContextBar from './components/ContextBar';
import AlertMessage from './components/shared/AlertMessage';
import PageHeader from './components/shared/PageHeader';
import { MODAL_LAYER_ID } from './components/shared/Modal';
import TabNavigation from './components/TabNavigation';
import TabPanel from './components/TabPanel';
import CommandPalette from './components/CommandPalette';
import { useCommandPalette } from './hooks/useCommandPalette';
import { useWelcomeGate } from './hooks/useWelcomeGate';
import WelcomeView from './components/welcome/WelcomeView';
import { migrateLegacyTabId, type TabType } from './tabs';
import { FEATURE_FLAGS } from './featureFlags';
import HomeTab from './components/HomeTab';
import type { ExportRequest } from './components/export';
import type { GroupDetailTab } from './components/groups/detail/GroupDetailView';
import { viewFor, type ListViewRequest, type ListViewTab } from './listViewRequest';
import ActivityBar from './components/ActivityBar';

// Code-split the non-default tabs so the initial load only ships the Home tab.
// Each chunk is fetched on first activation, behind that tab's own Suspense
// boundary in `TabPanel`. ExportTab is a named export, so it is re-shaped into a
// default export for React.lazy.
const RulesTab = lazy(() => import('./components/RulesTab'));
const UsersTab = lazy(() => import('./components/UsersTab'));
const GroupsTab = lazy(() => import('./components/GroupsTab'));
const AppsTab = lazy(() => import('./components/AppsTab'));
const AuthPoliciesTab = lazy(() => import('./components/AuthPoliciesTab'));
const ExportTab = lazy(() => import('./components/export').then((m) => ({ default: m.ExportTab })));
const ApiExplorerTab = lazy(() => import('./components/ApiExplorerTab'));
const AuditLogViewer = lazy(() => import('./components/AuditLogViewer'));
const SelectionTab = lazy(() => import('./components/selection/SelectionTab'));
import { useGroupContext } from './hooks/useGroupContext';
import { useOktaPageContext } from './hooks/useOktaPageContext';
import { useSessionExpiry } from './hooks/useSessionExpiry';
import { useAppRefresh } from './hooks/useRefreshSubject';
import { useEntityHandoff } from './hooks/useEntityHandoff';
import { selectionStore } from './selection/selectionStore';
import type { JumpKind } from './hooks/useJumpResolver';
import type { TabEntity } from './hooks/useHoleCandidates';
import { SchedulerProvider } from './contexts/SchedulerContext';
import { NavigationProvider } from './contexts/NavigationContext';
import { OrgEntityIndexProvider } from './contexts/OrgEntityIndexContext';
/** Storage key under which the last-active tab is persisted in `chrome.storage.local`. */
const SELECTED_TAB_KEY = 'okta_unbound_selected_tab';

/**
 * Storage keys retired features left behind, removed once on boot.
 *
 * `chrome.storage` is plaintext, so a key nothing can reach any more is one org's
 * names readable on disk indefinitely, for no reader. The group-collections key
 * was never scoped by org, so it is dropped rather than converted — there is no
 * honest way to decide which org an unscoped collection belonged to.
 */
const RETIRED_STORAGE_KEYS = ['okta_unbound_pinned_context', 'okta_unbound_group_collections'];

/**
 * Root application shell for the Okta Unbound side panel.
 *
 * Restores the saved tab on mount (migrating retired tab ids such as
 * `dashboard`/`operations`/`undo` to their current equivalents), routes tab
 * changes, and supports cross-tab navigation to a specific rule via
 * `handleNavigateToRule`.
 */
const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabType>('home');
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [groupNav, setGroupNav] = useState<{ id: string; pane?: GroupDetailTab } | null>(null);
  // A one-shot request to open a specific user in the Users tab (e.g. from the
  // a jump into a user); cleared by the tab once consumed.
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  // One-shot requests to open a specific app or policy on its own tab (from the
  // ⌘K palette's entity search); cleared by the tab once consumed.
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [selectedPolicyId, setSelectedPolicyId] = useState<string | null>(null);
  // A one-shot request to open the Export tab pre-scoped (e.g. from the group
  // a detail rung's export action); cleared by the tab once consumed.
  const [exportRequest, setExportRequest] = useState<ExportRequest | null>(null);
  const [listViewRequest, setListViewRequest] = useState<ListViewRequest | null>(null);
  // Tabs that have been activated at least once, and are therefore mounted. Kept
  // as state (not a ref) so first activation triggers the render that mounts the
  // tab; every path that sets `activeTab` funnels through the effect below, so
  // deep links and the persisted-tab restore mount their target too.
  const [mountedTabs, setMountedTabs] = useState<ReadonlySet<TabType>>(
    () => new Set<TabType>(['home']),
  );
  useEffect(() => {
    setMountedTabs((prev) => (prev.has(activeTab) ? prev : new Set(prev).add(activeTab)));
  }, [activeTab]);

  // The one element that actually scrolls (see the JSX below). Handed to every
  // `TabPanel` so each can bank and restore its own offset on it.
  const scrollRootRef = useRef<HTMLDivElement>(null);

  // The ⌘K jump-to palette. The shortcut listener lives here and nowhere else:
  // every tab is mounted at once, so a `window` listener registered inside a tab
  // would fire once per mounted tab.
  const jumpPalette = useCommandPalette();

  // The first-run welcome. Three-valued: while the flag is still being read the
  // shell area renders nothing, so neither the welcome nor the rail flashes.
  const welcome = useWelcomeGate();

  // The panel's one page-context engine: one tab lookup, one `getOktaOrigin`, one
  // entity probe and one connection latch per navigation, feeding both the
  // ContextBar masthead and every feature tab. Always on — see the module header
  // for why it is not tab-gated.
  const page = useOktaPageContext();
  // The same engine, narrowed to "the group on screen" for tab targeting and
  // connection health. A pure selector, not a second probe.
  const { groupInfo, connectionStatus, targetTabId, error, isLoading, oktaOrigin } =
    useGroupContext(page);

  // Drop what retired features left behind. Fire-and-forget and unconditional:
  // `remove` on an absent key is a no-op, so this costs one call on a cold panel
  // and nothing thereafter.
  useEffect(() => {
    chrome.storage.local.remove(RETIRED_STORAGE_KEYS);
  }, []);

  // Tell the selection basket which org it belongs to: it holds ids that would
  // not resolve in another org, so the store empties itself on a change of
  // origin. A first origin resolving from `null` is the connection settling, not
  // a move, and keeps whatever has been ticked.
  useEffect(() => {
    selectionStore.setOrigin(oktaOrigin ?? null);
  }, [oktaOrigin]);

  // The context the feature tabs operate on: the live always-on tab context, so
  // the tabs keep a live tab id regardless of which tab is on screen.
  const tabContext = {
    targetTabId,
    currentGroupId: groupInfo?.groupId,
    oktaOrigin,
  };

  /**
   * The live tab's entity, in the one shape a path hole cares about: a kind, an
   * id, and something to call it. Built here because this is where the page is
   * detected; the Explorer takes it as a prop rather than detecting it again.
   */
  const tabEntity: TabEntity | null =
    page.pageType === 'group' && page.groupInfo
      ? { kind: 'group', id: page.groupInfo.groupId, label: page.groupInfo.groupName }
      : page.pageType === 'user' && page.userInfo
        ? { kind: 'user', id: page.userInfo.userId, label: page.userInfo.userName }
        : page.pageType === 'app' && page.appInfo
          ? {
              kind: 'app',
              id: page.appInfo.appId,
              label: page.appInfo.appLabel ?? page.appInfo.appName,
            }
          : page.pageType === 'policy' && page.policyInfo
            ? {
                kind: 'policy',
                id: page.policyInfo.policyId,
                label: page.policyInfo.policyName ?? page.policyInfo.policyId,
              }
            : null;

  const entityName =
    page.pageType === 'group'
      ? (page.groupInfo?.groupName ?? undefined)
      : page.pageType === 'user'
        ? (page.userInfo?.userName ?? undefined)
        : page.pageType === 'app'
          ? (page.appInfo?.appName ?? undefined)
          : page.pageType === 'policy'
            ? (page.policyInfo?.policyName ?? undefined)
            : undefined;

  // Re-probe the context engine. Fired and voided — the hook owns its own error
  // handling and never rejects.
  const refetchPageContext = page.refetch;
  const handleRefreshAll = useCallback(() => {
    void refetchPageContext();
  }, [refetchPageContext]);

  // The panel's one refresh. Its subject is whatever the panel is showing: the
  // rung on screen registers what "again" means for itself, and this composes that
  // with the context re-probe above. Both halves always run.
  const { subjectName: refreshSubjectName, refresh: handleRefresh } =
    useAppRefresh(refetchPageContext);

  // Reconnect: reload the Okta tab so a fresh content script is injected, then
  // re-detect. Used when the connection is genuinely down (e.g. the script was
  // orphaned by an extension reload). The onUpdated('complete') listeners re-probe
  // once the page reloads; refetch nudges it along.
  const handleReconnect = () => {
    if (targetTabId != null) {
      chrome.tabs.reload(targetTabId, {}, () => {
        void chrome.runtime.lastError; // tab may be gone; ignore
        handleRefreshAll();
      });
    } else {
      handleRefreshAll();
    }
  };

  // Load saved tab preference on mount with legacy migration
  useEffect(() => {
    chrome.storage.local.get([SELECTED_TAB_KEY], (result) => {
      if (result[SELECTED_TAB_KEY]) {
        const savedTab = result[SELECTED_TAB_KEY] as string;
        const migratedTab = migrateLegacyTabId(savedTab);

        setActiveTab(migratedTab);
        if (migratedTab !== savedTab) {
          chrome.storage.local.set({ [SELECTED_TAB_KEY]: migratedTab });
        }
      }
    });
  }, []);

  const handleTabChange = (tab: TabType, selectedRuleId?: string) => {
    setActiveTab(tab);
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: tab });

    if (tab === 'rules' && selectedRuleId) {
      setSelectedRuleId(selectedRuleId);
    }
  };

  // Routes through the same handler every other destination does, so the basket's
  // section is persisted and restored like any other.
  const handleOpenSelection = () => {
    handleTabChange('selection');
  };

  // The five cross-entity jumps. Wrapped in `useCallback` so `navigationHandlers`
  // below keeps a stable identity — `NavigationProvider` memoizes on it.
  const handleNavigateToRule = useCallback((ruleId: string) => {
    setSelectedRuleId(ruleId);
    setActiveTab('rules');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'rules' });
  }, []);

  // `pane` opens the group *at* a detail rung (Home's MFA launcher asks for
  // `'insights'`); every other caller omits it and lands on the row as before.
  const handleNavigateToGroup = useCallback((groupId: string, pane?: GroupDetailTab) => {
    setGroupNav({ id: groupId, pane });
    setActiveTab('groups');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'groups' });
  }, []);

  const handleNavigateToUser = useCallback((userId: string) => {
    setSelectedUserId(userId);
    setActiveTab('users');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'users' });
  }, []);

  const handleNavigateToApp = useCallback((appId: string) => {
    setSelectedAppId(appId);
    setActiveTab('apps');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'apps' });
  }, []);

  const handleNavigateToPolicy = useCallback((policyId: string) => {
    setSelectedPolicyId(policyId);
    setActiveTab('policies');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'policies' });
  }, []);

  /**
   * What `EntityLink` can reach — every `EntityType` has a handler.
   *
   * `apps` and `policies` are flat filtered lists rather than detail rungs, so
   * navigating to one means arriving with the list filtered to it.
   */
  const navigationHandlers = useMemo(
    () => ({
      rule: handleNavigateToRule,
      group: handleNavigateToGroup,
      user: handleNavigateToUser,
      app: handleNavigateToApp,
      policy: handleNavigateToPolicy,
    }),
    [
      handleNavigateToRule,
      handleNavigateToGroup,
      handleNavigateToUser,
      handleNavigateToApp,
      handleNavigateToPolicy,
    ],
  );

  /*
    The handoff offer: the live Okta tab is on something the panel can open, so
    the masthead's identity region offers to open it. Reachability is asked, never
    assumed — a kind with no handler must not be offered. `admin` and `unknown`
    have no entity at all and are filtered inside the hook.
  */
  const canNavigateToKind = useCallback(
    (kind: JumpKind) => typeof navigationHandlers[kind] === 'function',
    [navigationHandlers],
  );
  const navigateToKind = useCallback(
    (kind: JumpKind, id: string) => navigationHandlers[kind]?.(id),
    [navigationHandlers],
  );
  const handoff = useEntityHandoff({
    page,
    canNavigateTo: canNavigateToKind,
    navigateTo: navigateToKind,
  });

  // Open the Export tab pre-scoped to a descriptor + context entity (deep-linked
  // from an entity's page-level export action).
  const handleNavigateToExport = (request: ExportRequest) => {
    setExportRequest(request);
    setActiveTab('export');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'export' });
  };

  const handleExportGroup = (groupId: string, groupName: string) =>
    handleNavigateToExport({
      descriptorId: 'group-memberships',
      contextId: groupId,
      contextLabel: groupName,
    });

  /**
   * The Rules rung's *Export rules* verb.
   *
   * No context id: the Group Rules descriptor is whole-org and carries
   * `filter: { kind: 'none' }`, so it fetches its own rows rather than exporting whatever
   * the Rules tab happens to have loaded. That is why the strip never disables the verb.
   */
  const handleExportRules = () => handleNavigateToExport({ descriptorId: 'group-rules' });

  /**
   * Open a list tab with one filter already applied — how the Home card's
   * sub-counts ("31 empty", "4 paused") turn into the list they describe. The tab
   * clears the request through its own `onListViewConsumed`.
   */
  const handleOpenListView = useCallback((request: ListViewRequest) => {
    setListViewRequest(request);
    setActiveTab(request.tab);
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: request.tab });
  }, []);

  const clearListViewRequest = useCallback(() => setListViewRequest(null), []);

  /**
   * Open a list tab unfiltered — the org card's headline counts. Clears any
   * pending request, so a filter left over from a sub-count press does not
   * survive into a whole-list request.
   */
  const handleOpenTab = useCallback((tab: ListViewTab) => {
    setListViewRequest(null);
    setActiveTab(tab);
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: tab });
  }, []);

  /**
   * Render one tab panel: nothing until the tab has been activated once, then a
   * permanently mounted {@link TabPanel} — visibility, its own Suspense boundary,
   * and its own slice of the shared root scroller's offset all live in there.
   *
   * @param tab - The tab this panel hosts.
   * @param content - Builds the tab's element, given whether it is currently active.
   */
  const renderTabPanel = (tab: TabType, content: (isActive: boolean) => React.ReactNode) => {
    if (!mountedTabs.has(tab)) return null;
    const isActive = tab === activeTab;
    return (
      <TabPanel isActive={isActive} scrollRef={scrollRootRef}>
        {content(isActive)}
      </TabPanel>
    );
  };

  return (
    <SchedulerProvider>
      {/* Publishes the cross-entity jumps above to the whole tree, so an
          `EntityLink` at any depth can navigate without a prop chain. */}
      <NavigationProvider handlers={navigationHandlers}>
        {/* The panel's one mount of the org snapshot index — Home and the ⌘K
          palette are siblings, so only the shell can serve both (`I-033`).
          Export reads this snapshot too and is NOT added to `enabled`: the flag
          gates the *sync*, not the read. */}
        <OrgEntityIndexProvider
          oktaOrigin={tabContext.oktaOrigin ?? null}
          targetTabId={tabContext.targetTabId ?? null}
          enabled={activeTab === 'home' || jumpPalette.isOpen}
        >
          {/* The welcome stands in for the whole shell until it is dismissed, and
          nothing stands in for it while the flag is still being read. */}
          {welcome.state === 'unseen' && (
            <WelcomeView
              connectionStatus={connectionStatus}
              oktaOrigin={tabContext.oktaOrigin}
              onOpenGuide={welcome.openGuide}
              onDismiss={welcome.dismiss}
            />
          )}

          {/* The shell does not scroll: it is a full-height flex column holding the
          top chrome and, below it, the one scroller. The scrollbar therefore starts
          where the content does, rather than claiming ~15px beside `ContextBar` and
          the tab rail. */}
          {welcome.state === 'seen' && (
            <div className="flex flex-col h-screen overflow-hidden bg-canvas">
              <ContextBar
                pageType={page.pageType}
                entityName={entityName}
                connectionStatus={connectionStatus}
                isLoading={isLoading}
                error={error}
                onRefresh={handleRefresh}
                refreshSubjectName={refreshSubjectName}
                onReconnect={handleReconnect}
                handoff={handoff.offer}
                onAcceptHandoff={handoff.accept}
                onDismissHandoff={handoff.dismiss}
                onOpenSelection={handleOpenSelection}
              />

              {/* One statement, once, for a fact that belongs to the connection
              rather than to any one surface. It sits beside `ContextBar` because
              that is where the connection is already described (`D-007b`). */}
              <SessionExpiryNotice targetTabId={tabContext.targetTabId ?? null} />

              {/* The rail's trailing ⌘K button is the only visible route to the two
              rail-hidden sections, so it opens the same palette state the chord
              toggles — `open`, not a second `useCommandPalette()`. */}
              <TabNavigation
                activeTab={activeTab}
                onTabChange={handleTabChange}
                onOpenCommandPalette={jumpPalette.open}
              />

              {/* `flex-1 min-h-0` + `overflow-y-auto` make *this* div the scroller, not
            the document and not the shell — every root-scrolling tab shares it,
            which is why each `TabPanel` needs the ref to preserve its own offset
            across a tab switch. `min-h-0` because a flex item's default
            `min-height: auto` would let it grow past the shell rather than scroll.

            `overflow-anchor: none` because scroll anchoring and the sticky stack are
            incompatible here: a pinned `PageHeader` collapses its identity region,
            Chrome reads the lost height as content shifting and pulls `scrollTop`
            back, which un-pins the header — an oscillation for anyone scrolling
            slowly. Every height change in this scroller is driven by scroll position,
            so there is nothing for anchoring to protect. */}
              {/* The bottom reserve is the `ActivityBar`'s own measured height, published
            as `--activity-h` (the mechanism `PageHeader` uses for `--header-h`). The
            bar is `fixed`, so without a reserve it paints over the last rung of every
            list. The 36px fallback is the condensed bar's height — what the variable
            resolves to without a `ResizeObserver` (jsdom), and the state the bar boots
            into elsewhere. */}
              <div
                ref={scrollRootRef}
                data-testid="app-scroll-root"
                className="flex flex-col flex-1 min-h-0 overflow-y-auto [overflow-anchor:none] pb-[var(--activity-h,36px)]"
              >
                {/* Each tab mounts on first activation and is hidden — never unmounted —
              thereafter, so its local state survives leaving the tab. */}
                {renderTabPanel('home', (isActive) => (
                  <HomeTab
                    isActive={isActive}
                    targetTabId={tabContext.targetTabId ?? null}
                    oktaOrigin={tabContext.oktaOrigin ?? undefined}
                    onOpenListView={handleOpenListView}
                    onOpenTab={handleOpenTab}
                    onScanGroupMfa={(id) => handleNavigateToGroup(id, 'insights')}
                  />
                ))}
                {renderTabPanel('rules', (isActive) => (
                  <RulesTab
                    isActive={isActive}
                    targetTabId={tabContext.targetTabId ?? undefined}
                    currentGroupId={tabContext.currentGroupId}
                    oktaOrigin={tabContext.oktaOrigin ?? undefined}
                    selectedRuleId={selectedRuleId}
                    onRuleSelected={() => setSelectedRuleId(null)}
                    onNavigateToGroup={handleNavigateToGroup}
                    onExportRules={handleExportRules}
                    scrollRootRef={scrollRootRef}
                    listView={viewFor(listViewRequest, 'rules')}
                    onListViewConsumed={clearListViewRequest}
                  />
                ))}
                {renderTabPanel('users', (isActive) => (
                  <UsersTab
                    isActive={isActive}
                    targetTabId={tabContext.targetTabId ?? undefined}
                    currentGroupId={tabContext.currentGroupId}
                    selectedUserId={selectedUserId}
                    onUserSelected={() => setSelectedUserId(null)}
                  />
                ))}
                {renderTabPanel('groups', (isActive) => (
                  <GroupsTab
                    isActive={isActive}
                    // The rung's list scrolls this, not a box of its own, so the
                    // offset that survives a push into a group's detail view lives
                    // here.
                    scrollRootRef={scrollRootRef}
                    targetTabId={tabContext.targetTabId ?? null}
                    oktaOrigin={tabContext.oktaOrigin ?? undefined}
                    onNavigateToRule={handleNavigateToRule}
                    selectedGroupId={groupNav?.id ?? null}
                    selectedGroupPane={groupNav?.pane}
                    onGroupSelected={() => setGroupNav(null)}
                    // The descriptor-driven Export Engine route. Without it the
                    // drilled-in group's "Export members" greys itself out.
                    onExportGroup={handleExportGroup}
                    listView={viewFor(listViewRequest, 'groups')}
                    onListViewConsumed={clearListViewRequest}
                  />
                ))}
                {renderTabPanel('apps', (isActive) => (
                  <AppsTab
                    isActive={isActive}
                    targetTabId={tabContext.targetTabId ?? null}
                    oktaOrigin={tabContext.oktaOrigin ?? undefined}
                    listView={viewFor(listViewRequest, 'apps')}
                    onListViewConsumed={clearListViewRequest}
                    selectedAppId={selectedAppId}
                    onAppSelected={() => setSelectedAppId(null)}
                  />
                ))}
                {renderTabPanel('policies', (isActive) => (
                  <AuthPoliciesTab
                    isActive={isActive}
                    targetTabId={tabContext.targetTabId ?? undefined}
                    oktaOrigin={tabContext.oktaOrigin ?? undefined}
                    selectedPolicyId={selectedPolicyId}
                    onPolicySelected={() => setSelectedPolicyId(null)}
                  />
                ))}
                {renderTabPanel('export', (isActive) => (
                  <ExportTab
                    isActive={isActive}
                    targetTabId={tabContext.targetTabId ?? undefined}
                    oktaOrigin={tabContext.oktaOrigin ?? undefined}
                    exportRequest={exportRequest}
                    onExportRequestConsumed={() => setExportRequest(null)}
                  />
                ))}
                {FEATURE_FLAGS.explorer &&
                  renderTabPanel('explorer', (isActive) => (
                    <ApiExplorerTab
                      isActive={isActive}
                      targetTabId={tabContext.targetTabId ?? null}
                      oktaOrigin={tabContext.oktaOrigin ?? undefined}
                      tabEntity={tabEntity}
                    />
                  ))}
                {renderTabPanel('history', (isActive) => (
                  <div
                    className="tab-content active"
                    style={{ fontFamily: 'var(--font-primary)', padding: 0 }}
                  >
                    <PageHeader title="Audit Log" subtitle="View history of actions performed" />
                    <div className="max-w-7xl mx-auto px-6 py-6">
                      <AuditLogViewer
                        isActive={isActive}
                        targetTabId={tabContext.targetTabId ?? null}
                      />
                    </div>
                  </div>
                ))}
                {/* Rail-hidden, like Explorer and History — but reached from
                `ContextBar`'s Selection count as well as ⌘K, because the count is
                the thing that tells you there is anything here (ADR-0005). */}
                {renderTabPanel('selection', (isActive) => (
                  <SelectionTab
                    isActive={isActive}
                    oktaOrigin={tabContext.oktaOrigin ?? undefined}
                    targetTabId={tabContext.targetTabId ?? null}
                  />
                ))}

                <ActivityBar />
              </div>
            </div>
          )}

          {/* Rendered outside the scroll root: it is a viewport-fixed overlay, not
          part of any tab's scrollable content. Selecting a result goes through
          the same `handleTabChange` the icon rail calls. */}
          <CommandPalette
            isOpen={jumpPalette.isOpen}
            onClose={jumpPalette.close}
            onOpenGuide={welcome.openGuide}
            onShowWelcome={welcome.showAgain}
            activeTab={activeTab}
            onSelect={handleTabChange}
            targetTabId={tabContext.targetTabId ?? null}
            oktaOrigin={tabContext.oktaOrigin}
          />

          {/* The modal layer: every `Modal` overlay in the panel portals in here.
          It must stay the **last** node in the shell — `ActivityBar` is a
          `fixed bottom-0 z-50` band sharing the top of the z-index ladder with
          `Modal`, so only source order keeps it from painting over an open modal's
          footer actions (D-009). See `components/shared/Modal.tsx` for the ladder. */}
          <div id={MODAL_LAYER_ID} />
        </OrgEntityIndexProvider>
      </NavigationProvider>
    </SchedulerProvider>
  );
};

/**
 * The masthead banner for an expired Okta session (`D-007b`).
 *
 * A component rather than a branch in `App` because it must read
 * `SchedulerProvider`, which `App`'s own body sits above. It carries no control:
 * recovery is evidence-driven, and the scheduler unpublishes the tab — unmounting
 * this banner — the moment a request for it succeeds.
 *
 * @param props.targetTabId - The Okta tab the panel is driving, or `null`.
 */
const SessionExpiryNotice: React.FC<{ targetTabId: number | null }> = ({ targetTabId }) => {
  const expired = useSessionExpiry(targetTabId);
  if (!expired) return null;

  return (
    <div className="px-(--sp-gutter) pt-(--sp-card)">
      <AlertMessage
        message={{
          type: 'danger',
          text: 'Your Okta session has expired. Sign in again in the Okta tab — the panel has stopped sending requests and picks up again on its own once Okta answers.',
        }}
      />
    </div>
  );
};

export default App;
