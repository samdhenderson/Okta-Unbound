/**
 * @module sidepanel/hooks/useConcierge
 * @description What the concierge says on Home: a greeting, where the reader
 * is, and three questions about it.
 *
 * Every word is established. The page entity names itself; a group's member
 * count joins the line once its one read (`entityFacts`, `expand=stats`) has
 * come back, never as a placeholder number. The cards are
 * {@link module:sidepanel/ask/concierge}'s: each prefills only the page, and
 * says either what running it will spend or what the reader still chooses.
 * The Pin card is left out once the page is already pinned — a verb with
 * nothing to do is omitted, not shown disabled.
 *
 * `settled` says the line will not change under a typed show: a group page is
 * settled once its read has answered or failed.
 */
import { useMemo, useState } from 'react';
import { conciergeCards, PIN_COST, type ConciergeCard } from '../ask/concierge';
import { askText, cardHowText, greetingText, pageLineText, pinHowText } from '../ask/copy';
import { cacheCostFacts } from '../ask/engines/reads';
import { ASK_VERBS } from '../ask/registry';
import type { EntityRef } from '../ask/slots';
import type { EntityFactsApi } from '../entityFacts/entityFacts';
import type { WorkingSetKind } from '../../shared/storage/workingSetStore';
import { costSentence } from '../selection/verbs/costSentence';
import { useEntityFacts } from './useEntityFacts';

/** One card, as the concierge shows it. */
export interface ConciergeCardView {
  /** Stable across renders. */
  key: string;
  /** What choosing it does. */
  card: ConciergeCard;
  /** The question, or the pin, in words. */
  text: string;
  /** What it will spend, or what is left to choose. */
  how: string;
}

/** What {@link useConcierge} returns. */
export interface Concierge {
  /** The time-of-day greeting. */
  greeting: string;
  /** Where the reader is, and the question. */
  line: string;
  /** Whether {@link Concierge.line} is final for this page. */
  settled: boolean;
  /** The cards, in order; none without a page a question can take. */
  cards: ConciergeCardView[];
}

/** Options for {@link useConcierge}. */
export interface UseConciergeOptions {
  /** The scheduler-routed transport. */
  api: EntityFactsApi;
  /** The connected org. */
  oktaOrigin: string | null | undefined;
  /** The entity the live tab is on, when a question can take it. */
  page: EntityRef | null;
  /** Whether an Okta tab is connected. */
  connected: boolean;
  /** Whether Home is on screen. */
  isActive: boolean;
  /** Whether an entity is already pinned. */
  isPinned: (kind: WorkingSetKind, id: string) => boolean;
}

/**
 * Compose the concierge for the current page.
 *
 * @param options - See {@link UseConciergeOptions}.
 */
export function useConcierge({
  api,
  oktaOrigin,
  page,
  connected,
  isActive,
  isPinned,
}: UseConciergeOptions): Concierge {
  // Read once: a greeting that changed under the reader mid-session would be noise.
  const [hour] = useState(() => new Date().getHours());
  const group = connected && page?.kind === 'group' ? page : null;
  const facts = useEntityFacts(api, oktaOrigin, group, isActive && group !== null);

  const memberCount =
    facts.lookup?.kind === 'found' && facts.lookup.facts.kind === 'group'
      ? facts.lookup.facts.memberCount
      : null;
  const settled = group === null || facts.lookup !== null || facts.failed;
  const pinned = page !== null && isPinned(page.kind, page.id);

  const cards = useMemo((): ConciergeCardView[] => {
    if (!connected) return [];
    const costFacts = cacheCostFacts(oktaOrigin);
    return conciergeCards(page).flatMap((card, i): ConciergeCardView[] => {
      if (card.kind === 'pin') {
        if (pinned) return [];
        return [
          {
            key: `pin:${card.entity.id}`,
            card,
            text: `Pin ${card.entity.name}`,
            how: pinHowText(costSentence(PIN_COST)),
          },
        ];
      }
      const { ask } = card;
      const cost = costSentence(ASK_VERBS[ask.verb].cost(ask.slots, costFacts));
      return [{ key: `${ask.verb}:${i}`, card, text: askText(ask), how: cardHowText(ask, cost) }];
    });
  }, [connected, oktaOrigin, page, pinned]);

  return {
    greeting: greetingText(hour),
    line: pageLineText(connected ? page : null, connected, memberCount),
    settled,
    cards,
  };
}
