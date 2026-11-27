/**
 * @module shared/ruleUtils
 * @description Pure helpers for analysing, comparing, formatting, and filtering
 * Okta group rules.
 *
 * Extracts the user attributes a rule references, detects conflicts between rules
 * that target shared groups on overlapping attributes, shapes raw rules into the
 * {@link FormattedRule} display model, and provides search/relative-time helpers.
 * All functions are side-effect free.
 */
import type { OktaGroupRule, RuleConflict, FormattedRule, GroupRuleStatus } from '../shared/types';

/**
 * Read a rule's condition expression as a string, or `''` when it does not have
 * one this extension can work with.
 *
 * The field is end-user-controllable and its `string` type is a claim about an
 * Okta response, not a check of one; nothing in this signature requires the
 * caller to have parsed the row at a zod boundary. Callers format whole pages
 * inside a `.map`, so a non-string degrades to the same "no expression" state a
 * missing one produces rather than throwing out of the map.
 *
 * @param rule - The rule whose condition expression to read.
 * @returns The expression text, or `''` when it is absent or not a string.
 */
export function expressionText(rule: OktaGroupRule): string {
  const value: unknown = rule.conditions?.expression?.value;
  return typeof value === 'string' ? value : '';
}

/**
 * The user ids a rule explicitly excludes, read defensively for the same reason
 * {@link expressionText} is.
 *
 * @returns The excluded user ids, possibly empty.
 */
export function excludedUserIdsOf(rule: OktaGroupRule): string[] {
  return stringIdsOf(rule.conditions?.people?.users?.exclude);
}

/**
 * The group ids a rule excludes — `conditions.people.groups.exclude`. The twin
 * of {@link excludedUserIdsOf}, read just as defensively.
 *
 * @returns The excluded group ids, possibly empty.
 */
function excludedGroupIdsOf(rule: OktaGroupRule): string[] {
  return stringIdsOf(rule.conditions?.people?.groups?.exclude);
}

/**
 * Narrow an untrusted `exclude` list to the ids that really are strings. A
 * non-array degrades to `[]` rather than throwing out of a caller's `.map`.
 */
function stringIdsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

/**
 * Extract the user attributes a rule's expression references, e.g.
 * `user.department == 'Engineering'` → `['department']`.
 */
export function extractUserAttributes(rule: OktaGroupRule): string[] {
  const attributes = new Set<string>();
  const expression = expressionText(rule);

  // Parse patterns like user.department, user.title, etc.
  const matches = expression.match(/user\.(\w+)/g) || [];
  matches.forEach((match) => {
    const attr = match.replace('user.', '');
    attributes.add(attr);
  });

  return Array.from(attributes);
}

/**
 * The group ids both rules assign to.
 */
export function assignToSameGroups(rule1: OktaGroupRule, rule2: OktaGroupRule): string[] {
  const groups1 = rule1.actions?.assignUserToGroups?.groupIds || [];
  const groups2 = rule2.actions?.assignUserToGroups?.groupIds || [];

  return groups1.filter((g) => groups2.includes(g));
}

/**
 * A conflict between two active rules that share a target group and reference a
 * common user attribute, or `null` when they do not.
 */
export function checkRuleOverlap(rule1: OktaGroupRule, rule2: OktaGroupRule): RuleConflict | null {
  // Only check active rules
  if (rule1.status !== 'ACTIVE' || rule2.status !== 'ACTIVE') {
    return null;
  }
  return overlapOf(rule1, rule2, extractUserAttributes);
}

/**
 * The body of {@link checkRuleOverlap} once both rules are known ACTIVE, with
 * the attribute extraction injectable so {@link detectConflicts} can extract
 * each rule's attributes once instead of once per pair. Attributes are only
 * extracted for pairs that share a group, exactly as before.
 */
function overlapOf(
  rule1: OktaGroupRule,
  rule2: OktaGroupRule,
  attributesOf: (rule: OktaGroupRule) => string[],
): RuleConflict | null {
  const sharedGroups = assignToSameGroups(rule1, rule2);
  if (sharedGroups.length === 0) {
    return null;
  }

  const attrs1 = attributesOf(rule1);
  const attrs2 = attributesOf(rule2);
  const commonAttrs = attrs1.filter((a) => attrs2.includes(a));

  if (commonAttrs.length > 0) {
    return {
      rule1: {
        id: rule1.id,
        name: rule1.name,
      },
      rule2: {
        id: rule2.id,
        name: rule2.name,
      },
      reason: `Both rules use ${commonAttrs.join(', ')} and assign to ${sharedGroups.length} shared group(s)`,
      severity: sharedGroups.length > 2 ? 'high' : sharedGroups.length > 1 ? 'medium' : 'low',
      affectedGroups: sharedGroups,
    };
  }

  return null;
}

