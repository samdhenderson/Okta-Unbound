/**
 * @module sidepanel/App
 * @description Root side-panel component: wires page context to the tabbed UI shell.
 *
 * Owns the active-tab selection (persisted to `chrome.storage.local` with legacy-tab
 * migration) and the highlighted rule id, and mounts the shell chrome — the panel top
 * ({@link PanelTopChrome}: the Menu button and its launchpad, the Okta context, the
 * selection count and Refresh, over the path line with Back), the per-tab content,
 * {@link ActivityBar}, and the modal layer ({@link MODAL_LAYER_ID}) — inside the
 * SchedulerProvider and the panel's one {@link OrgEntityIndexProvider} (`I-033`), with
 * the {@link PanelAddressProvider} the active tab's header publishes its address to and
 * the {@link PanelHistoryProvider} that keeps Back's places in memory. An expired session
 * is stated once, in the panel top's Okta context, because a 401 is a property of the
 * connection rather than of any one surface. App-wide keyboard shortcuts are owned here too
 * ({@link useCommandPalette}, whose ⌘K opens the launchpad), because a `window`
 * listener may not live in a tab.
 *
 * A tab mounts on first activation and stays mounted; inactive ones are hidden via
 * `.tab-content`. Nine live tabs mean nine sets of live effects, so every tab is told
 * whether it is active and gates its own background work on it — no hidden tab issues
 * Okta traffic. The panel top is the exception: `useOktaPageContext` is ungated by tab
 * because the Okta context and its offer report the live Okta tab on every section,
 * and gating it on one would leave them describing a page the browser left minutes
 * ago. The `document.hidden` gate lives inside `useOktaTabContext`, so a hidden panel
 * still probes nothing.
 *
 * There is exactly **one** `useOktaTabContext` instance in the panel, reached through
 * `useOktaPageContext`; `useGroupContext` is a selector over its result. Nothing
 * selects between a live identity and a held one, so no surface can disagree with
 * another about which entity the panel is on.
 */
import React, { useState, useEffect, useCallback, useMemo, useRef, lazy } from 'react';
import PageHeader from './components/shared/PageHeader';
import { MODAL_LAYER_ID } from './components/shared/Modal';
import TabPanel from './components/TabPanel';
import PanelTopChrome from './components/panelTop/PanelTopChrome';
import { useLaunchpad } from './components/panelTop/useLaunchpad';
import { useCommandPalette } from './hooks/useCommandPalette';
import { useFirstRun } from './hooks/useFirstRun';
import { usePanelTopIntro } from './components/panelTop/usePanelTopIntro';
import { migrateLegacyTabId, type TabType } from './tabs';
import { FEATURE_FLAGS } from './featureFlags';
import HomeTab from './components/HomeTab';
import type { ExportRequest } from './components/export';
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
import { useSessionRecheck } from './hooks/useSessionRecheck';
import { useAppRefresh } from './hooks/useRefreshSubject';
import { useEntityHandoff } from './hooks/useEntityHandoff';
import { selectionStore } from './selection/selectionStore';
import type { JumpKind } from './hooks/useJumpResolver';
import type { TabEntity } from './hooks/useHoleCandidates';
import { SchedulerProvider } from './contexts/SchedulerContext';
import {
  NavigationProvider,
  type AppDestination,
  type GroupDestination,
  type RuleDestination,
  type UserDestination,
  type UsersReport,
} from './contexts/NavigationContext';
import type { RuleBuilderSeed } from './components/rules/builder/ruleBuilderSeed';
import { OrgEntityIndexProvider } from './contexts/OrgEntityIndexContext';
import { PanelAddressProvider } from './contexts/PanelAddressContext';
import { OktaIntentProvider } from './contexts/OktaIntentContext';
import { PanelHistoryProvider } from './contexts/PanelHistoryContext';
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
 * Root application shell for the Unbound for Okta side panel.
 *
 * Restores the saved tab on mount (migrating retired tab ids such as
 * `dashboard`/`operations`/`undo` to their current equivalents), routes tab
 * changes, and supports cross-tab navigation to a specific rule via
 * `handleNavigateToRule`.
 */
