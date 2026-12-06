/**
 * @module sidepanel/components/panelTop/useHandoffOffer
 * @description The Okta-tab offer, in the phases `none` and `open`. It opens when the live
 * Okta tab lands on an entity the panel is not showing.
 *
 * @remarks
 * - The offer opens in the chrome bar's Okta context and stays: there is no countdown.
 * - It ends when the reader takes it up with Show here, when the Okta tab moves on (a new
 *   entity re-opens it for that one; no entity clears it), or when the panel arrives at the
 *   offered entity by any route, the quick flip-back included.
 * - It offers and never navigates. {@link UseHandoffOfferResult.showHere} hands the key to the
 *   caller and clears the offer, nothing more.
 * - Only a change opens an offer. The entity the Okta tab is already on when the hook mounts
 *   is not one.
 *
 * @see docs/page-shell.md
 */
import { useCallback, useState } from 'react';

/** Where the offer is in its life. */
export type HandoffOfferPhase = 'none' | 'open';

/** The entity the live Okta tab is showing. */
export interface HandoffOfferEntity {
  /** Stable identity, normally the Okta id. */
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
  /** The offered entity while open; `null` otherwise. */
  entity: HandoffOfferEntity | null;
  /** Accept the offer: hands the key to `onShowHere` and clears. */
  showHere: () => void;
}

/**
 * Run the Okta-tab offer for one panel.
 *
 * @example
 * ```ts
 * const offer = useHandoffOffer({ oktaEntity, panelEntityKey, onShowHere: openEntity });
 * offer.phase === 'open' && <OktaContext offer={{ name: offer.entity.name, … }} />
 * ```
 */
export function useHandoffOffer({
  oktaEntity,
  panelEntityKey,
  onShowHere,
}: UseHandoffOfferOptions): UseHandoffOfferResult {
  const oktaKey = oktaEntity?.key ?? null;
  const [state, setState] = useState<{ seenKey: string | null; phase: HandoffOfferPhase }>(() => ({
    seenKey: oktaKey,
    phase: 'none',
  }));

  // Re-derive on an Okta-tab change during render, not in an effect, so the offer
  // never paints one frame late. A change to an entity the panel is not showing
  // opens a fresh offer; any other change (no entity, or the panel's own) clears it.
  if (state.seenKey !== oktaKey) {
    const opens = oktaKey !== null && oktaKey !== panelEntityKey;
    setState({ seenKey: oktaKey, phase: opens ? 'open' : 'none' });
  }

  // The panel arriving at the offered entity (by any route) ends the offer for good,
  // so navigating away again does not bring it back for an entity already seen.
  const satisfied = oktaKey !== null && oktaKey === panelEntityKey;
  if (satisfied && state.phase !== 'none') {
    setState((prev) => ({ ...prev, phase: 'none' }));
  }
  const phase: HandoffOfferPhase = satisfied ? 'none' : state.phase;

  const showHere = useCallback(() => {
    if (oktaKey === null) return;
    setState((prev) => ({ ...prev, phase: 'none' }));
    onShowHere?.(oktaKey);
  }, [oktaKey, onShowHere]);

  return { phase, entity: phase === 'none' ? null : oktaEntity, showHere };
}