/**
 * Every pairwise conflict among the given rules, in the order a full `i < j`
 * pair sweep finds them.
 *
 * Only two ACTIVE rules sharing a target group can conflict, so rather than
 * test all R² pairs this buckets the ACTIVE rules by target group id and tests
 * each rule against the later rules in its buckets — O(R + Σ bucket²) instead
 * of O(R²), and the same output, contents and order, as the full sweep.
 */
export function detectConflicts(rules: OktaGroupRule[]): RuleConflict[] {
  // Target group id → indexes (ascending) of the ACTIVE rules assigning to it.
  const byGroup = new Map<string, number[]>();
  for (let i = 0; i < rules.length; i++) {
    if (rules[i].status !== 'ACTIVE') continue;
    for (const groupId of targetGroupIdsOf(rules[i])) {
      const bucket = byGroup.get(groupId);
      if (bucket === undefined) byGroup.set(groupId, [i]);
      else if (bucket[bucket.length - 1] !== i) bucket.push(i);
    }
  }

  const attributes = new Map<OktaGroupRule, string[]>();
  const attributesOf = (rule: OktaGroupRule): string[] => {
    let extracted = attributes.get(rule);
    if (extracted === undefined) {
      extracted = extractUserAttributes(rule);
      attributes.set(rule, extracted);
    }
    return extracted;
  };

  const conflicts: RuleConflict[] = [];
  for (let i = 0; i < rules.length; i++) {
    if (rules[i].status !== 'ACTIVE') continue;

    // The later rules sharing at least one target group with rule i, ascending,
    // which is the order the full sweep would have reached them in.
    const partners = new Set<number>();
    for (const groupId of targetGroupIdsOf(rules[i])) {
      for (const j of byGroup.get(groupId) ?? []) if (j > i) partners.add(j);
    }
    const ordered = Array.from(partners).sort((a, b) => a - b);

    for (const j of ordered) {
      const conflict = overlapOf(rules[i], rules[j], attributesOf);
      if (conflict) conflicts.push(conflict);
    }
  }

  return conflicts;
}

/** The group ids a rule assigns to, read exactly as {@link assignToSameGroups} reads them. */
function targetGroupIdsOf(rule: OktaGroupRule): string[] {
  return rule.actions?.assignUserToGroups?.groupIds || [];
}

/**
 * Per-rule index over one conflict list, memoised by the list's identity.
 *
 * Callers format a whole page with `rules.map((r) => formatRuleForDisplay(r,
 * id, conflicts))`, passing the same array every time; filtering it per rule
 * made that O(rules × conflicts). The index is built once per array, so the
 * array must not be mutated after it is first passed in — every producer
 * ({@link detectConflicts}) returns a fresh array and none appends to it later.
 */
const conflictIndexes = new WeakMap<RuleConflict[], Map<string, RuleConflict[]>>();

/** Conflicts involving each rule id, each list in the input list's order. */
function conflictIndexOf(conflicts: RuleConflict[]): Map<string, RuleConflict[]> {
  const cached = conflictIndexes.get(conflicts);
  if (cached) return cached;
  const index = new Map<string, RuleConflict[]>();
  const add = (ruleId: string, conflict: RuleConflict) => {
    const bucket = index.get(ruleId);
    if (bucket) bucket.push(conflict);
    else index.set(ruleId, [conflict]);
  };
  for (const conflict of conflicts) {
    add(conflict.rule1.id, conflict);
    // A conflict naming the same id twice is listed once, as `filter` would.
    if (conflict.rule2.id !== conflict.rule1.id) add(conflict.rule2.id, conflict);
  }
  conflictIndexes.set(conflicts, index);
  return index;
}

/**
 * Format a raw rule into the {@link FormattedRule} display model: simplified
 * condition text, extracted attributes, and any conflicts involving the rule.
 *
 * @param rule - The raw Okta group rule to format.
 * @param currentGroupId - When provided, flags whether the rule targets this group.
 * @param conflicts - Pre-computed conflicts to attribute back to this rule.
 * @remarks Carries the rule's exclusion lists forward; this shape is the only
 * one the membership classifier sees, so an exclusion dropped here becomes an
 * excluded user credited to the rule that excludes them. Never throws on a
 * malformed condition expression: a non-string value degrades to
 * `'No condition specified'` with no extracted attributes.
 */
