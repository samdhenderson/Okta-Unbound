/**
 * @module shared/membership/ruleExpression
 * @description The one place a rule's condition expression is read off its two possible
 * shapes.
 *
 * @remarks
 * - A `FormattedRule` (Users tab) carries `conditionExpression` and no `conditions`. A raw
 *   Okta group rule carries `conditions.expression.value` and no `conditionExpression`.
 *   Every caller reads both through here.
 */

import type { MembershipRule } from '../types';

/**
 * A rule's condition expression, whichever shape the rule arrived in.
 *
 * @param rule - The rule, in either shape.
 * @returns The raw condition expression, or `''` if the rule carries none. An empty result
 *   means the rule has no condition. The evaluator reports that as `unevaluable`, never as
 *   "matches nothing".
 * @remarks `FormattedRule.condition` is deliberately not read. It is a display string with
 *   `user.` stripped, and it does not parse.
 */
export function conditionExpressionOf(rule: MembershipRule): string {
  return rule.conditionExpression || rule.conditions?.expression?.value || '';
}

/**
 * The groups a rule assigns matching users into, whichever shape the rule arrived in. It
 * reads `FormattedRule.groupIds` first, then the raw `actions.assignUserToGroups.groupIds`.
 *
 * @param rule - The rule, in either shape.
 * @returns The target group ids; empty when the rule assigns to none.
 */
export function targetGroupIdsOf(rule: MembershipRule): readonly string[] {
  return rule.groupIds ?? rule.actions?.assignUserToGroups?.groupIds ?? [];
}
