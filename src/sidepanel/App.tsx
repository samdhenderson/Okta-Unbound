/**
 * @module sidepanel/App
 * @description Root side-panel component: wires page context to the tabbed UI shell. It
 * mounts the panel top ({@link PanelTopChrome}: the Menu button and its launchpad, the Okta
 * context, the selection count and Refresh, over the path line with Back), the per-tab
 * content, {@link ActivityBar}, and the modal layer ({@link MODAL_LAYER_ID}), inside the
 * SchedulerProvider, the panel's one {@link OrgEntityIndexProvider}, the
 * {@link PanelAddressProvider} the active tab's header publishes its address to, and the
 * {@link PanelHistoryProvider} that keeps Back's places in memory.
 *
 * @remarks
 * - It owns the active-tab selection, persisted to `chrome.storage.local` with legacy-tab
 *   migration, and the highlighted rule id.
 * - A tab mounts on first activation and stays mounted; inactive ones are hidden via
 *   `.tab-content`. Every tab is told whether it is active and gates its own background work
 *   on it, so no hidden tab issues Okta traffic.
 * - The panel top is the exception: `useOktaPageContext` is ungated by tab, because the Okta
 *   context and its offer report the live Okta tab on every section. The `document.hidden`
 *   gate lives inside `useOktaTabContext`, so a hidden panel still probes nothing.
 * - There is exactly one `useOktaTabContext` instance in the panel, reached through
 *   `useOktaPageContext`; `useGroupContext` is a selector over its result. Nothing selects
 *   between a live identity and a held one, so no surface can disagree with another about
 *   which entity the panel is on.
 * - An expired session is stated once, in the panel top's Okta context, because a 401 is a
 *   property of the connection rather than of any one surface.
 * - App-wide keyboard shortcuts are owned here ({@link useCommandPalette}, whose ⌘K opens
 *   the launchpad), because a `window` listener may not live in a tab.
 *
 * @see docs/page-shell.md
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MODAL_LAYER_ID } from './components/shared/Modal';
import { OverlayScrollbar } from './components/shared';
import PanelTopChrome from './components/panelTop/PanelTopChrome';
import { useLaunchpad } from './components/panelTop/useLaunchpad';
import { useCommandPalette } from './hooks/useCommandPalette';
import { useFirstRun } from './hooks/useFirstRun';
import { usePanelTopIntro } from './components/panelTop/usePanelTopIntro';
import { type TabType } from './tabs';
import ActivityBar from './components/ActivityBar';
import { AppTabs } from './app/AppTabs';
import { useAppNavigation } from './app/useAppNavigation';
import { scrollRootInsets } from './app/scrollInsets';
import { useGroupContext } from './hooks/useGroupContext';
import { useOktaPageContext } from './hooks/useOktaPageContext';
import { useSessionRecheck } from './hooks/useSessionRecheck';
import { useAppRefresh } from './hooks/useRefreshSubject';
import { useEntityHandoff } from './hooks/useEntityHandoff';
import { selectionStore } from './selection/selectionStore';
import type { JumpKind } from './hooks/useJumpResolver';
import { SchedulerProvider } from './contexts/SchedulerContext';
import { NavigationProvider } from './contexts/NavigationContext';
import { OrgEntityIndexProvider } from './contexts/OrgEntityIndexContext';
import { PanelAddressProvider } from './contexts/PanelAddressContext';
import { OktaIntentProvider } from './contexts/OktaIntentContext';
import { PanelHistoryProvider } from './contexts/PanelHistoryContext';

/**
 * Storage keys retired features left behind, removed once on boot.
 *
 * `chrome.storage` is plaintext, so a key nothing can reach any more is one org's
 * names readable on disk indefinitely, for no reader. The group-collections key
 * was never scoped by org, so it is dropped rather than converted: there is no
 * honest way to decide which org an unscoped collection belonged to.
 */
const RETIRED_STORAGE_KEYS = ['okta_unbound_pinned_context', 'okta_unbound_group_collections'];

/**
 * Root application shell for the Unbound for Okta side panel.
 *
 * Holds the active tab, wires the page context to the panel top and the tab panels,
 * and mounts the providers; tab restore and cross-tab navigation live in
 * `useAppNavigation`.
 */
const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabType>('home');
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

  // The first-run show: the panel top's intro, under its one flag; and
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

  const nav = useAppNavigation(setActiveTab);

  /*
    The handoff offer: the live Okta tab is on something the panel can open, so
    the panel top folds down an offer to open it. Reachability is asked, never
    assumed — a kind with no handler must not be offered. `admin` and `unknown`
    have no entity at all and are filtered inside the hook.
  */
  const canNavigateToKind = useCallback(
    (kind: JumpKind) => typeof nav.navigationHandlers[kind] === 'function',
    [nav.navigationHandlers],
  );
  const navigateToKind = useCallback(
    (kind: JumpKind, id: string) => nav.navigationHandlers[kind]?.(id),
    [nav.navigationHandlers],
  );
  const handoff = useEntityHandoff({
    page,
    canNavigateTo: canNavigateToKind,
    navigateTo: navigateToKind,
  });
  return (
    <SchedulerProvider>
      {/* Publishes the cross-entity jumps above to the whole tree, so an
          `EntityLink` at any depth can navigate without a prop chain. */}
      <NavigationProvider handlers={nav.navigationHandlers}>
        {/* The panel's one mount of the org snapshot index — Home and the
          launchpad's search are siblings, so only the shell can serve both.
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
              <PanelHistoryProvider onNavigate={nav.showSection}>
                {/* The shell does not scroll: it is a full-height flex column holding the
          top chrome and, below it, the one scroller. The scroller draws its own
          overlay scrollbar, so it is as wide as the panel top and a docked strip
          meets the panel top's edges (docs/page-shell.md). */}
                {
                  // `data-intro` reaches the rungs' header summaries (`.intro-reveal`), which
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
                      onSelectSection={nav.handleTabChange}
                      handoff={handoff}
                      onRefresh={handleRefresh}
                      refreshSubjectName={refreshSubjectName}
                      onReconnect={handleReconnect}
                      onSignIn={handleSignIn}
                      onOpenSelection={nav.handleOpenSelection}
                      onOpenGuide={firstRun.openGuide}
                      onReplayWelcome={() => {
                        intro.replay();
                        firstRun.replay();
                        nav.handleTabChange('home');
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
                      <AppTabs
                        activeTab={activeTab}
                        mountedTabs={mountedTabs}
                        scrollRootRef={scrollRootRef}
                        page={page}
                        tabContext={tabContext}
                        firstRun={firstRun}
                        nav={nav}
                      />

                      <ActivityBar />
                    </div>
                    <OverlayScrollbar scrollerRef={scrollRootRef} insets={scrollRootInsets} />
                  </div>
                }
              </PanelHistoryProvider>

              {/* The modal layer: every `Modal` overlay in the panel portals in here.
          It must stay the **last** node in the shell — `ActivityBar` is a
          `fixed bottom-0 z-50` band sharing the top of the z-index ladder with
          `Modal`, so only source order keeps it from painting over an open modal's
          footer actions. See `components/shared/Modal.tsx` for the ladder. */}
              <div id={MODAL_LAYER_ID} />
            </OktaIntentProvider>
          </PanelAddressProvider>
        </OrgEntityIndexProvider>
      </NavigationProvider>
    </SchedulerProvider>
  );
};

export default App;
