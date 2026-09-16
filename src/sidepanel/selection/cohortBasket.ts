/**
 * @module sidepanel/selection/cohortBasket
 * @description A basket that is not *the* basket: a cohort assembled with a
 * filter rather than with ticks.
 *
 * A {@link SelectionBasket} is a plain value — `{ picked }` and nothing else —
 * so a surface may build one without going near
 * {@link module:sidepanel/selection/selectionStore}. That is what lets a verb
 * run from outside the Selection tab: the group detail rung hands its filtered
 * member list to the same {@link module:sidepanel/selection/verbs/types.BasketVerb}
 * the Actions pane runs, and the verb cannot tell the difference, because there
 * is no difference to tell.
 *
 * **Nothing here writes.** A reader who narrowed a roster to ask one question
 * did not thereby throw away the cohort they had been assembling elsewhere, and
 * the alternative — ticking the filtered set into the real basket on the
 * reader's behalf — would empty the user partition as a side effect of pressing
 * a button that said nothing about selection.
 *
 * `counts` is deliberately **not** built here. Callers use the existing
 * `countsByKind`, so "an empty partition is absent, not zero" (`docs/claims.md`)
 * keeps one implementation.
 */
import type { OktaUser } from '../../shared/types';
import { userDisplayName } from '../../shared/utils/userDisplay';
import type { SelectionBasket } from './selectionStore';

/**
 * Build an ad-hoc basket over a set of users.
 *
 * `pickedAt` records when the cohort was **derived**, stamped once for the whole
 * batch. That is the only true answer available: nobody ticked these rows, so
 * there is no per-row moment to record, and a per-row `Date.now()` would invent
 * an ordering the reader never expressed.
 *
 * @param users - The cohort, in the order the reader is looking at it.
 * @returns A basket holding one `user` entry per member, in that same order.
 */
export function userCohortBasket(users: readonly OktaUser[]): SelectionBasket {
  const pickedAt = Date.now();
  return {
    picked: users.map((user) => ({
      kind: 'user' as const,
      id: user.id,
      name: userDisplayName(user),
      pickedAt,
    })),
  };
}
