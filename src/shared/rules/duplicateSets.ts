/**
 * @module shared/rules/duplicateSets
 * @description The Duplicates rung's sets, derived from the loaded rules list:
 * which rules match the same people, which share a condition but not their
 * exclusions, which rule a merge keeps by default and why, and whether a merge
 * as the reader has set it up may run.
 *
 * Works on `FormattedRule`, the list's shape. That shape carries the
 * expression, the exclusions and the target groups, but not
 * `people.groups.include`, so a set found here is a **candidate**: the merge
 * re-reads every member raw and re-checks before it writes (`hooks/useRuleMerge`).
 *
 * Pure: no request, no storage.
 */

import type { FormattedRule, OktaGroupRule } from '../types';
import { findExclusionDifferRuleGroups, findMergeableRuleGroups } from './consolidation';
import { MAX_RULE_TARGETS, renameBlock, type RenameBlock } from './ruleTargets';

/**
 * What a set is.
 *
 * - `mergeable` — the same condition and the same exclusions: one rule can carry
 *   every target group without changing who is matched.
 * - `exclusions-differ` — the same condition, different exclusions. Shown so the
 *   reader sees the near miss; never offered a merge.
 */
export type DuplicateSetKind = 'mergeable' | 'exclusions-differ';

/** One set of rules on the Duplicates rung. */
export interface DuplicateSet {
  /** Stable key: the kind and the member ids. Survives a reload that keeps the set. */
  key: string;
  kind: DuplicateSetKind;
  /** The shared match expression, verbatim from the first rule — for display only. */
  expression: string;
  /** The member rules (2+), in list order. */
  rules: FormattedRule[];
  /** Every member's target groups, de-duplicated, in first-seen order. */
  unionGroupIds: string[];
}

/**
 * Why the default kept rule is the one it is. A code; the rung phrases it.
 *
 * - `only-active`   — the one `ACTIVE` rule among those that can be kept.
 * - `active-oldest` — `ACTIVE`, and created before every other active rule.
 * - `oldest`        — none is active; created before the others.
 * - `only-keepable` — every other member is Broken, and Okta accepts only a
 *   delete for a Broken rule.
 * - `first-listed`  — nothing above separates them (same status, same created
 *   instant), so the first in the list.
 */
export type KeptReason =
  'only-active' | 'active-oldest' | 'oldest' | 'only-keepable' | 'first-listed';

/** The default kept rule of a set, and the reason. */
export interface KeptDefault {
  ruleId: string;
  reason: KeptReason;
  /** How many other rules the reason was decided against — "older" for one, "oldest" for more. */
  rivals: number;
}

/**
 * Why a merge as set up cannot run. A code; the card phrases it.
 *
 * - `no-keepable` — every member is Broken, so none can hold the merged groups.
 * - `over-limit`  — the union exceeds {@link MAX_RULE_TARGETS}.
 * - a {@link RenameBlock} — the new name is blank, too long, or taken.
 */
export type MergeBlock = 'no-keepable' | 'over-limit' | RenameBlock;

/** What a merge of one set would do, before anything is read. */
export interface MergeReadiness {
  /** Target group ids the kept rule does not hold yet, in union order. */
  gains: string[];
  /** Why it cannot run, or `null` when Review merge may be offered. */
  block: MergeBlock | null;
  /** The names a rename must not collide with: every loaded rule but the kept one. */
  takenNames: string[];
}

/**
 * Rebuild the raw shape the detectors read from a list row. Carries what the
 * row has — expression, exclusions, targets — and nothing it lacks.
 *
 * @param rule - A list row.
 */
export function formattedAsRaw(rule: FormattedRule): OktaGroupRule {
  return {
    id: rule.id,
    name: rule.name,
    status: rule.status,
    type: 'group_rule',
    created: rule.created,
    lastUpdated: rule.lastUpdated,
    conditions: {
      expression: { value: rule.conditionExpression || '', type: '' },
      people: {
        users: { exclude: rule.excludedUserIds ?? [] },
        groups: { exclude: rule.excludedGroupIds ?? [] },
      },
    },
    actions: { assignUserToGroups: { groupIds: rule.groupIds } },
  };
}

