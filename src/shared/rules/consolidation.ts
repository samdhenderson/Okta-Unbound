/**
 * @module shared/rules/consolidation
 * @description Pure detection of duplicate group rules (Feature A4): rules that
 * match exactly the same people, and rules that share a condition but differ in
 * who they exclude.
 *
 * A merge keeps one rule, saves the union of the set's target groups onto it in
 * place, and retires the others. Two rules may be merged only when they match
 * the same people — the same parsed expression **and** the same exclusions — so
 * the merged rule changes nobody's membership. {@link findMergeableRuleGroups}
 * finds those sets; {@link findExclusionDifferRuleGroups} finds the near misses
 * (same condition, different exclusions) a reader should see but cannot merge.
 *
 * All pure. The writes, their order and their audit live in `hooks/useRuleMerge`.
 *
 * @see {@link findMergeableRuleGroups}
 * @see {@link findExclusionDifferRuleGroups}
 */

import type { OktaGroupRule } from '../types';
import { parseRuleExpression } from '../ruleEvaluator';

/** The `POST /api/v1/groups/rules` body — the create-a-rule write's payload. */
export interface CreateRulePayload {
  type: string;
  name: string;
  conditions: OktaGroupRule['conditions'];
  actions: { assignUserToGroups: { groupIds: string[] } };
}

/**
 * A match expression's text as a comparable key: its parse tree, or its exact
 * trimmed text when the parser rejects it. Whitespace falls out of the tree;
 * string literals and attribute names keep their case, since Okta compares both
 * case-sensitively. Two texts sharing a key always match the same people.
 *
 * @param text - A rule condition expression (untrusted; never logged).
 * @returns The key, or `null` for an empty expression.
 */
export function conditionKey(text: string): string | null {
  if (!text.trim()) return null;
  const parsed = parseRuleExpression(text);
  return parsed.ok ? JSON.stringify(parsed.ast) : text.trim();
}

/**
 * A rule's match expression as a comparable key ({@link conditionKey}).
 *
 * @param rule - A raw rule.
 * @returns The key, or `null` for a rule with no expression.
 */
function expressionKey(rule: OktaGroupRule): string | null {
  return conditionKey(rule.conditions?.expression?.value ?? '');
}

/**
 * The identity a rule must share with another for the two to be merged: its
 * parsed match expression plus its excluded users, excluded groups and included
 * groups. Two rules are merge-safe only when every one of these is identical —
 * the expression alone decides nothing, because an exclusion list changes who a
 * rule matches.
 *
 * The expression is compared as a **parse tree**, not as text: whitespace falls
 * out of the tree, and string literals and attribute names keep their case, since
 * Okta compares both case-sensitively. An expression the parser rejects is
 * compared as its exact trimmed text. Either way the comparison errs towards
 * "different": two rules this key separates may still match the same people, but
 * two rules it joins always do.
 *
 * @param rule - A raw rule, or one rebuilt with its `conditions.people` intact.
 * @returns The key, or `null` for a rule with no expression (never merge-safe).
 */
export function mergeIdentityKey(rule: OktaGroupRule): string | null {
  const expression = expressionKey(rule);
  if (expression === null) return null;
  const people = rule.conditions?.people;
  return JSON.stringify([
    expression,
    sortedIds(people?.users?.exclude),
    sortedIds(people?.groups?.exclude),
    sortedIds(people?.groups?.include),
  ]);
}

/** An untrusted id list narrowed to its strings and sorted, so order never separates two rules. */
function sortedIds(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string').sort()
    : [];
}

/**
 * Whether every rule shares one {@link mergeIdentityKey} — the gate a merge
 * re-checks on freshly read raw rules before it writes anything.
 *
 * Requiring 2+ rules is {@link findMergeableRuleGroups}'s job, not this gate's.
 *
 * @param rules - The rules to be merged.
 * @returns `true` when there is at least one rule and all share one non-empty key.
 */
