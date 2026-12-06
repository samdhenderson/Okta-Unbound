/**
 * @module sidepanel/selection/verbs/costSentence
 * @description Turn a {@link VerbCost} into the sentence a reader agrees to.
 *
 * @remarks
 * - One function, used by the verb list and by the confirm, so the number quoted beside a
 *   control and the number quoted in its confirm can never disagree.
 * - It states counts, never durations. How many requests a run issues is a fact this app
 *   can state. How long they will take is one it would be guessing at (`docs/claims.md`).
 * - A walk is **named** rather than folded into the request count, because its length is
 *   decided by Okta's data rather than by this app's arithmetic. See {@link VerbCost.walks}.
 */
import { pluralize, type NounForms } from '../../../shared/utils/plural';
import type { VerbCost, WalkKind } from './types';

/** Irregular plurals used in a cost sentence. */
const REQUEST: NounForms = { one: 'request', other: 'requests' };
const CHANGE: NounForms = { one: 'change', other: 'changes' };

/**
 * What a walk is a walk *of*, keyed by {@link WalkKind}.
 *
 * The kind is a code on the cost and the words live here, so a verb never
 * carries copy and the sentence can be rewritten without touching a verb
 * (`docs/claims.md`). Naming the walk is the point of quoting it separately: "3
 * membership walks" and "3 app-assignment walks" cost the same and mean
 * different things to a reader deciding whether to spend them.
 */
const WALK_NOUNS: Record<WalkKind, NounForms> = {
  membership: { one: 'membership walk', other: 'membership walks' },
  'app-assignment': { one: 'app-assignment walk', other: 'app-assignment walks' },
  'group-rule': { one: 'group-rule walk', other: 'group-rule walks' },
  'user-membership': { one: 'user group-list walk', other: 'user group-list walks' },
  'app-group-assignment': {
    one: 'app group-assignment walk',
    other: 'app group-assignment walks',
  },
  'group-app': { one: "walk of the group's apps", other: "walks of the groups' apps" },
  'user-search': { one: 'user-search walk', other: 'user-search walks' },
  'group-name-search': {
    one: 'group-name search walk, then one membership walk for each group it finds',
    other: 'group-name search walks, then one membership walk for each group they find',
  },
};

/**
 * `a`, `a and b`, `a, b and c`: the spend clause's own list.
 *
 * Written out rather than joined with commas throughout, because the sentence is
 * read aloud in a confirm and "3 requests, 2 walks" reads as a fragment.
 */
function joinClauses(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * The sentence stating what a run will spend.
 *
 * @param cost - What the verb or its preflight quoted.
 * @returns One or two sentences, always ending in a full stop.
 *
 * @example
 * costSentence({ requests: 3, walks: [{ count: 3, kind: 'membership' }], writes: 0 });
 * // => 'Takes 3 requests and 3 membership walks.'
 */
export function costSentence(cost: VerbCost): string {
  const parts: string[] = [];
  if (cost.requests > 0) parts.push(pluralize(cost.requests, REQUEST));
  // One clause per kind, in the order the verb declared them — a walk of nothing
  // is omitted rather than quoted as zero.
  for (const walk of cost.walks ?? []) {
    if (walk.count === 0) continue;
    const cap =
      walk.upTo === undefined ? '' : `, up to ${walk.upTo}${walk.count > 1 ? ' each' : ''}`;
    parts.push(`${pluralize(walk.count, WALK_NOUNS[walk.kind])}${cap}`);
  }

  const spend = parts.length === 0 ? 'Takes no requests.' : `Takes ${joinClauses(parts)}.`;

  if (cost.writes === 0) return spend;
  return `${spend} Makes ${pluralize(cost.writes, CHANGE)} in Okta.`;
}
