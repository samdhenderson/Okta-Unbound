/**
 * @module guide/fixtures/concierge
 * @description What the concierge says for a demo-org page, built the way
 * `useConcierge` builds it, without the hook.
 *
 * The hook reads a group's member count from Okta, which the frame rule
 * forbids here (`docs/guide.md`), so the count comes from the demo org instead
 * and every other word runs through the same pure functions the hook calls:
 * `conciergeCards` for the cards, `askText` and `cardHowText` for their words,
 * and each verb's own `cost` through `costSentence`. Nothing is cached in a
 * fresh panel, so the quote is for every read the card would make.
 *
 * The Home and command palette chapters both render it, so the greeting the
 * palette opens over is the one the Home chapter explains.
 */
import { conciergeCards, PIN_COST } from '../../sidepanel/ask/concierge';
import {
  askText,
  cardHowText,
  greetingText,
  pageLineText,
  pinHowText,
} from '../../sidepanel/ask/copy';
import { ASK_VERBS, type CostFacts, type WarmRead } from '../../sidepanel/ask/registry';
import type { EntityRef } from '../../sidepanel/ask/slots';
import type { Concierge, ConciergeCardView } from '../../sidepanel/hooks/useConcierge';
import { costSentence } from '../../sidepanel/selection/verbs/costSentence';
import { currentGroupsById } from '../../sidepanel/demo/snapshot';

/** The Pin card's words, as `useConcierge` writes them. */
const PIN_HOW = pinHowText(costSentence(PIN_COST));

/** A demo group's member count, as `expand=stats` reports it. */
export function demoMemberCount(groupId: string): number | null {
  return currentGroupsById().get(groupId)?._embedded?.stats?.usersCount ?? null;
}

/**
 * What a cost quote knows: the demo org's member counts, and which reads are
 * already in memory. A fresh panel has none.
 *
 * @param warm - The reads a run has already made.
 */
export function demoCostFacts(warm: readonly WarmRead[] = []): CostFacts {
  const held = new Set(warm.map((read) => JSON.stringify(read)));
  return {
    isWarm: (read) => held.has(JSON.stringify(read)),
    memberCount: demoMemberCount,
  };
}

/**
 * The concierge for one page of the demo org.
 *
 * @param page - The entity the live tab is on.
 * @param hour - The reader's local hour, for the greeting.
 */
export function conciergeFor(page: EntityRef, hour: number): Concierge {
  const facts = demoCostFacts();
  const memberCount = page.kind === 'group' ? demoMemberCount(page.id) : null;
  const cards = conciergeCards(page).map((card, i): ConciergeCardView => {
    if (card.kind === 'pin') {
      return { key: `pin:${card.entity.id}`, card, text: `Pin ${card.entity.name}`, how: PIN_HOW };
    }
    const { ask } = card;
    const cost = costSentence(ASK_VERBS[ask.verb].cost(ask.slots, facts));
    return { key: `${ask.verb}:${i}`, card, text: askText(ask), how: cardHowText(ask, cost) };
  });
  return {
    greeting: greetingText(hour),
    line: pageLineText(page, true, memberCount),
    settled: true,
    cards,
  };
}
