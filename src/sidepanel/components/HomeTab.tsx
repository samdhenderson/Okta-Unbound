/**
 * @module sidepanel/components/HomeTab
 * @description The side panel's first tab: what the reader can learn about the
 * page they are on, and the org around it.
 *
 * Four bands, top to bottom:
 * - **Search** — the jump bar over the org
 *   ({@link module:sidepanel/hooks/useJumpResolver}). First, because it takes
 *   focus when Home opens.
 * - **Concierge** — a greeting, where the reader is, and three questions about
 *   it until the reader acts on the page; for a new reader, the invitation to
 *   the guide ({@link module:sidepanel/hooks/useConcierge},
 *   {@link module:sidepanel/hooks/useConciergeEngagement}).
 * - **Ask** — the sentence composer ({@link module:sidepanel/hooks/useHomeAsk}).
 * - **Pinned** — the reader's pins as compact rows that open them
 *   ({@link module:sidepanel/hooks/useHomePinned}).
 *
 * This component composes and does not fetch: it owns the wiring (which
 * searchers exist, where a result or a card goes) and delegates the rest.
 * `searchers` is built from `canNavigateTo`, so the jump bar searches exactly
 * the kinds this build can open. Home has no `PageHeader`: a header here could
 * only say "Home". It still publishes a section-only address while active, so
 * the panel's address bar names where the reader is on every section.
 */
import React, { useMemo, useRef, useState } from 'react';
import JumpBar from './home/JumpBar';
import PinnedCard from './home/pinned/PinnedCard';
import GuideLinkRow from './home/GuideLinkRow';
import AskCard from './home/ask/AskCard';
import ConciergeGreeting from './home/concierge/ConciergeGreeting';
import type { ConciergeCard } from '../ask/concierge';
import { useConcierge } from '../hooks/useConcierge';
import { useConciergeEngagement } from '../hooks/useConciergeEngagement';
import type { FirstRun } from '../hooks/useFirstRun';
import { useHomeAsk } from '../hooks/useHomeAsk';
import { useHomePinned } from '../hooks/useHomePinned';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { AskPrefill } from '../ask/then';
import type { TabEntity } from '../hooks/useHoleCandidates';
import type { EntityRef as AskEntityRef } from '../ask/slots';
import { useOktaApi } from '../hooks/useOktaApi';
import { useWorkingSet } from '../hooks/useWorkingSet';
import { useSnapshotTopUp } from '../hooks/useSnapshotTopUp';
import { useJumpResolver, type JumpResult } from '../hooks/useJumpResolver';
import { useEntitySearchSources } from '../hooks/useEntitySearchSources';
import { useStaggerReveal } from '../hooks/useStaggerReveal';
import { useEntityNavigation } from '../contexts/NavigationContext';
import { usePublishAddress, type PanelAddress } from '../contexts/PanelAddressContext';
import { useOrgEntityIndex } from '../contexts/OrgEntityIndexContext';
import { navigationTarget } from './home/jumpDestinations';
import type { WorkingSetRef } from '../../shared/storage/workingSetStore';

/** Props for {@link HomeTab}. */
export interface HomeTabProps {
  /**
   * Whether this tab is the one on screen. Every tab stays mounted, so this gates
   * every read, the search and the snapshot top-up: a hidden tab issues no Okta
   * traffic.
   */
  isActive: boolean;
  /** Browser tab hosting the Okta session; every request is routed to it. */
  targetTabId: number | null;
  /** Okta org origin, for deep links and for scoping the org snapshot. */
  oktaOrigin?: string | null;
  /**
   * The entity the live Okta tab is on, as the shell detected it. The Ask card
   * fills its own slot with it; a page no verb can take (a policy) fills
   * nothing.
   */
  tabEntity?: TabEntity | null;
  /**
   * The first-run state the shell holds: whether the greeting's typed show is
   * still to play, and whether the guide invitation is still open. The shell
   * owns it because ⌘K replays both.
   */
  firstRun: FirstRun;
  /**
   * The panel top's intro is still playing. The greeting is the second half of
   * the first-run show, so a show still to play is held — not rendered — until
   * the intro ends, and then types from its first character. Defaults to `false`.
   */
  greetingHeld?: boolean;
}

/**
 * The kinds Home's jump bar fans out over: two, not the five the launchpad
 * searches, because every kind added here is another endpoint queried per settle.
 * Module-level because {@link module:sidepanel/hooks/useEntitySearchSources}
 * memoizes on this reference; an inline literal would re-issue the fan-out every
 * render.
 */
const HOME_JUMP_KINDS = ['group', 'user'] as const;

/** The kinds an Ask slot's picker searches. Module-level for the same reason. */
const ASK_SLOT_KINDS = ['user', 'group', 'app'] as const;

/** The live page as an Ask slot value, when a verb can take its kind. */
function askPageEntity(tabEntity: TabEntity | null | undefined): AskEntityRef | null {
  if (!tabEntity) return null;
  const { kind, id, label } = tabEntity;
  return kind === 'user' || kind === 'group' || kind === 'app' ? { kind, id, name: label } : null;
}

