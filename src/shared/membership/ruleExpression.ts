/**
 * @module shared/membership/ruleExpression
 * @description The one place a rule's condition expression is read off its two
 * possible shapes.
 *
 * A `FormattedRule` (Users tab) carries `conditionExpression` and no `conditions`;
 * a raw Okta group rule carries `conditions.expression.value` and no
 * `conditionExpression`. Every caller reads both through here.
 *
 * @see {@link module:shared/membership/groupContext} — the sibling shape-normalizing read.
 */

import type { MembershipRule } from '../types';

/**
 * A rule's condition expression, whichever shape the rule arrived in.
 *
 * An empty result means the rule carries **no** condition — the evaluator reports
 * that as `unevaluable`, never as "matches nothing". `FormattedRule.condition` is
 * deliberately not consulted: it is a display string with `user.` stripped, and
 * does not parse.
 *
 * @param rule - The rule, in either shape.
 * @returns The raw condition expression, or `''` if the rule carries none.
 */
export function conditionExpressionOf(rule: MembershipRule): string {
  return rule.conditionExpression || rule.conditions?.expression?.value || '';
}

/**
 * The groups a rule assigns matching users into, whichever shape the rule
 * arrived in — `FormattedRule.groupIds` first, then the raw
 * `actions.assignUserToGroups.groupIds`.
 *
 * @param rule - The rule, in either shape.
 * @returns The target group ids; empty when the rule assigns to none.
 */
export function targetGroupIdsOf(rule: MembershipRule): readonly string[] {
  return rule.groupIds ?? rule.actions?.assignUserToGroups?.groupIds ?? [];
}
