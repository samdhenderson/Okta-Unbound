/**
 * @module shared/rules/snapshotRules
 * @description Turn the org's raw group rules into the display payload every
 * rules surface reads: formatted rules, the raw rows, aggregate stats, and the
 * conflicts between them.
 *
 * One join for every source of raw rules — the org snapshot's `rules`
 * collection and the panel's own paginated walk alike — so no two surfaces can
 * disagree on shape. `detectConflicts` is quadratic in the rule count and runs
 * exactly once per call.
 */

import type { FormattedRule, OktaGroupRule, RuleConflict, RuleStats } from '../types';
import { detectConflicts, expressionText, formatRuleForDisplay } from '../ruleUtils';
import { findRulesWithMissingTargets } from '../../sidepanel/components/groups/ruleOrphans';

/** What the snapshot can say about the org's groups in one read. */
export interface CachedGroupIndex {
  /** Group id → display name, for every group the snapshot holds. */
  nameById: Map<string, string>;
  /**
   * Every group id the snapshot holds — including the ones with no usable name,
   * which {@link CachedGroupIndex.nameById} necessarily drops. A membership
   * question asked of this set must not turn on whether a row happened to carry
   * a `profile.name`.
   */
  idsHeld: Set<string>;
  /**
   * Whether the group walk finished. `false` for an interrupted walk, a
   * never-walked org, and a missing origin alike, so a reader that gates on it
   * degrades to saying nothing rather than to a claim built on a partial
   * inventory.
   */
  complete: boolean;
}

/** The org-wide rules payload, in the shape every rules surface consumes. */
export interface OrgRulesPayload {
  /** Rules shaped for display. */
  rules: FormattedRule[];
  /** The same rules exactly as Okta returned them. */
  rawRules: OktaGroupRule[];
  /** Aggregate counts across {@link OrgRulesPayload.rawRules}. */
  stats: RuleStats;
  /** Attribute/target conflicts between active rules. */
  conflicts: RuleConflict[];
}

/** Matches an Okta group id embedded in a rule condition expression. */
const GROUP_ID_IN_EXPRESSION = /\b00g[a-zA-Z0-9]{17}\b/g;

/**
 * Collect every group id a rule references — assignment targets plus any group
 * ids embedded in its condition expression.
 *
 * The expression is read through `ruleUtils.expressionText`, the shared
 * string-or-`''` guard: `expression.value` is typed `string`, but that is a claim
 * about an Okta response rather than a check of one, and a non-string would throw
 * `.match` out of the caller's `.map` and cost the whole rules surface (D-066).
 */
function groupIdsReferencedBy(rule: OktaGroupRule): string[] {
  const ids = rule.actions?.assignUserToGroups?.groupIds || [];
  const inExpression = expressionText(rule).match(GROUP_ID_IN_EXPRESSION) || [];
  return [...ids, ...inExpression];
}

/** Layer the snapshot's group names and missing-target findings onto each rule. */
function formatWithGroupIndex(
  rules: readonly OktaGroupRule[],
  conflicts: RuleConflict[],
  groupIndex: CachedGroupIndex,
  currentGroupId: string | undefined,
): FormattedRule[] {
  const groupNameMap = groupIndex.nameById;

  // Target ids with no group behind them: a set difference over rows already in
  // hand, suppressed wholesale unless the group walk finished (D-061).
  // `findRulesWithMissingTargets` owns that gate.
  const missingTargetsByRule = new Map<string, string[]>(
    findRulesWithMissingTargets(
      rules.map((rule) => ({
        id: rule.id,
        name: rule.name,
        groupIds: rule.actions?.assignUserToGroups?.groupIds ?? [],
      })),
      groupIndex.idsHeld,
      groupIndex.complete,
    ).map((finding) => [finding.id, finding.missingGroupIds]),
  );

  return rules.map((rule) => {
    const base = formatRuleForDisplay(rule, currentGroupId, conflicts);
    const groupNames = base.groupIds.map((id) => groupNameMap.get(id) || id);
    // Stamped whenever the question could be asked, so `[]` (asked, clean) stays
    // distinguishable from `undefined` (never asked).
    const missingGroupIds = groupIndex.complete
      ? (missingTargetsByRule.get(rule.id) ?? [])
      : undefined;

    // All referenced group ids (targets + condition) → resolved names.
    const allGroupNamesMap: Record<string, string> = {};
    new Set(groupIdsReferencedBy(rule)).forEach((id) => {
      const name = groupNameMap.get(id);
      if (name) allGroupNamesMap[id] = name;
    });

    return missingGroupIds
      ? { ...base, groupNames, allGroupNamesMap, missingGroupIds }
      : { ...base, groupNames, allGroupNamesMap };
  });
}

/**
 * Join raw Okta rules into the {@link OrgRulesPayload}.
 *
 * @param rows - Validated raw rules in Okta's shape — the snapshot's `rules`
 *   collection (zod-parsed by the background walk on write) or a panel walk's
 *   validated pages.
 * @param groupIndex - The snapshot's group index. Present, every rule carries
 *   `groupNames`, `allGroupNamesMap` and (when the group walk finished)
 *   `missingGroupIds`; an empty index is legitimate and labels ids as
 *   themselves. Absent, rules are formatted bare — for callers that read only
 *   ids and expressions, such as membership analysis.
 * @param currentGroupId - Marks `affectsCurrentGroup`. Omit for an org-wide
 *   payload: baking one group's flag into a shared payload is wrong for every
 *   other group.
 * @returns Formatted rules, the raw rows, stats, and conflicts.
 */
export function formatSnapshotRules(
  rows: readonly OktaGroupRule[],
  groupIndex?: CachedGroupIndex,
  currentGroupId?: string,
): OrgRulesPayload {
  const rawRules = [...rows];
  const conflicts = detectConflicts(rawRules);
  const rules = groupIndex
    ? formatWithGroupIndex(rawRules, conflicts, groupIndex, currentGroupId)
    : rawRules.map((rule) => formatRuleForDisplay(rule, currentGroupId, conflicts));

  return {
    rules,
    rawRules,
    stats: {
      total: rawRules.length,
      active: rawRules.filter((r) => r.status === 'ACTIVE').length,
      inactive: rawRules.filter((r) => r.status === 'INACTIVE').length,
      conflicts: conflicts.length,
    },
    conflicts,
  };
}