const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabType>('home');
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  // Where inside the selected rule to land; spent with the selection.
  const [ruleDestination, setRuleDestination] = useState<RuleDestination | undefined>(undefined);
  const [groupNav, setGroupNav] = useState<({ id: string } & GroupDestination) | null>(null);
  // A one-shot request to open the Rules tab's builder on a seeded new rule (a group's
  // Create feeding rule, Home's Build); cleared by the tab once consumed.
  const [ruleSeed, setRuleSeed] = useState<RuleBuilderSeed | null>(null);
  // A one-shot request to open a specific user in the Users tab (e.g. from the
  // a jump into a user); cleared by the tab once consumed.
  const [userNav, setUserNav] = useState<{ id: string; destination?: UserDestination } | null>(
    null,
  );
  // One-shot requests to open a specific app or policy on its own tab (from the
  // launchpad's entity search); cleared by the tab once consumed.
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  // Where inside the selected app to land; spent with the selection.
  const [appDestination, setAppDestination] = useState<AppDestination | undefined>(undefined);
  const [selectedPolicyId, setSelectedPolicyId] = useState<string | null>(null);
  // A one-shot request to open the Export tab pre-scoped (e.g. from the group
  // a detail rung's export action); cleared by the tab once consumed.
  const [exportRequest, setExportRequest] = useState<ExportRequest | null>(null);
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

  // The first-run show (ADR-0012): the panel top's intro, under its one flag; and
  // the invitation to the guide above Home's tasks. Read here because ⌘K replays
  // both, and the intro gates the launchpad.
  const firstRun = useFirstRun();
  const intro = usePanelTopIntro({
    pending: firstRun.intro === 'unknown' ? null : firstRun.intro === 'play',
  });
  const introDone = intro.phase === 'done';
  // The intro is retired once it has finished, been skipped, or landed at rest
  // under reduced motion. A panel closed mid-intro plays it again next time.
  const { intro: introFlag, markIntroPlayed } = firstRun;
  useEffect(() => {
    if (introFlag === 'play' && introDone) markIntroPlayed();
  }, [introFlag, introDone, markIntroPlayed]);

  // The launchpad — the Menu button's menu and the panel's search. Owned here because the
  // org snapshot's provider, above every tab, reads whether it is open. Closed to
  // every opener until the intro has finished.
  const launchpad = useLaunchpad({ disabled: !introDone });
  const { toggle: toggleLaunchpad } = launchpad;
  // The ⌘K listener lives here and nowhere else: every tab is mounted at once, so a
  // `window` listener registered inside a tab would fire once per mounted tab.
  useCommandPalette({ onChord: () => toggleLaunchpad({ focusSearch: true }) });

  // The panel's one page-context engine: one tab lookup, one `getOktaOrigin`, one
  // entity probe and one connection latch per navigation, feeding both the
  // panel top's mark and offer and every feature tab. Always on — see the module header
  // for why it is not tab-gated.
  const page = useOktaPageContext();
  // The same engine, narrowed to "the group on screen" for tab targeting and
  // connection health. A pure selector, not a second probe.
  const { groupInfo, targetTabId, oktaOrigin } = useGroupContext(page);
  // A tab held as signed out is re-asked once each time a page probe lands, so
  // signing back in (which reloads the tab) clears "Signed out" through the scheduler.
  useSessionRecheck(page);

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

  // Sign in: the reload Reconnect does, and the Okta tab brought to the front, since
  // the sign-in happens there. `tabs.update` with `active` needs no permission.
  const handleSignIn = () => {
    if (targetTabId != null) {
      chrome.tabs.update(targetTabId, { active: true }, () => {
        void chrome.runtime.lastError; // tab may be gone; ignore
      });
    }
    handleReconnect();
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

  // The panel's Back shows a section, then puts its rung back. Stable, so Back's
  // handler keeps its identity across renders.
  const showSection = useCallback((tab: TabType) => {
    setActiveTab(tab);
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: tab });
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

  // The cross-entity jumps, and the seeded new rule. Wrapped in `useCallback` so `navigationHandlers`
  // below keeps a stable identity — `NavigationProvider` memoizes on it.
  const handleNavigateToRule = useCallback((ruleId: string, destination?: RuleDestination) => {
    setSelectedRuleId(ruleId);
    setRuleDestination(destination);
    setActiveTab('rules');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'rules' });
  }, []);

  const handleDraftRule = useCallback((seed: RuleBuilderSeed) => {
    setRuleSeed(seed);
    setActiveTab('rules');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'rules' });
  }, []);
  const clearRuleSeed = useCallback(() => setRuleSeed(null), []);

  const [usersReport, setUsersReport] = useState<UsersReport | null>(null);
  const handleOpenUsersReport = useCallback((report: UsersReport) => {
    setUsersReport(report);
    setActiveTab('users');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'users' });
  }, []);
  const clearUsersReport = useCallback(() => setUsersReport(null), []);

  // A destination's `pane` opens the group *at* a detail rung; a plain link omits
  // it and lands on the row as before.
  const handleNavigateToGroup = useCallback((groupId: string, destination?: GroupDestination) => {
    setGroupNav({ id: groupId, ...destination });
    setActiveTab('groups');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'groups' });
  }, []);

  const handleNavigateToUser = useCallback((userId: string, destination?: UserDestination) => {
    setUserNav({ id: userId, destination });
    setActiveTab('users');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'users' });
  }, []);

  const handleNavigateToApp = useCallback((appId: string, destination?: AppDestination) => {
    setSelectedAppId(appId);
    setAppDestination(destination);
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
      ruleDraft: handleDraftRule,
      usersReport: handleOpenUsersReport,
      group: handleNavigateToGroup,
      user: handleNavigateToUser,
      app: handleNavigateToApp,
      policy: handleNavigateToPolicy,
    }),
    [
      handleNavigateToRule,
      handleDraftRule,
      handleOpenUsersReport,
      handleNavigateToGroup,
      handleNavigateToUser,
      handleNavigateToApp,
      handleNavigateToPolicy,
    ],
  );

  /*
    The handoff offer: the live Okta tab is on something the panel can open, so
    the panel top folds down an offer to open it. Reachability is asked, never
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
        {/* The panel's one mount of the org snapshot index — Home and the
          launchpad's search are siblings, so only the shell can serve both (`I-033`).
          Export reads this snapshot too and is NOT added to `enabled`: the flag
          gates the *sync*, not the read. */}
        <OrgEntityIndexProvider
          oktaOrigin={tabContext.oktaOrigin ?? null}
          targetTabId={tabContext.targetTabId ?? null}
          enabled={activeTab === 'home' || launchpad.isOpen}
        >
          {/* Holds the active tab's address, which each tab's `PageHeader` publishes
          while its tab is the visible one, and the panel top's address bar reads. */}
          <PanelAddressProvider>
            {/* Okta actions anywhere in the panel report hover and focus here; the
          panel top's Okta ring answers while one is pointed at. */}
            <OktaIntentProvider>
              {/* The panel's Back: a memory-only history of the places the reader
          left, fed by the address above and armed by a gesture inside the shell. */}
              <PanelHistoryProvider onNavigate={showSection}>
                {/* The shell does not scroll: it is a full-height flex column holding the
          top chrome and, below it, the one scroller. The scrollbar therefore starts
          where the content does, rather than claiming ~15px beside the panel top. */}
                {
                  // `data-intro` reaches the rungs' facts rows (`.intro-reveal`), which
                  // fade in at the intro's reveal with the panel top's address.
                  <div
                    className="flex flex-col h-screen overflow-hidden bg-canvas"
                    data-intro={intro.phase}
                  >
                    <PanelTopChrome
                      page={page}
                      targetTabId={tabContext.targetTabId ?? null}
                      oktaOrigin={tabContext.oktaOrigin ?? null}
                      activeTab={activeTab}
                      onSelectSection={handleTabChange}
                      handoff={handoff}
                      onRefresh={handleRefresh}
                      refreshSubjectName={refreshSubjectName}
                      onReconnect={handleReconnect}
                      onSignIn={handleSignIn}
                      onOpenSelection={handleOpenSelection}
                      onOpenGuide={firstRun.openGuide}
                      onReplayWelcome={() => {
                        intro.replay();
                        firstRun.replay();
                        handleTabChange('home');
                      }}
                      launchpad={launchpad}
                      introPhase={intro.phase}
                      onSkipIntro={intro.skip}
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
            so there is nothing for anchoring to protect.

            `overscroll-y-none` because the trackpad's rubber-band bounce at either end
            drags the whole content, sticky `PageHeader` included, away from the panel
            top and shows the canvas in the gap. With no bounce the band stays attached;
            nested `.scrollable-list` scrollers keep their own scrolling. */}
                    {/* The bottom reserve is the `ActivityBar`'s own measured height, published
            as `--activity-h` (the mechanism `PageHeader` uses for `--header-h`). The
            bar is `fixed`, so without a reserve it paints over the last rung of every
            list. The 36px fallback is the condensed bar's height — what the variable
            resolves to without a `ResizeObserver` (jsdom), and the state the bar boots
            into elsewhere. The same reserve is the scroller's `scroll-padding-bottom`, so
            a row brought into view by focus or `scrollIntoView` stops above the bar
            rather than under it. */}
                    <div
                      ref={scrollRootRef}
                      data-testid="app-scroll-root"
                      className="flex flex-col flex-1 min-h-0 overflow-y-auto overscroll-y-none [overflow-anchor:none] pb-[var(--activity-h,36px)] scroll-pb-[var(--activity-h,36px)]"
                    >
                      {/* Each tab mounts on first activation and is hidden — never unmounted —
              thereafter, so its local state survives leaving the tab. */}
                      {renderTabPanel('home', (isActive) => (
                        <HomeTab
                          isActive={isActive}
                          targetTabId={tabContext.targetTabId ?? null}
                          oktaOrigin={tabContext.oktaOrigin ?? undefined}
                          tabEntity={tabEntity}
                          firstRun={firstRun}
                          connection={page.connectionStatus}
                        />
                      ))}
                      {renderTabPanel('rules', (isActive) => (
                        <RulesTab
                          isActive={isActive}
                          targetTabId={tabContext.targetTabId ?? undefined}
                          currentGroupId={tabContext.currentGroupId}
                          oktaOrigin={tabContext.oktaOrigin ?? undefined}
                          selectedRuleId={selectedRuleId}
                          selectedRuleDestination={ruleDestination}
                          onRuleSelected={() => {
                            setSelectedRuleId(null);
                            setRuleDestination(undefined);
                          }}
                          ruleSeed={ruleSeed}
                          onRuleSeedOpened={clearRuleSeed}
                          onNavigateToGroup={handleNavigateToGroup}
                          onExportRules={handleExportRules}
                          scrollRootRef={scrollRootRef}
                          pageUser={page.pageType === 'user' ? page.userInfo : null}
                        />
                      ))}
                      {renderTabPanel('users', (isActive) => (
                        <UsersTab
                          isActive={isActive}
                          // The search rung scrolls this, so the offset that survives a
                          // push to the report rung lives here.
                          scrollRootRef={scrollRootRef}
                          targetTabId={tabContext.targetTabId ?? undefined}
                          currentGroupId={tabContext.currentGroupId}
                          selectedUserId={userNav?.id ?? null}
                          selectedUserDestination={userNav?.destination}
                          onUserSelected={() => setUserNav(null)}
                          report={usersReport}
                          onReportOpened={clearUsersReport}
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
                          selectedGroupMemberFilter={groupNav?.memberFilter}
                          selectedGroupSection={groupNav?.section}
                          onGroupSelected={() => setGroupNav(null)}
                          // The descriptor-driven Export Engine route. Without it the
                          // drilled-in group's "Export members" greys itself out.
                          onExportGroup={handleExportGroup}
                          // The list's two exports forward here too: one export path.
                          onNavigateToExport={handleNavigateToExport}
                        />
                      ))}
                      {renderTabPanel('apps', (isActive) => (
                        <AppsTab
                          isActive={isActive}
                          // The list scrolls this, so the offset that survives a push
                          // into an app's detail rung lives here.
                          scrollRootRef={scrollRootRef}
                          targetTabId={tabContext.targetTabId ?? null}
                          oktaOrigin={tabContext.oktaOrigin ?? undefined}
                          selectedAppId={selectedAppId}
                          selectedAppDestination={appDestination}
                          onAppSelected={() => {
                            setSelectedAppId(null);
                            setAppDestination(undefined);
                          }}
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
                          <PageHeader
                            title="Audit Log"
                            subtitle="View history of actions performed"
                            tabId="history"
                            isActive={isActive}
                          />
                          <div className="max-w-7xl mx-auto px-6 py-6">
                            <AuditLogViewer
                              isActive={isActive}
                              targetTabId={tabContext.targetTabId ?? null}
                            />
                          </div>
                        </div>
                      ))}
                      {/* Listed on the spine, and reached from the panel top's Selection
                count too, because the count is the thing that tells you there
                is anything here (ADR-0005). */}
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
                }
              </PanelHistoryProvider>

              {/* The modal layer: every `Modal` overlay in the panel portals in here.
          It must stay the **last** node in the shell — `ActivityBar` is a
          `fixed bottom-0 z-50` band sharing the top of the z-index ladder with
          `Modal`, so only source order keeps it from painting over an open modal's
          footer actions (D-009). See `components/shared/Modal.tsx` for the ladder. */}
              <div id={MODAL_LAYER_ID} />
            </OktaIntentProvider>
          </PanelAddressProvider>
        </OrgEntityIndexProvider>
      </NavigationProvider>
    </SchedulerProvider>
  );
};

export default App;
