/**
 * @module sidepanel/components/home/concierge/ConciergeGreeting
 * @description The top of Home: a greeting, where the reader is, three
 * questions about it, and — for a new reader — the invitation to the guide.
 *
 * **The typed show plays once** (ADR-0012). On a first run the orb breathes,
 * the greeting types itself, the page line follows, and the cards assemble
 * when it ends. It waits for the page line to settle, so a group's member
 * count never arrives mid-sentence. Escape or a tap anywhere finishes it at
 * once (a tap on the greeting, not elsewhere on Home); either way it is
 * reported as played and never runs again unasked.
 * Every other open shows the same words at once. A screen reader hears each
 * line whole, once.
 *
 * The cards are an opening offer: Home withholds them (`showCards`) once the
 * reader has acted on the page, and offers them again on the next page.
 *
 * Answering the invitation, or choosing a card, removes the button that
 * was pressed; focus then moves to the greeting rather than falling to the
 * page. A pin is also announced, once its card has gone — focus says where
 * the reader is, not what changed.
 */
import React, { useEffect, useRef, useState } from 'react';
import type { ConciergeCard } from '../../../ask/concierge';
import type { Concierge } from '../../../hooks/useConcierge';
import { useTypewriter } from '../../../hooks/useTypewriter';
import type { IconType } from '../../shared/Icon';
import { VERB_ICON } from '../ask/verbIcons';
import GuideInvite from './GuideInvite';
import Orb from './Orb';
import RecommendationCard from './RecommendationCard';

/** Props for {@link ConciergeGreeting}. */
export interface ConciergeGreetingProps {
  /** What to say. */
  concierge: Concierge;
  /** Whether an Okta tab is connected. */
  connected: boolean;
  /** Play the typed first-run show. */
  show: boolean;
  /** The show finished or was skipped. */
  onShowDone: () => void;
  /** Offer the guide invitation. */
  invite: boolean;
  /** Open the guide. */
  onOpenGuide: () => void;
  /** Decline the invitation. */
  onDismissInvite: () => void;
  /** Choose a card. */
  onChoose: (card: ConciergeCard) => void;
  /**
   * Show the suggested questions. Home withholds them once the reader has acted
   * on the page, since every one is then a tap away in Ask. Defaults to `true`.
   */
  showCards?: boolean;
}

/**
 * The blinking bar at the end of the text being typed. Sized in the text's own
 * units, like a cursor, so it fits both the heading and the line: one em tall,
 * seated on the text's bottom, a border-width stroke rather than a spacing step.
 */
const Caret: React.FC = () => (
  <span className="inline-block h-[1em] border-l-2 border-primary align-text-bottom animate-caret" />
);

const iconOf = (card: ConciergeCard): IconType =>
  card.kind === 'pin' ? 'pin' : VERB_ICON[card.ask.verb];

/**
 * Render the greeting.
 *
 * @param props - See {@link ConciergeGreetingProps}.
 */
const ConciergeGreeting: React.FC<ConciergeGreetingProps> = ({
  concierge,
  connected,
  show,
  onShowDone,
  invite,
  onOpenGuide,
  onDismissInvite,
  onChoose,
  showCards = true,
}) => {
  const { greeting, line, settled, cards } = concierge;
  const [skipped, setSkipped] = useState(false);
  // Cards that assembled after a show keep that class when the show ends, so
  // they do not animate a second time; a replay starts unskipped.
  const [assembles, setAssembles] = useState(show);
  const [lastShow, setLastShow] = useState(show);
  if (show !== lastShow) {
    setLastShow(show);
    if (show) {
      setSkipped(false);
      setAssembles(true);
    }
  }
  const playing = show && !skipped;

  // The pin card last pressed. Announced only while its card is absent, so the
  // sentence states what the screen now shows rather than what was asked for.
  const [pinned, setPinned] = useState<{ key: string; name: string } | null>(null);
  const pinAnnouncement =
    pinned !== null && !cards.some(({ key }) => key === pinned.key)
      ? `Pinned ${pinned.name} to Home.`
      : '';

  // Set when a press will unmount its own button; read after the next commit.
  const sectionRef = useRef<HTMLElement>(null);
  const refocus = useRef(false);
  const removing =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      refocus.current = true;
      fn(...args);
    };
  useEffect(() => {
    if (!refocus.current) return;
    const active = document.activeElement;
    if (active === null || active === document.body) sectionRef.current?.focus();
    refocus.current = false;
  });

  const first = useTypewriter(greeting, { start: playing && settled, step: '--stagger-word' });
  const second = useTypewriter(line, { start: playing && first.done });
  const ended = playing && second.done;

  useEffect(() => {
    if (ended || (show && skipped)) onShowDone();
  }, [ended, show, skipped, onShowDone]);

  useEffect(() => {
    if (!playing) return;
    const onKey = (event: KeyboardEvent) => {
      // A modal or the launchpad that handled this Escape keeps it.
      if (event.key === 'Escape' && !event.defaultPrevented) setSkipped(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing]);

  const typing = playing && !ended;
  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label="Welcome"
      className="space-y-4"
      onPointerDown={typing ? () => setSkipped(true) : undefined}
    >
      <Orb dim={!connected} breathing={typing} />
      <p role="status" className="sr-only">
        {pinAnnouncement}
      </p>

      <div className="space-y-2">
        <h2
          className="text-2xl font-semibold tracking-tight text-neutral-900"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          <span className="sr-only">{greeting}</span>
          <span aria-hidden="true">
            {typing ? first.visible : greeting}
            {typing && !first.done && <Caret />}
          </span>
        </h2>
        <p className="text-base text-neutral-700">
          <span className="sr-only">{line}</span>
          <span aria-hidden="true">
            {typing ? second.visible : line}
            {typing && first.done && <Caret />}
          </span>
        </p>
      </div>

      {!typing && invite && (
        <GuideInvite onOpenGuide={removing(onOpenGuide)} onDismiss={removing(onDismissInvite)} />
      )}

      {!typing && showCards && cards.length > 0 && (
        <ul aria-label="Suggested questions" className="space-y-2">
          {cards.map(({ key, card, text, how }, i) => (
            <li
              key={key}
              className={assembles ? 'assemble' : 'animate-rise-in'}
              style={{ '--i': i } as React.CSSProperties}
            >
              <RecommendationCard
                text={text}
                how={how}
                icon={iconOf(card)}
                // Choosing any card withholds them all, so each press removes its own button.
                onChoose={removing(() => {
                  if (card.kind === 'pin') setPinned({ key, name: card.entity.name });
                  onChoose(card);
                })}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default ConciergeGreeting;
