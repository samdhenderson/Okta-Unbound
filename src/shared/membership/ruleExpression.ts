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
