/**
 * @module sidepanel/components/apps/detail/useAppArrival
 * @description Where an app's detail rung lands when a deep link opens it, and
 * the one Profiles scan that link may ask for.
 *
 * An {@link AppArrival} is created by
 * {@link module:sidepanel/components/apps/detail/useAppRung} each time a deep
 * link is consumed; a new object is a new arrival, so the same app opened twice
 * lands twice. {@link useAppDetailPane} holds the rung's open pane and moves it
 * to the arrival's pane. {@link useArrivalScan} spends a requested scan exactly
 * once: it presses the scan offer when the offer is there to press, and drops the
 * request otherwise, leaving the reader on Profiles with whatever the pane shows.
 */
import { useCallback, useEffect, useState } from 'react';
import type { AppDestination } from '../../../contexts/NavigationContext';
import type { AppDetailTab } from './appDetailTab';
import type { ProfilesState } from '../profiles/useAssignmentProfiles';

/** One deep-link landing on an app's rung. A new object is a new arrival. */
export interface AppArrival {
  /** The app the link opened. */
  readonly appId: string;
  /** Where in the rung it lands, and whether it starts the Profiles scan. */
  readonly destination: AppDestination;
}

/** What {@link useAppDetailPane} exposes. */
export interface AppDetailPane {
  /** The pane on screen. */
  activeTab: AppDetailTab;
  /** The reader picked a pane. Drops a scan the arrival asked for and has not spent. */
  selectTab: (tab: AppDetailTab) => void;
  /** Whether an arrival's scan is still owed on this app. */
  scanOwed: boolean;
  /** Mark the owed scan spent — started or withheld, it is not asked for again. */
  spendScan: () => void;
}

const landingPane = (arrival: AppArrival | null | undefined): AppDetailTab =>
  arrival?.destination.pane ?? 'access';

const owedScanFor = (arrival: AppArrival | null | undefined): string | null =>
  arrival?.destination.scan ? arrival.appId : null;

/**
 * Hold the rung's open pane, moving it to each new arrival's pane. Access is
 * where a rung opens when the arrival names no pane.
 *
 * @param appId - The app the rung shows.
 * @param arrival - The latest deep-link arrival, or `null` when the rung was opened by hand.
 */
export function useAppDetailPane(
  appId: string,
  arrival: AppArrival | null | undefined,
): AppDetailPane {
  const [activeTab, setActiveTab] = useState<AppDetailTab>(() => landingPane(arrival));
  // Keyed to the app, so a scan owed on one app is never spent on another.
  const [owedFor, setOwedFor] = useState<string | null>(() => owedScanFor(arrival));
  const [seen, setSeen] = useState(arrival);
  if (arrival !== seen) {
    setSeen(arrival);
    if (arrival) {
      setActiveTab(landingPane(arrival));
      setOwedFor(owedScanFor(arrival));
    }
  }

  const selectTab = useCallback((tab: AppDetailTab) => {
    setActiveTab(tab);
    setOwedFor(null);
  }, []);
  const spendScan = useCallback(() => setOwedFor(null), []);

  return { activeTab, selectTab, scanOwed: owedFor === appId, spendScan };
}

/** Options for {@link useArrivalScan}. */
export interface UseArrivalScanOptions {
  /** Whether an arrival's scan is owed. */
  owed: boolean;
  /** The Apps tab is visible and the Profiles pane is the one open. */
  ready: boolean;
  /** Whether an Okta tab is connected — the offer is not pressable without one. */
  connected: boolean;
  /** Where the Profiles pane stands. */
  state: ProfilesState;
  /** The scan offer's own action. */
  scan: () => void;
  /** Mark the owed scan spent. */
  spend: () => void;
}

/**
 * What an owed scan does in a given pane state: start it when the pane is
 * showing a pressable scan offer, wait while the preflight has not answered,
 * and withhold it in every other state.
 */
function arrivalScanVerdict(state: ProfilesState): 'start' | 'wait' | 'withhold' {
  switch (state.kind) {
    case 'offer':
    case 'stopped':
    case 'scan-failed':
      return 'start';
    case 'idle':
    case 'preparing':
      return 'wait';
    default:
      return 'withhold';
  }
}

/**
 * Spend an arrival's scan once the Profiles preflight has answered: press the
 * offer if the pane offers it, else drop the request. Waits while the Apps tab
 * is hidden or another pane is open; never runs twice.
 *
 * @param options - See {@link UseArrivalScanOptions}.
 */
export function useArrivalScan({
  owed,
  ready,
  connected,
  state,
  scan,
  spend,
}: UseArrivalScanOptions): void {
  useEffect(() => {
    if (!owed || !ready) return;
    // No tab, no offer to press: the reader lands on the offer as it stands.
    if (!connected) {
      spend();
      return;
    }
    const verdict = arrivalScanVerdict(state);
    if (verdict === 'wait') return;
    spend();
    if (verdict === 'start') scan();
  }, [owed, ready, connected, state, scan, spend]);
}
