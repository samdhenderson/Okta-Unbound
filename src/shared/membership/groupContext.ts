/**
 * @module shared/membership/groupContext
 * @description The one place a user's memberships become a {@link RuleGroupContext}.
 *
 * Every surface that evaluates a rule expression on a user's behalf hands
 * `ruleEvaluator` the same id/name pairs through here, so two panels cannot answer
 * `isMemberOfGroup` differently about the same person.
 *
 * @see {@link module:shared/ruleEvaluator} — what consumes the shape.
 */

import type { RuleGroupContext } from '../ruleEvaluator';
import type { GroupMembership, OktaGroup } from '../types';

/**
 * The user's memberships in the shape the evaluator matches `isMemberOf*`
 * against.
 *
 * @param memberships - The user's **complete** membership list. `isMemberOf*` is
 *   two-valued over the list it is given: a group missing from here is not
 *   "unknown", it is a confident "they are not in it".
 * @returns The id/name pairs the evaluator reads.
 */
export function groupContextOf(memberships: readonly GroupMembership[]): RuleGroupContext {
  return memberships.map((membership) => ({
    id: membership.group.id,
    name: membership.group.profile.name,
  }));
}

/**
 * The same mapping, over raw Okta groups rather than classified memberships —
 * `analyzeMemberships` holds the groups before it has classified them.
 *
 * @param groups - The user's **complete** group list, as returned by
 *   `GET /api/v1/users/{id}/groups` with every `Link` page followed. Same
 *   whole-set contract as {@link groupContextOf}.
 * @returns The id/name pairs the evaluator reads.
 */
export function groupContextOfGroups(groups: readonly OktaGroup[]): RuleGroupContext {
  return groups.map((group) => ({ id: group.id, name: group.profile.name }));
}
