/**
 * @module shared/rules/builder/preview/scopeProjection
 * @description What the group-scoped preview keeps of each member it walks, and whether what
 * it kept still answers an edited condition.
 *
 * @remarks
 * - A held member is either whole (every profile attribute, the full-profile mode) or
 *   projected: identity fields plus only the profile attributes a condition reads.
 * - A projected member cannot tell "this user has no value" from "this attribute was
 *   dropped", and the evaluator reads an absent profile attribute as `null`. So a projection
 *   carries the set of names it kept, and {@link missingReads} names every attribute an
 *   edited condition reads that the projection dropped. A non-empty answer means the held
 *   members cannot decide that condition, never that the attribute is unset.
 * - Both modes drop what no condition can read and the panel never shows: `credentials` and
 *   `managedBy`. The top-level fields a rule may name (`USER_TOP_LEVEL_FIELDS`) are kept in
 *   both, because each is a short string.
 * - Pure: no I/O, no logging. Users are tenant PII.
 */
import type jsep from 'jsep';
import { USER_TOP_LEVEL_FIELDS } from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import { attributeNameOf, childExpressions } from '../../clauseShape';
import { userTypeIdOf } from './stepDown';

/**
 * The profile fields a projected member always keeps: the four `OktaUser`
 * requires, and `displayName`, which names a person in the changed list.
 */
export const IDENTITY_PROFILE_FIELDS: ReadonlySet<string> = new Set([
  'login',
  'email',
  'firstName',
  'lastName',
  'displayName',
]);

/**
 * Every attribute name a condition reads (`user.x`, `user["x"]`), anywhere in
 * the tree. Names the evaluator would resolve from the top level are included
 * too: the profile wins over a top-level field of the same name, so a
 * projection has to keep the profile's value when there is one.
 *
 * @param ast - A parsed condition. Read-only.
 */
export function conditionReads(ast: jsep.Expression): ReadonlySet<string> {
  const names = new Set<string>();
  const stack: jsep.Expression[] = [ast];
  while (stack.length > 0) {
    const node = stack.pop() as jsep.Expression;
    const name = attributeNameOf(node);
    if (name !== undefined) names.add(name);
    stack.push(...childExpressions(node));
  }
  return names;
}

/**
 * The attribute names a condition reads that a projection did not keep, sorted.
 * Empty when every read is kept, or when `kept` is `null` (whole profiles).
 *
 * @param ast - A parsed condition.
 * @param kept - The profile names a projection kept, or `null` for whole profiles.
 */
export function missingReads(
  ast: jsep.Expression,
  kept: ReadonlySet<string> | null,
): readonly string[] {
  if (kept === null) return [];
  return [...conditionReads(ast)].filter((name) => !kept.has(name)).sort();
}

/**
 * The profile names a projection keeps for these reads: identity, plus each
 * read, plus anything an earlier projection of the same group kept, plus any
 * profile attribute sharing a name with a top-level field. The last is so a
 * later `user.status` reads a custom profile `status` where the org defines
 * one, exactly as the evaluator resolves it, without a re-read.
 *
 * @param reads - What the condition reads ({@link conditionReads}).
 * @param previous - What the last walk of this group kept, if any.
 */
export function projectionFor(
  reads: ReadonlySet<string>,
  previous: ReadonlySet<string> | null = null,
): ReadonlySet<string> {
  return new Set([
    ...IDENTITY_PROFILE_FIELDS,
    ...USER_TOP_LEVEL_FIELDS,
    ...reads,
    ...(previous ?? []),
  ]);
}

/**
 * One validated member reduced for holding.
 *
 * @param user - The member, validated at the boundary with `oktaUserSchema`.
 * @param kept - The profile names to keep, or `null` to keep the whole profile.
 * @returns A new object; `user` is not held.
 */
export function heldMember(user: OktaUser, kept: ReadonlySet<string> | null): OktaUser {
  const top: Record<string, unknown> = {};
  const source = user as unknown as Record<string, unknown>;
  for (const field of USER_TOP_LEVEL_FIELDS) {
    if (source[field] !== undefined) top[field] = source[field];
  }
  const profile =
    kept === null
      ? { ...user.profile }
      : Object.fromEntries(Object.entries(user.profile).filter(([name]) => kept.has(name)));
  // The type's id is one short string, kept in both modes for the custom-type count.
  const typeId = userTypeIdOf(user);
  return {
    ...top,
    id: user.id,
    status: user.status,
    ...(typeId !== undefined && { type: { id: typeId } }),
    profile,
  } as OktaUser;
}
