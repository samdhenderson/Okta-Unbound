/**
 * @module shared/rules/moveDestinations
 * @description Which already-loaded rules can take a target group moved off
 * another rule — and, for the rest, the reason each is not offered.
 *
 * Pure and in memory: the move's destination step filters the rules the Rules
 * tab already holds and sends no request. Every rule the picker leaves out is
 * counted under the reason it was left out, so the picker can say what it is not
 * offering rather than letting a short list read as the whole org.
 *
 * These are early answers from the loaded copy. The move's preflight re-reads
 * both rules and plans each write with `planTargetEdit`, which repeats every
 * check against what Okta holds then.
 */
import type { FormattedRule } from '../types';
import { MAX_RULE_TARGETS } from './ruleTargets';

/**
 * Why a loaded rule is not offered as a destination.
 *
 * - `has-group` — it already adds to the group, so the move would add nothing.
 * - `broken`    — Okta reports it `INVALID` and accepts no edit to its targets.
 * - `full`      — it already holds {@link MAX_RULE_TARGETS} target groups.
 */
export type MoveExclusion = 'has-group' | 'broken' | 'full';

/** The rules a group can move to, and a count per reason for the rest. */
export interface MoveDestinations {
  /** The rules offered, in the order the tab loaded them. */
  candidates: FormattedRule[];
  /** How many loaded rules were left out, per reason. A reason with none is `0`. */
  excluded: Record<MoveExclusion, number>;
}

/**
 * Why `rule` cannot take `groupId`, or `null` when it can.
 *
 * Checked in this order, so a rule that is both Broken and full is counted once,
 * as Broken — the reason that would outlast fixing the other.
 */
function exclusionOf(rule: FormattedRule, groupId: string): MoveExclusion | null {
  if (rule.status === 'INVALID') return 'broken';
  if (rule.groupIds.includes(groupId)) return 'has-group';
  if (rule.groupIds.length >= MAX_RULE_TARGETS) return 'full';
  return null;
}

/**
 * The loaded rules a target group can be moved to.
 *
 * @param rules - Every rule the tab has loaded.
 * @param sourceRuleId - The rule the group is moving off. Never offered, and not
 *   counted as excluded: it is where the move starts.
 * @param groupId - The group being moved.
 *
 * @example
 * ```ts
 * const { candidates, excluded } = moveDestinations(rules, rule.id, group.id);
 * // excluded['has-group'] rules already add to the group
 * ```
 */
export function moveDestinations(
  rules: readonly FormattedRule[],
  sourceRuleId: string,
  groupId: string,
): MoveDestinations {
  const candidates: FormattedRule[] = [];
  const excluded: Record<MoveExclusion, number> = { 'has-group': 0, broken: 0, full: 0 };
  for (const rule of rules) {
    if (rule.id === sourceRuleId) continue;
    const reason = exclusionOf(rule, groupId);
    if (reason === null) candidates.push(rule);
    else excluded[reason] += 1;
  }
  return { candidates, excluded };
}
