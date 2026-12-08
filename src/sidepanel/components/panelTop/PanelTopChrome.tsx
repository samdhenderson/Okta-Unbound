/**
 * @module sidepanel/components/panelTop/PanelTopChrome
 * @description The panel top, connected: `PanelTop`'s slots filled from the panel's live state.
 *
 * @remarks
 * - A container. `usePanelTopChrome` derives the path, the session, the Okta context, the Menu
 *   glyph and the offer, `useLaunchpadChrome` builds the launchpad's contents,
 *   `usePanelBack` is the panel's history, and `usePanelPlaces` feeds the path field's section
 *   switcher. This file wires them into the layout.
 * - It sits inside the shell's providers (scheduler, org snapshot, panel address, panel
 *   history). `App`'s own body sits above those providers, which is why this is a component of
 *   its own.
 *
 * @see docs/page-shell.md
 */
import React, { useCallback, useEffect, useRef } from 'react';
import SelectionSummary from '../../selection/SelectionSummary';
import { usePanelBack } from '../../contexts/PanelHistoryContext';
import { usePanelPlaces } from '../../contexts/PanelAddressContext';
import type { OktaPageContext } from '../../hooks/useOktaPageContext';
import type { UseEntityHandoffReturn } from '../../hooks/useEntityHandoff';
import { TAB_DEFS, type TabType } from '../../tabs';
import PanelTop from './PanelTop';
import type { PathSwitcher } from './PathLine';
import { switcherRows } from './sectionSwitcherModel';
import LaunchpadSpine from './LaunchpadSpine';
import OktaContext from './OktaContext';
import ConnectionBanner from './ConnectionBanner';
import Launchpad from './Launchpad';
import { usePanelTopChrome } from './usePanelTopChrome';
import { useLaunchpadChrome } from './useLaunchpadChrome';
import type { UseLaunchpadResult } from './useLaunchpad';
import type { PanelTopIntroPhase } from './usePanelTopMark';

/** Props for the connected panel top. */
export interface PanelTopChromeProps {
  /** The panel's one page-context engine. */
  page: OktaPageContext;
  /** The live Okta tab, or `null`. */
  targetTabId: number | null;
  /** The connected org origin, or `null`. */
  oktaOrigin: string | null;
  /** The section on screen. */
  activeTab: TabType;
  /** Go to a section. */
  onSelectSection: (tab: TabType) => void;
  /** The live Okta tab's entity offer, gated on reachability. */
  handoff: UseEntityHandoffReturn;
  /** Re-read whatever the panel is showing. */
  onRefresh: () => void;
  /** What Refresh acts on, in the reader's words; `null` when no rung claimed it. */
  refreshSubjectName: string | null | undefined;
  /** Reload the Okta tab: the banner's action when the tab is unreachable. */
  onReconnect: () => void;
  /** Reload the Okta tab and bring it to the front: Sign in after a 401. */
  onSignIn: () => void;
  /** Open the selection basket's section. */
  onOpenSelection: () => void;
  /** Open the user guide in a new tab. */
  onOpenGuide: () => void;
  /** Replay the first-run show: the intro, and the guide invitation on Home. */
  onReplayWelcome: () => void;
  /** The launchpad's state, from the shell's one `useLaunchpad`. */
  launchpad: UseLaunchpadResult;
  /** The first-run intro's phase, from the shell's `usePanelTopIntro`. */
  introPhase: PanelTopIntroPhase;
  /** Finish the intro at once, on a tap on the chrome. */
  onSkipIntro: () => void;
}

/**
 * Back is omitted once there is nowhere to go, so pressing the last Back removes the
 * control under focus. Hand focus to the Menu button then, rather than to `<body>`.
 */
function useBackFocusFallback(hasBack: boolean, trigger: React.RefObject<HTMLElement | null>) {
  const hadBack = useRef(hasBack);
  useEffect(() => {
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (hadBack.current && !hasBack && lost) trigger.current?.focus();
    hadBack.current = hasBack;
  }, [hasBack, trigger]);
}