/**
 * Home's address: the section alone. Home has no view stack, so it has no trail
 * and no entity; the blurb says what the section holds.
 */
const HOME_ADDRESS: PanelAddress = {
  tabId: 'home',
  section: 'Home',
  trail: [],
  blurb: 'Search the org, ask about it, and return to what you pinned',
};

const HomeTab: React.FC<HomeTabProps> = ({
  isActive,
  targetTabId,
  oktaOrigin,
  tabEntity,
  firstRun,
  greetingHeld = false,
}) => {
  const api = useOktaApi({ targetTabId, oktaOrigin });
  const nav = useEntityNavigation();
  usePublishAddress(HOME_ADDRESS, isActive);

  // The shell's one mount, read here rather than opened here: the provider gates the
  // sync on Home being on screen, so `isActive` still decides whether this tab drives
  // org traffic.
  const index = useOrgEntityIndex();
  const workingSet = useWorkingSet(oktaOrigin);
  const connected = targetTabId !== null;
  useSnapshotTopUp({ index, enabled: isActive, connected });

  // Captured once, at mount: `autoFocus` applies on mount only and the tab is never
  // unmounted, so this cannot re-steal focus on a later return to Home. Gated on
  // visibility because an open-but-hidden panel must not pull focus.
  const [autoFocus] = useState(() => isActive && document.visibilityState === 'visible');

  const { searchers, fetchers } = useEntitySearchSources({
    api,
    index,
    kinds: HOME_JUMP_KINDS,
    oktaOrigin,
  });

  const jump = useJumpResolver({ index, searchers, fetchers, enabled: isActive });

  const { searchers: askSearchers } = useEntitySearchSources({
    api,
    index,
    kinds: ASK_SLOT_KINDS,
    oktaOrigin,
  });
  const page = useMemo(() => askPageEntity(tabEntity), [tabEntity]);
  const remembered = useMemo(
    () => ({ pinned: workingSet.pinned, recent: workingSet.recent }),
    [workingSet.pinned, workingSet.recent],
  );
  const ask = useHomeAsk({ isActive, targetTabId, oktaOrigin, page, remembered });
  const pinned = useHomePinned({ workingSet });

  // A card's question lands in the Ask sentence, which may be scrolled out of view.
  const askRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const askAndReveal = (prefill: AskPrefill) => {
    ask.ask(prefill);
    askRef.current?.scrollIntoView?.({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
    });
  };

  const concierge = useConcierge({
    api,
    oktaOrigin,
    page,
    connected,
    isActive,
    isPinned: workingSet.isPinned,
  });
  // The cards step aside once the reader acts on this page, and return on the next.
  const engagement = useConciergeEngagement(page ? `${page.kind}:${page.id}` : null, ask.acts);
  const chooseCard = (card: ConciergeCard) => {
    engagement.engage();
    if (card.kind === 'ask') askAndReveal(card.ask);
    else workingSet.togglePin(card.entity);
  };

  // Holds the bands until the stack scrolls into view, then cascades them on one
  // `--dur-travel` budget rather than letting each pop in on its own mount.
  const setStaggerRef = useStaggerReveal();

  const handleSelect = (result: JumpResult) => {
    nav.navigateTo({ type: navigationTarget(result.kind), id: result.id });
  };

  const handleOpenEntry = (entry: WorkingSetRef) => {
    nav.navigateTo({ type: entry.kind, id: entry.id });
  };

  return (
    <div className="tab-content active">
      <div
        ref={setStaggerRef}
        data-testid="home-card-stack"
        className="w-full max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter) space-y-(--sp-rung) rise-in-stagger"
      >
        <JumpBar
          jump={jump}
          onSelect={handleSelect}
          canReach={(kind) => nav.canNavigateTo(navigationTarget(kind))}
          oktaOrigin={oktaOrigin}
          autoFocus={autoFocus}
        />

        {(firstRun.greeting === 'played' || (firstRun.greeting === 'play' && !greetingHeld)) && (
          <ConciergeGreeting
            concierge={concierge}
            connected={connected}
            show={firstRun.greeting === 'play' && isActive}
            onShowDone={firstRun.markPlayed}
            invite={firstRun.invite === 'open'}
            onOpenGuide={firstRun.openGuide}
            onDismissInvite={firstRun.dismissInvite}
            onChoose={chooseCard}
            showCards={engagement.shown}
          />
        )}

        <div ref={askRef}>
          <AskCard ask={ask} searchers={askSearchers} isActive={isActive} />
        </div>

        <PinnedCard
          pinned={pinned}
          canOpen={(kind) => nav.canNavigateTo(kind)}
          onOpen={handleOpenEntry}
        />

        <GuideLinkRow onOpenGuide={firstRun.browseGuide} />
      </div>
    </div>
  );
};

export default HomeTab;
