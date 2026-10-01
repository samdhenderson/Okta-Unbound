/**
 * @module shared/rules/consolidation
 * @description Pure helpers for group-rule consolidation (Feature A4).
 *
 * Okta only lets you set a rule's target groups at **creation**, not on edit. So
 * "add a target group" is really "create a replacement rule carrying the union of
 * target groups, then retire the original". These helpers build that replacement
 * payload and detect rules that are safe to merge (identical conditions).
 * All pure — the write sequencing/audit lives in the hook.
 *
 * @see {@link buildConsolidatedRulePayload}
 * @see {@link findMergeableRuleGroups}
 */

import type { OktaGroupRule } from '../types';
import { parseRuleExpression } from '../ruleEvaluator';

/** The `POST /api/v1/groups/rules` body for a consolidated rule. */
export interface CreateRulePayload {
  type: string;
  name: string;
  conditions: OktaGroupRule['conditions'];
  actions: { assignUserToGroups: { groupIds: string[] } };
}

/** Suffix appended to a consolidated rule's name (Okta rule names must be unique). */
export const CONSOLIDATED_SUFFIX = ' (consolidated)';

/**
 * Okta caps a group rule's name at 50 characters — the one declaration of that
 * limit (D-090), shared by consolidation's truncation and the create-a-rule draft.
 */
export const MAX_RULE_NAME_LENGTH = 50;

/**
 * Derive the name for a consolidated rule: the base name plus a suffix, truncated
 * to Okta's 50-char limit. Exposed so the UI can preview the exact resulting name.
 *
 * @param baseName - The original rule's name.
 * @returns A unique, length-capped consolidated name.
 */
export function consolidatedRuleName(baseName: string): string {
  const room = MAX_RULE_NAME_LENGTH - CONSOLIDATED_SUFFIX.length;
  const base = baseName.length > room ? baseName.slice(0, room) : baseName;
  return `${base}${CONSOLIDATED_SUFFIX}`;
}

/**
 * Compute the union of a rule's current target groups with additional group ids
 * (order-preserving, de-duplicated).
 *
 * @param rule - The source rule.
 * @param addGroupIds - Group ids to add.
 * @returns The resulting target group id list.
 */
export function unionTargetGroups(rule: OktaGroupRule, addGroupIds: string[]): string[] {
  const current = rule.actions?.assignUserToGroups?.groupIds ?? [];
  const seen = new Set(current);
  const result = [...current];
  for (const id of addGroupIds) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

/**
 * Build the create-rule payload for a consolidated rule: the source rule's
 * expression and people conditions, a unique consolidated name, and the union of
 * its target groups with the added ones.
 *
 * @param rule - The raw source rule (its conditions are copied verbatim).
 * @param addGroupIds - Group ids to add to the target set.
 * @returns The `POST /api/v1/groups/rules` body.
 */
export function buildConsolidatedRulePayload(
  rule: OktaGroupRule,
  addGroupIds: string[],
): CreateRulePayload {
  return {
    type: rule.type || 'group_rule',
    name: consolidatedRuleName(rule.name),
    conditions: rule.conditions,
    actions: { assignUserToGroups: { groupIds: unionTargetGroups(rule, addGroupIds) } },
  };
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
  const text = rule.conditions?.expression?.value ?? '';
  if (!text.trim()) return null;
  const parsed = parseRuleExpression(text);
  const people = rule.conditions?.people;
  return JSON.stringify([
    parsed.ok ? JSON.stringify(parsed.ast) : text.trim(),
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
