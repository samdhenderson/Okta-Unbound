/**
 * @module shared/rules/builder/preview/evaluatePopulation
 * @description Decide every user in a population against a parsed condition, as
 * the {@link PreviewRow}s `stepDown` reads.
 *
 * A population is either the candidate search's result or the members of a
 * group the reader chose (`useGroupScopedPreview`). Each user is decided by `evaluateParsedRule`, the
 * evaluator's own verdict; nothing here interprets the condition.
 *
 * **Group context is supplied only when it is complete for what is asked.** The
 * evaluator's membership functions answer in both directions, so a partial group
 * list turns "unknown" into a confident `false`. The caller may hand over the
 * rosters of the groups the condition references (`groupRosters`, each roster
 * whole). They become each user's group list only when every group function in
 * the condition is id-based (`isMemberOfGroup`, `isMemberOfAnyGroup`) with
 * literal ids, and every id has a roster. A list built that way is complete for
 * every question the condition can ask. Any other shape (a name-based group
 * function, a computed id, an id with no roster) gets no group list at all, and
 * the evaluator calls those users `unevaluable`, which the step-down withholds
 * on.
 *
 * Each row carries the user's `type.id` when the read kept one
 * (`userTypeIdOf`); a user without it leaves the step-down's custom-type row
 * withheld as `member-user-type-not-read` rather than guessing.
 *
 * Pure: no I/O, no logging. Users are tenant PII.
 */

import type jsep from 'jsep';
import { evaluateParsedRule, type RuleGroupContext } from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import {
  asCallExpression,
  asLiteral,
  calleeNameOf,
  childExpressions,
  GROUP_MATCH_BY_FUNCTION,
} from '../../clauseShape';
import { userTypeIdOf, type PreviewRow } from './stepDown';

/**
 * The rosters of groups a condition references: group id → the ids of **every**
 * member. A roster that was not read whole must be left out, never passed partial.
 */
export type GroupRosters = ReadonlyMap<string, ReadonlySet<string>>;

/**
 * The group ids the condition asks about, or `null` when its group functions
 * cannot all be answered from id rosters (a name-based function, or an argument
 * that is not a string literal).
 */
export function referencedGroupIds(ast: jsep.Expression): readonly string[] | null {
  const ids = new Set<string>();
  const stack: jsep.Expression[] = [ast];
  while (stack.length > 0) {
    const node = stack.pop() as jsep.Expression;
    const call = asCallExpression(node);
    const name = call ? calleeNameOf(call) : undefined;
    const match = name === undefined ? undefined : GROUP_MATCH_BY_FUNCTION.get(name);
    if (call && match !== undefined) {
      if (match !== 'id') return null;
      for (const argument of call.arguments) {
        const literal = asLiteral(argument);
        if (!literal || typeof literal.value !== 'string') return null;
        ids.add(literal.value);
      }
      continue;
    }
    stack.push(...childExpressions(node));
  }
  return [...ids];
}

/**
 * The group ids a scoped walk must read the rosters of for this condition: the
 * literal ids it names, other than the scope group (whose roster is the walk
 * itself) and any group whose whole roster is already `held`. Empty when the
 * condition's group functions cannot be answered from id rosters at all
 * ({@link referencedGroupIds} is `null`), because no roster would be used.
 *
 * @param ast - The parsed condition.
 * @param scopeGroupId - The group the walk is scoped to.
 * @param held - The whole rosters already in hand.
 */
export function rosterIdsToRead(
  ast: jsep.Expression,
  scopeGroupId: string,
  held: GroupRosters,
): readonly string[] {
  return (referencedGroupIds(ast) ?? []).filter((id) => id !== scopeGroupId && !held.has(id));
}

/**
 * The per-user group list builder, or `null` when no complete list can be built.
 *
 * Each list holds only the referenced groups the user belongs to. That is
 * complete for this condition because it asks about no other group. The entry's
 * `name` is the empty string: no name-taking function is present (checked by
 * {@link referencedGroupIds}), so nothing reads it.
 */
function groupListFor(
  ast: jsep.Expression,
  rosters: GroupRosters | undefined,
): ((userId: string) => RuleGroupContext) | null {
  if (!rosters) return null;
  const ids = referencedGroupIds(ast);
  if (ids === null || ids.length === 0) return null;
  if (!ids.every((id) => rosters.has(id))) return null;
  return (userId) =>
    ids.filter((id) => rosters.get(id)?.has(userId)).map((id) => ({ id, name: '' }));
}

/**
 * Evaluate every user against the condition.
 *
 * @param ast - The parsed condition (`parseRuleExpression`). Treated as read-only.
 * @param users - The population, validated at the boundary with profiles intact.
 * @param groupRosters - Whole rosters of the groups the condition references,
 *   when the caller read them. See the module note for when they are used.
 * @returns One {@link PreviewRow} per user, in input order.
 */
export function evaluatePopulation(
  ast: jsep.Expression,
  users: readonly OktaUser[],
  groupRosters?: GroupRosters,
): PreviewRow[] {
  const groupsOf = groupListFor(ast, groupRosters);
  return users.map((user) => {
    const userTypeId = userTypeIdOf(user);
    return {
      user,
      result: evaluateParsedRule(ast, groupsOf ? { user, groups: groupsOf(user.id) } : { user }),
      ...(userTypeId !== undefined && { userTypeId }),
    };
  });
}