export function haveIdenticalConditions(rules: OktaGroupRule[]): boolean {
  if (rules.length === 0) return false;
  const first = mergeIdentityKey(rules[0]);
  return first !== null && rules.every((rule) => mergeIdentityKey(rule) === first);
}

/** A set of rules that share identical conditions. */
export interface MergeableRuleGroup {
  /** The shared match expression, verbatim from the set's first rule — for display only. */
  expression: string;
  /** The rules sharing it (2+). */
  rules: OktaGroupRule[];
  /** Union of every member rule's target groups. */
  unionGroupIds: string[];
}

/**
 * Group rules by {@link mergeIdentityKey}, keeping only groups of 2+ — these
 * match exactly the same people, so they merge into one rule carrying the union
 * of their target groups with no change to who is matched. Rules with an empty
 * expression are ignored.
 *
 * @param rules - All group rules to scan, with `conditions.people` intact.
 * @returns One {@link MergeableRuleGroup} per multi-rule cluster.
 */
export function findMergeableRuleGroups(rules: OktaGroupRule[]): MergeableRuleGroup[] {
  const byKey = new Map<string, OktaGroupRule[]>();
  for (const rule of rules) {
    const key = mergeIdentityKey(rule);
    if (key === null) continue;
    const bucket = byKey.get(key);
    if (bucket) bucket.push(rule);
    else byKey.set(key, [rule]);
  }

  const groups: MergeableRuleGroup[] = [];
  for (const clusterRules of byKey.values()) {
    if (clusterRules.length < 2) continue;
    const seen = new Set<string>();
    const unionGroupIds: string[] = [];
    for (const rule of clusterRules) {
      for (const id of rule.actions?.assignUserToGroups?.groupIds ?? []) {
        if (!seen.has(id)) {
          seen.add(id);
          unionGroupIds.push(id);
        }
      }
    }
    groups.push({
      expression: (clusterRules[0].conditions?.expression?.value ?? '').trim(),
      rules: clusterRules,
      unionGroupIds,
    });
  }

  return groups;
}

/**
 * A set of rules that share a match expression but not their exclusions — the
 * near miss a merge must refuse. Merging them would copy one rule's exclusions
 * onto the others' groups and change who is matched.
 */
export interface ExclusionDifferRuleGroup {
  /** The shared match expression, verbatim from the set's first rule — for display only. */
  expression: string;
  /** Every rule carrying that expression (2+), in input order. */
  rules: OktaGroupRule[];
}

/**
 * Group rules by match expression alone, and keep each group whose rules do not
 * all share one {@link mergeIdentityKey} — same condition, different exclusions.
 *
 * The sibling of {@link findMergeableRuleGroups}. A group that holds a mergeable
 * pair **and** a third rule with other exclusions appears in both answers: the
 * pair can still be merged, and the reader should still see that the third rule
 * is not part of it.
 *
 * @param rules - All group rules to scan, with `conditions.people` intact.
 * @returns One {@link ExclusionDifferRuleGroup} per such expression.
 */
export function findExclusionDifferRuleGroups(rules: OktaGroupRule[]): ExclusionDifferRuleGroup[] {
  const byExpression = new Map<string, OktaGroupRule[]>();
  for (const rule of rules) {
    const key = expressionKey(rule);
    if (key === null) continue;
    const bucket = byExpression.get(key);
    if (bucket) bucket.push(rule);
    else byExpression.set(key, [rule]);
  }

  const groups: ExclusionDifferRuleGroup[] = [];
  for (const bucket of byExpression.values()) {
    if (bucket.length < 2) continue;
    const identities = new Set(bucket.map((rule) => mergeIdentityKey(rule)));
    if (identities.size < 2) continue;
    groups.push({
      expression: (bucket[0].conditions?.expression?.value ?? '').trim(),
      rules: bucket,
    });
  }
  return groups;
}
