/**
 * @module sidepanel/ask/concierge
 * @description The concierge's recommendation cards for the Okta page that is
 * open.
 *
 * **A card prefills only the page.** The entity the live tab is on fills its own
 * slot; the counterpart — the other user, the app to check, the attribute to
 * break down — stays empty, and the card lands on it with the picker open. The
 * panel does not guess who you meant to compare Joe with.
 *
 * A page with no entity a verb can take (a policy, the dashboard, an
 * unrecognised page) gets no cards: the greeting stands alone above the Ask
 * card rather than inventing a question.
 */
import { prefill, type AskPrefill } from './then';
import type { EntityRef } from './slots';
import type { VerbCost } from '../selection/verbs/types';

/**
 * What pinning spends: nothing in Okta. A pin is a local write, but its card
 * still states its spend through the cost model, so it reads like every other
 * card and cannot drift from the vocabulary they share.
 */
export const PIN_COST: VerbCost = { requests: 0, writes: 0 };

/** One recommendation card. */
export type ConciergeCard =
  /** A question, partly filled with the page entity. */
  | { kind: 'ask'; ask: AskPrefill }
  /** Keep the page entity on Home. Not a verb: it asks nothing. */
  | { kind: 'pin'; entity: EntityRef };

/**
 * The cards for one page.
 *
 * @param page - The entity the live Okta tab is on, or `null` for a page with
 * none a verb can take.
 * @returns Three cards for a group, user or app page; none otherwise.
 */
export function conciergeCards(page: EntityRef | null): ConciergeCard[] {
  if (!page) return [];
  const ask = (a: AskPrefill): ConciergeCard => ({ kind: 'ask', ask: a });
  switch (page.kind) {
    case 'group':
      return [
        ask(prefill('compose', { grp: page })),
        ask(prefill('build', { grp: page })),
        { kind: 'pin', entity: page },
      ];
    case 'user':
      return [
        ask(prefill('access', { u1: page })),
        ask(prefill('compare', { u1: page })),
        // The value is read from this user's profile once the reader picks the attribute.
        ask(prefill('find', {}, { kind: 'predicate-from-user', user: page })),
      ];
    case 'app':
      return [
        ask(prefill('access', { tgt: page })),
        ask(prefill('compare', { app: page })),
        ask(prefill('compose', {}, { kind: 'groups-granting-app', app: page })),
      ];
  }
}
