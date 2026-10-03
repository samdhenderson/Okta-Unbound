/**
 * @module sidepanel/components/panelTop/usePanelTopChrome
 * @description Everything the panel top shows, derived from what the panel knows.
 *
 * Two subjects, kept apart. The **address** is what the panel is browsing — the
 * active tab's published {@link PanelAddress}. The **mark** and the **offer**
 * report the live Okta tab — the connection, snapshot sync, and the entity the
 * Okta tab moved to. Neither describes the other's entity.
 *
 * Every mark input has a real source or is held at its resting value: the Okta
 * tab from the page context's connection state, navigation from a change of
 * address, sync and sync failure from the org snapshot's own flags, the offer
 * from {@link useHandoffOffer}, the intro phase from the shell's
 * `usePanelTopIntro`, and the pointing-at-Okta flag from `OktaIntentContext`.
 */
import { useEffect, useState } from 'react';
import type { OktaPageContext } from '../../hooks/useOktaPageContext';
import type { UseEntityHandoffReturn } from '../../hooks/useEntityHandoff';
import { useSessionExpiry } from '../../hooks/useSessionExpiry';
import { useOrgEntityIndex } from '../../contexts/OrgEntityIndexContext';
import { useScheduler } from '../../contexts/SchedulerContext';
import type { SchedulerState } from '../../../shared/scheduler/types';
import { TWEEN_DURATION } from '../shared/unboundGeometry';
import { usePanelAddress, type PanelAddress } from '../../contexts/PanelAddressContext';
import { usePointingAtOkta } from '../../contexts/OktaIntentContext';
import type { TabType } from '../../tabs';
import type { PanelTopAddress } from './PanelTop';
import type { SessionSegmentState } from './SessionSegment';
import { addressKeyOf, panelEntityOf, toPanelTopAddress } from './panelTopAddress';
import { useHandoffOffer, type UseHandoffOfferResult } from './useHandoffOffer';
import {
  usePanelTopMark,
  type PanelTopIntroPhase,
  type PanelTopMarkState,
  type PanelTopOktaTab,
  type PanelTopOktaTraffic,
} from './usePanelTopMark';

/**
 * How long the mark rolls after the address changes — the handoff's "about
 * 720ms" while the new content loads. A dwell, not a transition, so it is a
 * timer rather than a motion token.
 */
export const NAVIGATION_ROLL_MS = 720;

/** Options for {@link usePanelTopChrome}. */
export interface UsePanelTopChromeOptions {
  /** The panel's one page-context engine. */
  page: OktaPageContext;
  /** The section on screen. */
  activeTab: TabType;
  /** The live Okta tab, or `null`. */
  targetTabId: number | null;
  /** The live Okta tab's entity offer, already gated on reachability. */
  handoff: UseEntityHandoffReturn;
  /** Whether the launchpad is open. */
  menuOpen: boolean;
  /** The first-run intro's phase; `done` at rest. */
  introPhase: PanelTopIntroPhase;
}

/** What {@link usePanelTopChrome} returns. */
export interface PanelTopChrome {
  /** The raw published address, or `null` before the active tab publishes. */
  published: PanelAddress | null;
  /** The address bar's data. */
  address: PanelTopAddress;
  /** Identity of the place shown. */
  addressKey: string;
  /** The session segment's state. */
  session: SessionSegmentState;
  /** The resolved mark. */
  mark: PanelTopMarkState;
  /** The Okta-tab offer's phase machine. */
  offer: UseHandoffOfferResult;
}

/** The Okta tab, as the mark reports it. */
function oktaTabOf(page: OktaPageContext): PanelTopOktaTab {
  if (page.connectionStatus === 'connected') return 'connected';
  if (page.connectionStatus === 'connecting' || page.isLoading) return 'detecting';
  return 'none';
}

/** The session segment's state. A 401 outranks everything the connection says. */
function sessionOf(page: OktaPageContext, expired: boolean, targetTabId: number | null) {
  if (expired) return 'signed-out' as const;
  if (page.connectionStatus === 'connected') return 'live' as const;
  if (page.connectionStatus === 'connecting' || page.isLoading) return 'connecting' as const;
  // A terminal failure keeps the tab id only when the tab exists but did not answer.
  return targetTabId === null ? ('no-tab' as const) : ('unreachable' as const);
}

