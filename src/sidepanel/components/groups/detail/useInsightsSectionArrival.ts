/**
 * @module sidepanel/components/groups/detail/useInsightsSectionArrival
 * @description Lands a group rung on one Insights section (today only MFA coverage), so a link
 * from Home arrives on the feature rather than one press short of it.
 *
 * @remarks
 * - An arrival does three things, once. First it switches the rung to Insights (already true
 *   on a fresh rung, whose `initialPane` names it; needed when the arrival targets the rung
 *   already open).
 * - Second, it opens the section and scrolls it to the top of the panel. The section is a
 *   `collapsible` `DetailSection` that reads `defaultOpen` once, so an arrival re-keys it, a
 *   fresh mount that starts open. The open flag is dropped once the reader leaves the pane, so
 *   a later visit finds it closed again.
 * - Third, it shows the scan's own confirm once the roster is in hand. The roster read is the
 *   rung's ordinary auto-load, within `AUTO_LOAD_MEMBER_CAP`; this hook never starts one. Over
 *   the cap, or with no tab connected, there is nothing to wait for and the arrival lands on the
 *   section's "Load members" button. A scan already run (or running, or failed) is left as it
 *   is.
 * - The confirm is the stopping point because it states what the scan reads, and a link must
 *   never be the thing that starts a per-member walk.
 * - Each arrival is a fresh object and is spent on first sight, so a re-render never re-opens
 *   the section and a second navigation with the same destination does.
 * - Nothing happens while the tab is hidden ("Tabs stay mounted").
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { SourceStatus } from '../../../hooks/useGroupSource';
import type { MfaScanStatus } from '../../../../shared/types';
import type { GroupInsightsSection } from './groupDetailTab';

/** A request to land on one Insights section, identified by object reference. */
export interface InsightsSectionArrival {
  /** The section to open. */
  section: GroupInsightsSection;
}

/** What the Insights pane needs to honour an arrival at its MFA coverage section. */
export interface MfaCoverageLanding {
  /** Re-keys the section; it changes once per arrival, so the section remounts open. */
  key: number;
  /** Whether the section mounts open. `true` only until the arrival has been shown. */
  open: boolean;
  /** Attached to the section's wrapper, so the arrival can scroll it into view. */
  ref: RefObject<HTMLDivElement | null>;
}

/** The landing's own bookkeeping: which arrival it last accepted, and its section's state. */
interface LandingState {
  /** The arrival last accepted, so a re-render is not a second arrival. */
  arrival: InsightsSectionArrival | null;
  /** Bumped per arrival; the section's React key. */
  key: number;
  /** Whether the section mounts open. */
  open: boolean;
  /** Whether the pane has been on screen since this arrival was accepted. */
  shown: boolean;
}

/** Before any arrival. */
const RESTING: LandingState = { arrival: null, key: 0, open: false, shown: false };

/** Options for {@link useInsightsSectionArrival}. */
interface UseInsightsSectionArrivalOptions {
  /** The pending arrival, or nothing. A new object is a new arrival. */
  arrival: InsightsSectionArrival | null | undefined;
  /** The rung's group id; an arrival waiting on one group's roster dies with it. */
  groupId: string;
  /** Whether the Groups tab is the one on screen. Nothing happens while hidden. */
  isActive: boolean;
  /** Whether the Insights pane is the rung's active pane. */
  insightsShown: boolean;
  /** Switches the rung to its Insights pane. */
  showInsights: () => void;
  /** Status of the rung's roster read. */
  memberStatus: SourceStatus;
  /** The loaded roster's size, or `null` before it has loaded. */
  rosterSize: number | null;
  /** Whether the rung loads the roster itself: within the auto-load cap, with a tab connected. */
  rosterAutoLoads: boolean;
  /** The MFA scan's lifecycle status. */
  scanStatus: MfaScanStatus;
  /** Moves the MFA scan to its confirm; never runs it. */
  requestConfirm: () => void;
}

/**
 * Honours an {@link InsightsSectionArrival} on a group rung: Insights pane, MFA
 * coverage open and in view, and the scan's confirm showing once the roster is
 * loaded.
 *
 * @returns The landing to hand to `GroupInsightsPane`.
 */
export function useInsightsSectionArrival({
  arrival,
  groupId,
  isActive,
  insightsShown,
  showInsights,
  memberStatus,
  rosterSize,
  rosterAutoLoads,
  scanStatus,
  requestConfirm,
}: UseInsightsSectionArrivalOptions): MfaCoverageLanding {
  const reducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const scrolledKeyRef = useRef(0);
  const [landing, setLanding] = useState<LandingState>(RESTING);
  // The group whose roster the confirm is waiting on, or `null` once spent.
  const [armingFor, setArmingFor] = useState<string | null>(null);

  /*
    Adjusted during render rather than in an effect, so the arrival and the pane
    switch land in one commit. `showInsights` is the calling rung's own state
    setter, which React allows during that component's render.
  */
  if (arrival && arrival !== landing.arrival && isActive) {
    setLanding({ arrival, key: landing.key + 1, open: true, shown: false });
    setArmingFor(groupId);
    showInsights();
  } else if (landing.open && insightsShown && !landing.shown) {
    setLanding({ ...landing, shown: true });
  } else if (landing.open && landing.shown && !insightsShown) {
    // The reader has left the pane: a later visit finds the section closed.
    setLanding({ ...landing, open: false });
  }

  // Scroll once per arrival, after the re-keyed section has mounted. Child
  // effects run first, so the pane's ref is attached by the time this reads it.
  useEffect(() => {
    if (!landing.open || !insightsShown || !isActive) return;
    if (scrolledKeyRef.current === landing.key) return;
    scrolledKeyRef.current = landing.key;
    ref.current?.scrollIntoView?.({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [landing.open, landing.key, insightsShown, isActive, reducedMotion]);

  // Show the confirm once the roster is ready, or stand down when it never will be.
  useEffect(() => {
    if (armingFor === null || !isActive) return;
    const spend = (): void => setArmingFor(null);
    // A different group, or a reader who has left the pane: the confirm would
    // surface somewhere the arrival did not ask for.
    if (armingFor !== groupId || !insightsShown) return spend();
    // Scanned, scanning, failed or already confirming: the section shows that.
    if (scanStatus !== 'idle') return spend();
    if (memberStatus === 'done' && rosterSize !== null) {
      if (rosterSize > 0) requestConfirm();
      return spend();
    }
    const waiting = memberStatus === 'loading' || (memberStatus === 'idle' && rosterAutoLoads);
    if (!waiting) spend();
  }, [
    armingFor,
    isActive,
    groupId,
    insightsShown,
    scanStatus,
    memberStatus,
    rosterSize,
    rosterAutoLoads,
    requestConfirm,
  ]);

  return { key: landing.key, open: landing.open, ref };
}
