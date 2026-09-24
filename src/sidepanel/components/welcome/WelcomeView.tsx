/**
 * @module sidepanel/components/welcome/WelcomeView
 * @description The side panel's first-run welcome: one card on the canvas, in
 * place of the shell, until the reader presses one of its two buttons.
 *
 * Pure render. The gate that decides whether it shows, and what the buttons
 * write, lives in {@link module:sidepanel/hooks/useWelcomeGate}; this view only
 * reports which button was pressed and states the connection it was given.
 *
 * Motion, all of it from the token scale in `tailwind.css`:
 * - Arrival is one cascade. The card is a `.rise-in-stagger` wrapper, so its
 *   five children (icon, heading, sentence, buttons, connection line) rise in
 *   at the stagger's own step, and the icon's disc settles on `--ease-affirm`
 *   from a hair small, the one overshoot on the page. The disc is the only
 *   place JS decides: it starts small and grows on mount, and under reduced
 *   motion it starts at rest so nothing is ever waiting on a transition.
 * - The connection line has two states. A dot beside the text is a hollow ring
 *   while nothing is connected and a filled success mark once something is,
 *   and the swap between them is a transition, not a cut. The text is keyed on
 *   the hostname so a new answer rises in where the old one stood; the line's
 *   box never moves.
 * - The buttons sit on the response layer already: shared `Button` carries
 *   `.press`.
 */
import React, { useEffect, useState } from 'react';
import { Button } from '../shared';
import Icon from '../shared/Icon';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { ConnectionStatus } from '../../hooks/useOktaTabContext';

/** Props for {@link WelcomeView}. */
export interface WelcomeViewProps {
  /** Whether the panel has a live Okta tab. Drives the connection line. */
  connectionStatus: ConnectionStatus;
  /** Origin of the connected org, or `null` before one resolves. Only its hostname is shown. */
  oktaOrigin: string | null;
  /** Pressed "Open the user guide". */
  onOpenGuide: () => void;
  /** Pressed "Start using it". */
  onDismiss: () => void;
}

/**
 * The hostname of a connected org, or `null` when the panel is not connected or
 * the origin does not parse. Parsed with the URL API, never by substring.
 */
function connectedHostname(status: ConnectionStatus, origin: string | null): string | null {
  if (status !== 'connected' || origin === null) return null;
  try {
    return new URL(origin).hostname;
  } catch {
    return null;
  }
}

/**
 * True once the component has committed its first frame. The icon's disc reads
 * this to grow from its small starting size, so the growth is a transition the
 * reader sees rather than a state it mounted in. Under reduced motion the disc
 * starts at rest and this flag is never consulted.
 */
function useSettled(reduced: boolean): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setSettled(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return settled || reduced;
}

/** The first-run welcome. Fills the panel and sits on the canvas as one white card. */
const WelcomeView: React.FC<WelcomeViewProps> = ({
  connectionStatus,
  oktaOrigin,
  onOpenGuide,
  onDismiss,
}) => {
  const hostname = connectedHostname(connectionStatus, oktaOrigin);
  const reduced = useReducedMotion();
  const settled = useSettled(reduced);

  return (
    <main className="flex flex-col h-screen overflow-y-auto bg-canvas p-(--sp-gutter)">
      <div className="rise-in-stagger m-auto w-full max-w-md bg-white border border-neutral-200 rounded-md p-(--sp-card) text-center">
        <div className="mb-4">
          <div
            className={`inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-light transition-transform duration-(--dur-move) ease-(--ease-affirm) ${
              settled ? 'scale-100' : 'scale-75'
            }`}
          >
            <Icon type="sparkles" size="xl" className="text-primary-text" />
          </div>
        </div>

        <h1
          className="text-xl font-semibold text-neutral-900 mb-2"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Welcome to Okta Unbound
        </h1>

        <p className="text-neutral-600 mb-6">
          Answers about who has what, why, and what happens if you change it, beside the console you
          already use.
        </p>

        <div className="flex flex-col gap-(--sp-field)">
          <Button variant="primary" fullWidth onClick={onOpenGuide}>
            Open the user guide
          </Button>
          <Button variant="secondary" fullWidth onClick={onDismiss}>
            Start using it
          </Button>
        </div>

        <p className="inline-flex items-center justify-center gap-2 text-sm text-neutral-600 mt-6">
          <span
            aria-hidden="true"
            data-connected={hostname !== null}
            className={`shrink-0 w-2 h-2 rounded-full border transition-[background-color,border-color,transform] duration-(--dur-tell) ease-(--ease-affirm) ${
              hostname === null
                ? 'bg-transparent border-neutral-400 scale-100'
                : 'bg-success border-success scale-125'
            }`}
          />
          <span key={hostname ?? 'none'} className="animate-rise-in">
            {hostname === null
              ? 'Open an Okta admin tab to connect.'
              : `Connected to ${hostname}. You're set.`}
          </span>
        </p>
      </div>
    </main>
  );
};

export default WelcomeView;
