/**
 * @module sidepanel/components/panelTop/useHandoffOffer
 * @description The Okta-tab offer's phase machine: `none → open → gathered`.
 *
 * When the live Okta tab lands on an entity the panel is not showing, the offer
 * folds down over the address bar (`open`) and counts down for
 * {@link OFFER_COUNTDOWN_MS}. Hovering or focusing the fold pauses the count.
 * At zero it folds away and leaves a chip in the address bar (`gathered`).
 * "Show here" clears it, and so does the Okta tab returning to the panel's
 * entity — the quick flip-back, which leaves no chip.
 *
 * It offers and never navigates: {@link UseHandoffOfferResult.showHere} hands the
 * key to the caller and clears the offer, nothing more. Only a *change* opens an
 * offer — the entity the Okta tab is already on when the hook mounts is not one.
 */
import { useCallback, useEffect, useState } from 'react';

/** How long the fold stays down before it gathers into a chip. Not a motion duration — a dwell. */
export const OFFER_COUNTDOWN_MS = 5000;
/** The countdown's resolution; the mark's lit-key count steps on it. */
export const OFFER_TICK_MS = 100;

/** Where the offer is in its life. */
export type HandoffOfferPhase = 'none' | 'open' | 'gathered';

/** The entity the live Okta tab is showing. */
export interface HandoffOfferEntity {
  /** Stable identity — normally the Okta id. */
  key: string;
  /** Display name, as the live page reported it. */
  name: string;
}

/** Options for {@link useHandoffOffer}. */
export interface UseHandoffOfferOptions {
  /** The live Okta tab's entity, or `null` when it is on no entity the panel can open. */
  oktaEntity: HandoffOfferEntity | null;
  /** The key of the entity the panel shows, or `null` at a section root. */
  panelEntityKey: string | null;
  /** Called with the offered key when the reader accepts. The caller navigates. */
  onShowHere?: (key: string) => void;
}

/** Return shape of {@link useHandoffOffer}. */
export interface UseHandoffOfferResult {
  /** The current phase. */
  phase: HandoffOfferPhase;
  /** The offered entity while the phase is not `none`; `null` otherwise. */
  entity: HandoffOfferEntity | null;
  /** Share of the countdown left, `1 → 0` while `open`; `0` once gathered, `1` with no offer. */
  remainingFraction: number;
  /** Whether the fold is held (hovered or focused), which pauses the countdown. */
  paused: boolean;
  /** Report the fold's hover/focus state. */
  setPaused: (paused: boolean) => void;
  /** Accept the offer: hands the key to `onShowHere` and clears. */
  showHere: () => void;
}

interface OfferState {
  /** The Okta key this state was derived from — a change re-derives it. */
  seenKey: string | null;
  phase: HandoffOfferPhase;
  remainingMs: number;
  paused: boolean;
}

const CLEARED = { phase: 'none', remainingMs: OFFER_COUNTDOWN_MS, paused: false } as const;

/**
 * Run the Okta-tab offer for one panel.
 *
 * @example
 * ```ts
 * const offer = useHandoffOffer({ oktaEntity, panelEntityKey, onShowHere: openEntity });
 * <HandoffFold open={offer.phase === 'open'} name={offer.entity?.name ?? ''} … />
 * ```
 */
export function useHandoffOffer({
  oktaEntity,
  panelEntityKey,
  onShowHere,
}: UseHandoffOfferOptions): UseHandoffOfferResult {
  const oktaKey = oktaEntity?.key ?? null;
  const [state, setState] = useState<OfferState>(() => ({
    seenKey: oktaKey,
    ...CLEARED,
  }));

  // Re-derive on an Okta-tab change during render, not in an effect, so the fold
  // never paints one frame late. A change to an entity the panel is not showing
  // opens a fresh offer; any other change (no entity, or the panel's own) clears it.
  if (state.seenKey !== oktaKey) {
    const opens = oktaKey !== null && oktaKey !== panelEntityKey;
    setState({ seenKey: oktaKey, ...CLEARED, ...(opens ? { phase: 'open' } : {}) });
  }

  // The panel arriving at the offered entity (by any route) ends the offer for good,
  // so navigating away again does not bring back a chip for an entity already seen.
  const satisfied = oktaKey !== null && oktaKey === panelEntityKey;
  if (satisfied && state.phase !== 'none') {
    setState((prev) => ({ ...prev, ...CLEARED }));
  }
  const phase: HandoffOfferPhase = satisfied ? 'none' : state.phase;

  const ticking = phase === 'open' && !state.paused;
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => {
      setState((prev) => {
        if (prev.phase !== 'open' || prev.paused) return prev;
        const remainingMs = prev.remainingMs - OFFER_TICK_MS;
        return remainingMs <= 0
          ? { ...prev, phase: 'gathered', remainingMs: 0, paused: false }
          : { ...prev, remainingMs };
      });
    }, OFFER_TICK_MS);
    return () => window.clearInterval(timer);
  }, [ticking]);

  const setPaused = useCallback((paused: boolean) => {
    setState((prev) => (prev.paused === paused ? prev : { ...prev, paused }));
  }, []);

  const showHere = useCallback(() => {
    if (oktaKey === null) return;
    setState((prev) => ({ ...prev, ...CLEARED }));
    onShowHere?.(oktaKey);
  }, [oktaKey, onShowHere]);

  const remainingFraction =
    phase === 'none' ? 1 : phase === 'gathered' ? 0 : state.remainingMs / OFFER_COUNTDOWN_MS;

  return {
    phase,
    entity: phase === 'none' ? null : oktaEntity,
    remainingFraction,
    paused: phase === 'open' && state.paused,
    setPaused,
    showHere,
  };
}