export function formatRuleForDisplay(
  rule: OktaGroupRule,
  currentGroupId?: string,
  conflicts?: RuleConflict[],
): FormattedRule {
  const groupIds = rule.actions?.assignUserToGroups?.groupIds || [];
  const userAttributes = extractUserAttributes(rule);
  const expression = expressionText(rule) || 'No condition specified';

  // Simplify expression for display
  let simpleCondition = expression
    .replace(/user\./g, '')
    .replace(/isMemberOfAnyGroup/g, 'is member of group')
    .replace(/isMemberOfGroup/g, 'is member of group');

  // Check if this rule affects the current group
  const affectsCurrentGroup = currentGroupId ? groupIds.includes(currentGroupId) : false;

  // Find conflicts involving this rule
  // A fresh array per call, as `filter` returned, so no two rows share one.
  const ruleConflicts = conflicts ? (conflictIndexOf(conflicts).get(rule.id)?.slice() ?? []) : [];

  return {
    id: rule.id,
    name: rule.name,
    status: rule.status,
    condition: simpleCondition,
    conditionExpression: expression,
    groupIds,
    userAttributes,
    excludedUserIds: excludedUserIdsOf(rule),
    excludedGroupIds: excludedGroupIdsOf(rule),
    created: rule.created,
    lastUpdated: rule.lastUpdated,
    affectsCurrentGroup,
    conflicts: ruleConflicts,
  };
}

/**
 * Render an ISO-8601 timestamp as a coarse relative-time string
 * (e.g. `"just now"`, `"3 hours ago"`, `"2 months ago"`).
 *
 * @param isoString - An ISO-8601 date string.
 */
export function timeAgo(isoString: string): string {
  const now = new Date();
  const then = new Date(isoString);
  const diffMs = now.getTime() - then.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays < 30) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;

  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths} month${diffMonths > 1 ? 's' : ''} ago`;

  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears} year${diffYears > 1 ? 's' : ''} ago`;
}

/**
 * The rules whose name, id, condition, or attributes match the query.
 */
export function filterRules(rules: FormattedRule[], query: string): FormattedRule[] {
  if (!query || query.trim() === '') {
    return rules;
  }

  const lowerQuery = query.toLowerCase();

  return rules.filter((rule) => {
    return (
      rule.name.toLowerCase().includes(lowerQuery) ||
      rule.id.toLowerCase().includes(lowerQuery) ||
      rule.condition.toLowerCase().includes(lowerQuery) ||
      rule.conditionExpression?.toLowerCase().includes(lowerQuery) ||
      rule.userAttributes.some((attr) => attr.toLowerCase().includes(lowerQuery))
    );
  });
}

/**
 * How a rule's {@link GroupRuleStatus} is marked in a list or a header.
 *
 * Plain data, not JSX, so `shared/` stays free of a `components/` import: the
 * `variant` is a subset of the shared `BadgeVariant` vocabulary and drops
 * straight into `<Badge variant={…}>` with no mapping layer.
 */
export interface RuleStatusBadge {
  /** The label to render. */
  text: string;
  /** Badge treatment, from the shared status vocabulary. */
  variant: 'success' | 'neutral' | 'danger';
  /** A one-line explanation, for the badge's `title`. */
  title: string;
}

/**
 * Mark a rule's lifecycle status.
 *
 * The words are the panel's one vocabulary for rule state — Active, Inactive,
 * Broken — on the row badge, the header fact, the filter pill and in prose
 * (`docs/claims.md`, ADR-0024). Never `Paused`, never Okta's all-caps code.
 *
 * The switch is exhaustive over {@link GroupRuleStatus} so a fourth status is a
 * compile error, not a silent default. `INVALID` ("no longer evaluates") gets
 * its own `danger` mark rather than reading as an admin-applied pause.
 *
 * @param status - The rule's status exactly as Okta reported it.
 * @returns The label, treatment and tooltip for the status mark.
 */
export function ruleStatusBadge(status: GroupRuleStatus): RuleStatusBadge {
  switch (status) {
    case 'ACTIVE':
      return { text: 'Active', variant: 'success', title: 'This rule is in force.' };
    case 'INACTIVE':
      return {
        text: 'Inactive',
        variant: 'neutral',
        title:
          'This rule is deactivated, so it places nobody. Members it placed before remain in the group.',
      };
    case 'INVALID':
      return {
        text: 'Broken',
        variant: 'danger',
        title:
          'Okta reports this rule as INVALID: it can no longer be evaluated — usually because a group it references was deleted — so it places nobody.',
      };
  }
}