/**
 * How long a burst of Okta traffic keeps the ring, at least, ms: the whole
 * U→ring unroll plus a third of a second of roll. A request that settles in
 * 80ms would otherwise start the unroll and reverse it mid-move — a twitch
 * rather than a report.
 */
export const TRAFFIC_HOLD_MS = Math.round(TWEEN_DURATION.toRing * 1000) + 350;

/** The scheduler's state, in the mark's vocabulary. */
export function trafficOf(state: SchedulerState | null): PanelTopOktaTraffic {
  if (!state) return 'idle';
  if (state.status === 'cooldown') return 'cooldown';
  if (state.status === 'throttled') return 'throttled';
  if (state.status === 'processing' || state.activeRequests > 0 || state.queueLength > 0) {
    return 'busy';
  }
  return 'idle';
}

/** `value`, except that a non-idle value is held for {@link TRAFFIC_HOLD_MS} after it ends. */
function useHeldTraffic(value: PanelTopOktaTraffic): PanelTopOktaTraffic {
  const [held, setHeld] = useState<PanelTopOktaTraffic>(value);
  // Adjusted during render: traffic shows on the frame it starts, never late.
  if (value !== 'idle' && value !== held) setHeld(value);
  useEffect(() => {
    if (value !== 'idle' || held === 'idle') return;
    const timer = window.setTimeout(() => setHeld('idle'), TRAFFIC_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [value, held]);
  return held;
}

/** True for {@link NAVIGATION_ROLL_MS} after `key` changes; never on first render. */
function useNavigating(key: string): boolean {
  const [seen, setSeen] = useState(key);
  const [navigating, setNavigating] = useState(false);
  // Adjusted during render so the roll starts on the frame the address changes.
  if (seen !== key) {
    setSeen(key);
    setNavigating(true);
  }
  useEffect(() => {
    if (!navigating) return;
    const timer = window.setTimeout(() => setNavigating(false), NAVIGATION_ROLL_MS);
    return () => window.clearTimeout(timer);
  }, [navigating, seen]);
  return navigating;
}

/**
 * Derive the panel top's state.
 *
 * @param options - See {@link UsePanelTopChromeOptions}.
 */
export function usePanelTopChrome({
  page,
  activeTab,
  targetTabId,
  handoff,
  menuOpen,
  introPhase,
}: UsePanelTopChromeOptions): PanelTopChrome {
  const published = usePanelAddress();
  const address = toPanelTopAddress(published, activeTab);
  const addressKey = addressKeyOf(address, activeTab);
  const navigating = useNavigating(addressKey);

  const expired = useSessionExpiry(targetTabId);
  const session = sessionOf(page, expired, targetTabId);

  // The shell's one snapshot mount. Its flags cover syncs requested through it.
  const index = useOrgEntityIndex();
  const collections = [index.groups, index.rules, index.apps, index.appGroups];
  const syncing = collections.some((c) => c.isSyncing);
  const syncFailed = collections.some((c) => c.error !== null);
  const traffic = useHeldTraffic(trafficOf(useScheduler().state));

  const panelEntity = panelEntityOf(published?.tabId === activeTab ? published : null);
  const offer = useHandoffOffer({
    oktaEntity: handoff.offer ? { key: handoff.offer.id, name: handoff.offer.name } : null,
    panelEntityKey: panelEntity?.id ?? null,
    onShowHere: handoff.accept,
  });

  const pointingAtOkta = usePointingAtOkta();
  const mark = usePanelTopMark({
    oktaTab: oktaTabOf(page),
    navigating,
    syncing,
    syncFailed,
    traffic,
    menuOpen,
    offerOpen: offer.phase === 'open',
    offerRemaining: offer.remainingFraction,
    introPhase,
    pointingAtOkta,
  });

  return { published, address, addressKey, session, mark, offer };
}
