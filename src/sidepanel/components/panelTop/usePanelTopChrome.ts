/**
 * @module sidepanel/components/panelTop/usePanelTopChrome
 * @description Everything the panel top shows, derived from what the panel knows.
 *
 * Two subjects, on two lines. The **path** is what the panel is browsing — the
 * active tab's published {@link PanelAddress}. The **Okta context** reports the live
 * Okta tab — the connection, Okta pushing back, snapshot sync, and the entity the
 * Okta tab moved to (the offer). Neither describes the other's entity. The Menu
 * button's glyph reports neither: it rests, opens and plays the intro.
 *
 * Every input has a real source: the Okta tab from the page context's connection
 * state, a 401 from `useSessionExpiry`, traffic from the scheduler, sync and sync
 * failure from the org snapshot's own flags, the offer from {@link useHandoffOffer},
 * the intro phase from the shell's `usePanelTopIntro`, and the pointing-at-Okta flag
 * from `OktaIntentContext`.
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
import { addressKeyOf, panelEntityOf, toPanelTopAddress } from './panelTopAddress';
import { useHandoffOffer, type UseHandoffOfferResult } from './useHandoffOffer';
import {
  usePanelTopMark,
  type PanelTopIntroPhase,
  type PanelTopMarkState,
} from './usePanelTopMark';
import {
  resolveOktaContext,
  type OktaContextState,
  type OktaSession,
  type OktaTraffic,
} from './resolveOktaContext';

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
  /** The path line's data. */
  address: PanelTopAddress;
  /** Identity of the place shown. */
  addressKey: string;
  /** The panel's link to the Okta tab — the launchpad's session line reads it too. */
  session: OktaSession;
  /** The Menu button's glyph. */
  mark: PanelTopMarkState;
  /** The Okta context: its status word and its ring. */
  okta: OktaContextState;
  /** The Okta-tab offer. */
  offer: UseHandoffOfferResult;
}

/** The session state. A 401 outranks everything the connection says. */
function sessionOf(
  page: OktaPageContext,
  expired: boolean,
  targetTabId: number | null,
): OktaSession {
  if (expired) return 'signed-out';
  if (page.connectionStatus === 'connected') return 'live';
  if (page.connectionStatus === 'connecting' || page.isLoading) return 'connecting';
  // A terminal failure keeps the tab id only when the tab exists but did not answer.
  return targetTabId === null ? 'no-tab' : 'unreachable';
}

/**
 * How long a burst of Okta traffic keeps the ring rolling, at least, ms: a whole
 * tween's length plus a third of a second of roll. A request that settles in 80ms
 * would otherwise start the roll and stop it mid-move — a twitch rather than a
 * report.
 */
export const TRAFFIC_HOLD_MS = Math.round(TWEEN_DURATION.toRing * 1000) + 350;

/** The scheduler's state, in the Okta context's vocabulary. */
export function trafficOf(state: SchedulerState | null): OktaTraffic {
  if (!state) return 'idle';
  if (state.status === 'cooldown') return 'cooldown';
  if (state.status === 'throttled') return 'throttled';
  if (state.status === 'processing' || state.activeRequests > 0 || state.queueLength > 0) {
    return 'busy';
  }
  return 'idle';
}

/** `value`, except that a non-idle value is held for {@link TRAFFIC_HOLD_MS} after it ends. */
function useHeldTraffic(value: OktaTraffic): OktaTraffic {
  const [held, setHeld] = useState<OktaTraffic>(value);
  // Adjusted during render: traffic shows on the frame it starts, never late.
  if (value !== 'idle' && value !== held) setHeld(value);
  useEffect(() => {
    if (value !== 'idle' || held === 'idle') return;
    const timer = window.setTimeout(() => setHeld('idle'), TRAFFIC_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [value, held]);
  return held;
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
  const mark = usePanelTopMark({ menuOpen, introPhase });
  const okta = resolveOktaContext({
    session,
    traffic,
    syncing,
    syncFailed,
    introRunning: introPhase !== 'done',
    pointingAtOkta,
  });

  return { published, address, addressKey, session, mark, okta, offer };
}