/** The connected panel top. */
const PanelTopChrome: React.FC<PanelTopChromeProps> = ({
  page,
  targetTabId,
  oktaOrigin,
  activeTab,
  onSelectSection,
  handoff,
  onRefresh,
  refreshSubjectName,
  onReconnect,
  onSignIn,
  onOpenSelection,
  onOpenGuide,
  onReplayWelcome,
  launchpad,
  introPhase,
  onSkipIntro,
}) => {
  const {
    isOpen,
    query,
    searching,
    highlightFor,
    close,
    setQuery,
    moveHighlight,
    attachMark,
    attachMenu,
    attachSpine,
    attachInput,
    markHandlers,
    chromeHandlers,
    onInputFocusChange,
    focusSearch,
    focusSection,
  } = launchpad;

  const chrome = usePanelTopChrome({
    page,
    activeTab,
    targetTabId,
    handoff,
    menuOpen: isOpen,
    introPhase,
  });
  const { offer } = chrome;
  const back = usePanelBack();

  const triggerElement = useRef<HTMLElement | null>(null);
  const attachTrigger = useCallback(
    (element: HTMLElement | null) => {
      triggerElement.current = element;
      attachMark(element);
    },
    [attachMark],
  );
  useBackFocusFallback(back !== null, triggerElement);

  const places = usePanelPlaces();
  const switcher: PathSwitcher = {
    rows: switcherRows(TAB_DEFS, places, activeTab),
    // The tab's stack still stands where it was left; showing the tab is resuming it.
    onResume: onSelectSection,
    onGoToRoot: (tab) => {
      places.get(tab)?.popToRoot?.();
      onSelectSection(tab);
    },
  };

  const menu = useLaunchpadChrome({
    chrome,
    open: isOpen,
    query,
    targetTabId,
    oktaOrigin,
    handoff,
    // The launchpad's "Sign in to Okta" command does what the banner's Sign in does.
    onReconnect: onSignIn,
    onOpenGuide,
    onReplayWelcome,
  });

  // Names the subject in the control's label only, never as visible text.
  const refreshLabel = refreshSubjectName ? `Refresh ${refreshSubjectName}` : 'Refresh';
  const flatCount = menu.search.groups.reduce((n, group) => n + group.items.length, 0);

  return (
    <PanelTop
      surfaceHandlers={chromeHandlers}
      intro={introPhase}
      onSkipIntro={onSkipIntro}
      trigger={
        <LaunchpadSpine
          open={isOpen}
          mark={chrome.mark}
          triggerRef={attachTrigger}
          handlers={markHandlers}
          sections={menu.sections}
          currentSection={activeTab}
          onSelectSection={onSelectSection}
          onClose={close}
          onCrossToSearch={focusSearch}
          spineRef={attachSpine}
        />
      }
      address={chrome.address}
      addressKey={chrome.addressKey}
      back={back}
      switcher={switcher}
      context={
        <OktaContext
          state={chrome.okta}
          offer={
            offer.phase === 'open' && offer.entity
              ? { name: offer.entity.name, onShowHere: offer.showHere, onDismiss: handoff.dismiss }
              : null
          }
        />
      }
      banner={
        <ConnectionBanner session={chrome.session} onReload={onReconnect} onSignIn={onSignIn} />
      }
      selection={<SelectionSummary onOpen={onOpenSelection} />}
      onRefresh={onRefresh}
      refreshLabel={refreshLabel}
      menuOpen={isOpen}
      menu={
        <Launchpad
          open={isOpen}
          sectionCount={menu.sections.length}
          org={menu.org}
          sessionKind={menu.sessionKind}
          sessionLine={menu.sessionLine}
          query={query}
          onQueryChange={setQuery}
          searching={searching}
          resultGroups={menu.search.groups}
          searchStatus={menu.search.status}
          searchError={menu.search.error}
          searchFailure={menu.search.failure}
          onRetrySearch={menu.search.retry}
          sourceNotes={menu.search.sourceNotes}
          minChars={menu.search.minChars}
          highlightIndex={highlightFor(flatCount)}
          onMoveHighlight={moveHighlight}
          onSubmitId={menu.search.submitId}
          onClose={close}
          onCrossToSpine={focusSection}
          onInputFocusChange={onInputFocusChange}
          menuRef={attachMenu}
          inputRef={attachInput}
          onOpenEntity={menu.search.openEntity}
          currentEntityKey={menu.currentEntityKey}
          oktaEntityKey={menu.oktaEntityKey}
          offer={menu.offer}
          actionsLabel={menu.actionsLabel}
          actions={menu.actions}
          recents={menu.recents}
          commands={menu.commands}
        />
      }
    />
  );
};

export default PanelTopChrome;
