/**
 * @module sidepanel/selection/verbs/costSentence
 * @description Turn a {@link VerbCost} into the sentence a reader agrees to.
 *
 * One function, used by the verb list and by the confirm, so the number quoted
 * beside a control and the number quoted in its confirm can never disagree.
 *
 * It states counts, never durations: how many requests a run issues is a fact
 * this app can state, how long they will take is one it would be guessing at
 * (`docs/claims.md`). A walk is **named** rather than folded into the request
 * count, because its length is decided by Okta's data rather than by this app's
 * arithmetic — see {@link VerbCost.walks}.
 */
import { pluralize, type NounForms } from '../../../shared/utils/plural';
import type { VerbCost } from './types';

/** Irregular plurals used in a cost sentence. */
const REQUEST: NounForms = { one: 'request', other: 'requests' };
const ENTITY: NounForms = { one: 'entity', other: 'entities' };

/**
 * What a walk is a walk *of*, keyed by {@link VerbCost.walkKind}.
 *
 * The kind is a code on the cost and the words live here, so a verb never
 * carries copy and the sentence can be rewritten without touching a verb
 * (`docs/claims.md`). Naming the walk is the point of quoting it separately: "3
 * membership walks" and "3 app-assignment walks" cost the same and mean
 * different things to a reader deciding whether to spend them.
 */
const WALK_NOUNS: Record<NonNullable<VerbCost['walkKind']>, NounForms> = {
  membership: { one: 'membership walk', other: 'membership walks' },
  'app-assignment': { one: 'app-assignment walk', other: 'app-assignment walks' },
};

/**
 * The sentence stating what a run will spend.
 *
 * @param cost - What the verb or its preflight quoted.
 * @returns One or two sentences, always ending in a full stop.
 *
 * @example
 * costSentence({ requests: 3, walks: 3, writes: 0 });
 * // => 'Takes 3 requests and 3 membership walks.'
 */
export function costSentence(cost: VerbCost): string {
  const parts: string[] = [];
  if (cost.requests > 0) parts.push(pluralize(cost.requests, REQUEST));
  if ((cost.walks ?? 0) > 0) {
    parts.push(pluralize(cost.walks ?? 0, WALK_NOUNS[cost.walkKind ?? 'membership']));
  }

  const spend =
    parts.length === 0
      ? 'Takes no requests.'
      : `Takes ${parts.length === 1 ? parts[0] : `${parts[0]} and ${parts[1]}`}.`;

  if (cost.writes === 0) return spend;
  return `${spend} Changes ${pluralize(cost.writes, ENTITY)} in Okta.`;
}