/** Every rule's target ids, de-duplicated in first-seen order. */
function unionOf(rules: readonly FormattedRule[]): string[] {
  return [...new Set(rules.flatMap((rule) => rule.groupIds))];
}

/**
 * The Duplicates rung's sets: every mergeable set, then every
 * same-condition-different-exclusions set.
 *
 * @param rules - The loaded rules list.
 * @returns The sets, mergeable first. Empty when there are none.
 */
export function findDuplicateSets(rules: readonly FormattedRule[]): DuplicateSet[] {
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const raws = rules.map(formattedAsRaw);
  const back = (raw: OktaGroupRule[]): FormattedRule[] => raw.flatMap((r) => byId.get(r.id) ?? []);

  const sets: DuplicateSet[] = [];
  for (const group of findMergeableRuleGroups(raws)) {
    const members = back(group.rules);
    sets.push({
      key: `mergeable:${members.map((r) => r.id).join(',')}`,
      kind: 'mergeable',
      expression: group.expression,
      rules: members,
      unionGroupIds: unionOf(members),
    });
  }
  for (const group of findExclusionDifferRuleGroups(raws)) {
    const members = back(group.rules);
    sets.push({
      key: `exclusions-differ:${members.map((r) => r.id).join(',')}`,
      kind: 'exclusions-differ',
      expression: group.expression,
      rules: members,
      unionGroupIds: unionOf(members),
    });
  }
  return sets;
}

/** A created instant as a sortable number; an unparseable one sorts last. */
function createdAt(rule: FormattedRule): number {
  const at = Date.parse(rule.created);
  return Number.isNaN(at) ? Number.POSITIVE_INFINITY : at;
}

/**
 * The rule a merge keeps unless the reader picks another: the `ACTIVE` one,
 * then the oldest. A Broken rule is never kept — Okta accepts only a delete for
 * it, so it cannot take the merged groups.
 *
 * @param rules - A set's members.
 * @returns The default and its reason, or `null` when every member is Broken.
 */
export function defaultKeptRule(rules: readonly FormattedRule[]): KeptDefault | null {
  const keepable = rules.filter((rule) => rule.status !== 'INVALID');
  if (keepable.length === 0) return null;
  if (keepable.length === 1) {
    return { ruleId: keepable[0].id, reason: 'only-keepable', rivals: rules.length - 1 };
  }

  const active = keepable.filter((rule) => rule.status === 'ACTIVE');
  if (active.length === 1) {
    return { ruleId: active[0].id, reason: 'only-active', rivals: keepable.length - 1 };
  }

  const pool = active.length > 0 ? active : keepable;
  // A stable sort, so equal instants keep list order.
  const byAge = [...pool].sort((a, b) => createdAt(a) - createdAt(b));
  const [first, second] = byAge;
  const strictlyOlder = createdAt(first) < createdAt(second);
  return {
    ruleId: first.id,
    reason: strictlyOlder ? (active.length > 0 ? 'active-oldest' : 'oldest') : 'first-listed',
    rivals: pool.length - 1,
  };
}

/**
 * Whether a merge of `set` into `keptId`, under `nextName`, may be offered — and
 * what the kept rule would gain.
 *
 * @param set - A mergeable set.
 * @param keptId - The rule chosen to keep.
 * @param nextName - The kept rule's new name, trimmed; omitted when not renamed.
 * @param allRules - Every loaded rule, for the name-collision check.
 */
export function mergeReadiness(
  set: DuplicateSet,
  keptId: string,
  nextName: string | undefined,
  allRules: readonly FormattedRule[],
): MergeReadiness {
  const kept = set.rules.find((rule) => rule.id === keptId);
  const takenNames = allRules.filter((rule) => rule.id !== keptId).map((rule) => rule.name);
  if (!kept || kept.status === 'INVALID') {
    return { gains: [], block: 'no-keepable', takenNames };
  }

  const held = new Set(kept.groupIds);
  const gains = set.unionGroupIds.filter((id) => !held.has(id));
  const nameBlock = nextName === undefined ? null : renameBlock(nextName, kept.name, takenNames);
  const block: MergeBlock | null =
    nameBlock ?? (set.unionGroupIds.length > MAX_RULE_TARGETS ? 'over-limit' : null);
  return { gains, block, takenNames };
}
