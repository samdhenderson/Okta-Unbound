/**
 * @module sidepanel/components/panelTop/PanelTopChrome
 * @description The panel top, connected: {@link PanelTop}'s slots filled from the
 * panel's live state.
 *
 * A container. {@link module:sidepanel/components/panelTop/usePanelTopChrome}
 * derives the address, the session, the mark and the offer;
 * {@link module:sidepanel/components/panelTop/useLaunchpadChrome} builds the
 * launchpad's contents. This file wires them into the layout. It sits inside the
 * shell's providers (scheduler, org snapshot, panel address), which `App`'s own
 * body sits above — which is why it is a component of its own.
 */
import React from 'react';
import { BrandMark } from '../shared';
import SelectionSummary from '../../selection/SelectionSummary';
import type { OktaPageContext } from '../../hooks/useOktaPageContext';
import type { UseEntityHandoffReturn } from '../../hooks/useEntityHandoff';
import type { TabType } from '../../tabs';
import PanelTop from './PanelTop';
import PanelTopMark from './PanelTopMark';
import SessionSegment from './SessionSegment';
import HandoffFold from './HandoffFold';
import GatheredChip from './GatheredChip';
import Launchpad from './Launchpad';
import { usePanelTopChrome } from './usePanelTopChrome';
import { useLaunchpadChrome } from './useLaunchpadChrome';
import type { UseLaunchpadResult } from './useLaunchpad';
import type { PanelTopIntroPhase } from './usePanelTopMark';

/** Props for {@link PanelTopChrome}. */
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
  /** Reload the Okta tab — Reconnect, and Sign in after a 401. */
  onReconnect: () => void;
  /** Open the selection basket's section. */
  onOpenSelection: () => void;
  /** Open the user guide in a new tab. */
  onOpenGuide: () => void;
  /** Replay the first-run show: the intro, then Home's greeting. */
  onReplayWelcome: () => void;
  /** The launchpad's state, from the shell's one `useLaunchpad`. */
  launchpad: UseLaunchpadResult;
  /** The first-run intro's phase, from the shell's `usePanelTopIntro`. */
  introPhase: PanelTopIntroPhase;
  /** Finish the intro at once — a tap on the chrome. */
  onSkipIntro: () => void;
}

/** The connected panel top — see the module description. */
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
    attachInput,
    markHandlers,
    chromeHandlers,
    onInputFocusChange,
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
  const menu = useLaunchpadChrome({
    chrome,
    open: isOpen,
    query,
    targetTabId,
    oktaOrigin,
    handoff,
    onReconnect,
    onOpenGuide,
    onReplayWelcome,
  });

  const offerName = offer.entity?.name ?? '';
  // Names the subject in the control's label only, never as visible text.
  const refreshLabel = refreshSubjectName ? `Refresh ${refreshSubjectName}` : 'Refresh';
  const flatCount = menu.search.groups.reduce((n, group) => n + group.items.length, 0);

  return (
    <PanelTop
      surfaceHandlers={chromeHandlers}
      intro={introPhase}
      onSkipIntro={onSkipIntro}
      mark={
        <PanelTopMark
          mark={chrome.mark}
          label="Open the menu"
          expanded={isOpen}
          markRef={attachMark}
          handlers={markHandlers}
        />
      }
      address={chrome.address}
      addressKey={chrome.addressKey}
      session={
        <SessionSegment state={chrome.session} onSignIn={onReconnect} onReconnect={onReconnect} />
      }
      fold={
        <HandoffFold
          open={offer.phase === 'open'}
          name={offerName}
          paused={offer.paused}
          onShowHere={offer.showHere}
          onHoverChange={offer.setPaused}
        />
      }
      chip={
        <GatheredChip
          open={offer.phase === 'gathered'}
          name={offerName}
          onShowHere={offer.showHere}
          mark={<BrandMark shape="ring" size="icon" colorway="primary" decorative />}
        />
      }
      selection={<SelectionSummary onOpen={onOpenSelection} />}
      onRefresh={onRefresh}
      refreshLabel={refreshLabel}
      menuOpen={isOpen}
      menu={
        <Launchpad
          open={isOpen}
          org={menu.org}
          sessionKind={menu.sessionKind}
          sessionLine={menu.sessionLine}
          query={query}
          onQueryChange={setQuery}
          searching={searching}
          resultGroups={menu.search.groups}
          searchStatus={menu.search.status}
          searchError={menu.search.error}
          sourceNotes={menu.search.sourceNotes}
          minChars={menu.search.minChars}
          highlightIndex={highlightFor(flatCount)}
          onMoveHighlight={moveHighlight}
          onSubmitId={menu.search.submitId}
          onClose={close}
          onInputFocusChange={onInputFocusChange}
          menuRef={attachMenu}
          inputRef={attachInput}
          onOpenEntity={menu.search.openEntity}
          currentEntityKey={menu.currentEntityKey}
          oktaEntityKey={menu.oktaEntityKey}
          offer={menu.offer}
          sections={menu.sections}
          currentSection={activeTab}
          onSelectSection={onSelectSection}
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
