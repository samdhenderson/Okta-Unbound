/**
 * @module sidepanel/components/panelTop/OktaContext
 * @description The panel top's Okta context, leading its second row: the live Okta
 * tab, stated in words on a blue pill — its ring, its status, and the offer when it
 * moved somewhere new. The pill is as wide as it needs, up to the row's free width,
 * so a long tab name is cut at its end rather than crowding the pill.
 *
 * Its own subject, drawn on its own surface (`primary-light` with a
 * `primary-highlight` rule) so it never reads as part of the grey path field above,
 * which is what the panel is browsing. Every state is a word
 * ({@link module:sidepanel/components/panelTop/resolveOktaContext}): `Live`,
 * `Connecting`, `No Okta tab`, `Not connected`, `Signed out`, `Rate limited`,
 * `Throttled`, `Sync failed`. Tone is never the only signal.
 *
 * **The pill states; it never acts on the connection.** When the connection needs
 * something done — no tab, an unreachable tab, an ended session — the
 * {@link module:sidepanel/components/panelTop/ConnectionBanner} under the panel top
 * carries the sentence and the one action (`docs/page-shell.md`).
 *
 * **The offer.** When the Okta tab lands on an entity the panel is not showing,
 * the pill grows "Okta tab: **name**", **Show here** and a dismiss. It stays until
 * one of those is pressed, or the Okta tab moves on — there is no countdown. While
 * the tab is live, the offer stands in for the word `Live` (still read to a screen
 * reader), since naming the tab's page already says it is live. A problem state
 * never yields: its word stays, and the offer's name truncates instead. In a
 * narrow pill the "Okta tab:" lead goes to screen-reader text; the dismiss never
 * shrinks, and below a 400px panel Show here steps down a size rather than drop out.
 *
 * Contrast, measured against `primary-light` (`docs/design-system.md`):
 * `primary-dark` 7.95:1, `neutral-700` 7.90:1, `danger-text` 4.54:1,
 * `warning-text` 4.53:1.
 */
import React, { useCallback, useState } from 'react';
import { Button, IconButton, KeyMark, stillFormation } from '../shared';
import Icon from '../shared/Icon';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { OktaContextState, OktaStatus, OktaTone } from './resolveOktaContext';

/** What each status says. */
const STATUS_WORD: Record<OktaStatus, string> = {
  connecting: 'Connecting',
  live: 'Live',
  'no-tab': 'No Okta tab',
  unreachable: 'Not connected',
  'signed-out': 'Signed out',
  'rate-limited': 'Rate limited',
  throttled: 'Throttled',
  'sync-failed': 'Sync failed',
};

/** The word's ink per tone. */
const WORD_CLASS: Record<OktaTone, string> = {
  live: 'text-primary-dark',
  neutral: 'text-neutral-700',
  warning: 'text-warning-text',
  danger: 'text-danger-text',
};

/** The ring's ink per tone. */
const RING_CLASS: Record<OktaTone, string> = {
  live: 'text-primary',
  neutral: 'text-neutral-600',
  warning: 'text-warning',
  danger: 'text-danger',
};

/** The Okta tab's entity, offered for the panel. */
export interface OktaOffer {
  /** The entity's display name, as the live page reported it. */
  name: string;
  /** Open it in the panel. */
  onShowHere: () => void;
  /** Decline it, for this entity. */
  onDismiss: () => void;
}

/** Props for {@link OktaContext}. */
export interface OktaContextProps {
  /** The resolved status and ring. */
  state: OktaContextState;
  /** The offer, while one stands; `null` or omitted otherwise. */
  offer?: OktaOffer | null;
}

/** The ring beside the word: the still ring at rest, moving with the Okta tab's traffic. */
const OktaRing: React.FC<{ state: OktaContextState }> = ({ state }) => {
  const reduced = useReducedMotion();
  const [motionOff, setMotionOff] = useState(false);
  const wrapRef = useCallback((el: Element | null) => {
    if (el) setMotionOff(el.closest('[data-motion="off"]') != null);
  }, []);
  const snap = reduced || motionOff;
  return (
    <span
      ref={wrapRef}
      aria-hidden="true"
      className={`inline-flex size-6 shrink-0 transition-transform duration-(--dur-move) ease-(--ease-standard) ${state.raised ? 'scale-115' : 'scale-100'}`}
    >
      <KeyMark
        formation={snap ? stillFormation(state.formation) : state.formation}
        params={!snap && state.rollSpeed !== undefined ? { speed: state.rollSpeed } : undefined}
        snap={snap}
        className={`size-full transition-colors duration-(--dur-travel) ease-(--ease-standard) ${RING_CLASS[state.tone]}`}
      />
    </span>
  );
};

/** The Okta context — see the module description. */
const OktaContext: React.FC<OktaContextProps> = ({ state, offer }) => {
  const { status, tone } = state;
  // The offer names the tab's page, which already says it is live.
  const wordYields = offer != null && status === 'live';

  return (
    <div className="@container flex min-w-0 flex-1">
      <div
        role="group"
        aria-label="Okta tab"
        className={`inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-primary-highlight bg-primary-light pl-1 ${offer ? 'pr-0.5' : 'pr-3'}`}
      >
        <OktaRing state={state} />
        <span
          className={`shrink-0 text-xs font-semibold whitespace-nowrap ${WORD_CLASS[tone]} ${wordYields ? 'sr-only' : ''}`}
        >
          {STATUS_WORD[status]}
        </span>
        {offer && (
          <div role="group" aria-label="Okta tab offer" className="flex min-w-0 items-center gap-1">
            {!wordYields && (
              <span aria-hidden="true" className="text-neutral-600">
                ·
              </span>
            )}
            <span className="min-w-0 truncate text-xs text-primary-dark">
              <span className="@max-[300px]:sr-only">Okta tab: </span>
              <span className="font-semibold">{offer.name}</span>
            </span>
            {/* Below a 400px panel it shrinks a step rather than drop out of the pill. */}
            <Button
              variant="primary"
              size="xs"
              onClick={offer.onShowHere}
              className="shrink-0 max-[400px]:min-h-5 max-[400px]:px-1.5 max-[400px]:text-[11px]"
            >
              Show here
            </Button>
            <IconButton
              label="Dismiss the offer"
              variant="subtle"
              size="sm"
              onClick={offer.onDismiss}
              className="shrink-0 rounded-full"
            >
              <Icon type="close" size="xs" />
            </IconButton>
          </div>
        )}
      </div>
    </div>
  );
};

export default OktaContext;
