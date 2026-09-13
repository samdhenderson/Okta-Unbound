/**
 * @module shared/rules/currentGroupRelations
 * @description The two ways a loaded rule can touch the group open in the Okta tab.
 *
 * A rule relates to a group in one of two opposite directions:
 *
 * - **It assigns members into it** — the group id is in the rule's `assignUserToGroups`
 *   target set, so the rule *feeds* the group.
 * - **It references it by id in a condition** — the group id appears inside an id-taking
 *   membership call, so the group is an *input* and nobody is added here by it.
 *
 * Two surfaces read these — the panel, and the rules strip's *This group (N)* label
 * — so the split lives here and the count cannot drift from the list it counts.
 *
 * **Reference detection is partial by design.** `extractReferencedGroupIds` matches
 * the two of Okta's seven membership functions that take group **ids**; the five
 * name-based variants resolve to groups this extension never sees, so a rule
 * matching on name reads the group and still will not be found here. Copy built on
 * these numbers keeps that caveat visible.
 */
import { extractReferencedGroupIds } from './groupRuleIndex';
import type { FormattedRule } from '../types';

/**
 * Split the loaded rules into the two ways they can touch the current group. A rule
 * that both feeds the group and reads it in its condition appears in **both** lists
 * — they are opposite edges of the same graph, not a partition.
 *
 * @param rules - Every rule currently loaded, unfiltered by search or chip.
 * @param currentGroupId - The detected group id, if any. Absent yields two empty lists.
 * @returns The rules that assign into the group, and those that reference it by id.
 */
export const splitCurrentGroupRuleRelations = (
  rules: FormattedRule[],
  currentGroupId?: string,
): { assigning: FormattedRule[]; referencing: FormattedRule[] } => {
  const assigning: FormattedRule[] = [];
  const referencing: FormattedRule[] = [];
  if (!currentGroupId) return { assigning, referencing };
  for (const rule of rules) {
    if (rule.groupIds?.includes(currentGroupId)) assigning.push(rule);
    if (extractReferencedGroupIds(rule.conditionExpression).includes(currentGroupId)) {
      referencing.push(rule);
    }
  }
  return { assigning, referencing };
};

/**
 * How many distinct rules relate to the current group at all — the number the rules
 * strip's *This group* verb carries. The **union**, not the sum: a rule listed under
 * both headings is still one rule.
 *
 * @param rules - Every rule currently loaded, unfiltered.
 * @param currentGroupId - The detected group id, if any.
 * @returns The count of distinct related rules; `0` when no group is detected.
 */
export const countCurrentGroupRuleRelations = (
  rules: FormattedRule[],
  currentGroupId?: string,
): number => {
  const { assigning, referencing } = splitCurrentGroupRuleRelations(rules, currentGroupId);
  return new Set([...assigning, ...referencing].map((r) => r.id)).size;
};
