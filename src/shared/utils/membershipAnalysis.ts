/**
 * @module shared/utils/membershipAnalysis
 * @description Group-membership attribution heuristic — the app's single
 * *client-side* classifier, and the **fallback** attribution path.
 *
 * Okta's API does not say whether a user was placed in a group by a rule or
 * added by hand, so `analyzeMemberships` infers it: it honours rule exclusion
 * lists, and it evaluates each targeting rule's condition against the user
 * (`shared/ruleEvaluator`). Only when some condition is unevaluable does the
 * coarse heuristic apply, and the result is labelled `inferred` or `ambiguous`.
 *
 * **It is the source of truth only where Okta itself said nothing.** The group
 * path (`shared/membership/groupSource`) reads Okta's own
 * `_embedded['group-rules']` first, and that answer outranks this module; the
 * user path has no such embed, so this module is all that screen knows. The
 * contract `shared/membership/attributionParity.test.ts` pins: the two paths
 * agree whenever `readEmbeddedGroupRules` returns `unknown`, and where it does
 * not, the difference is **provenance**, carried beside the attribution
 * (`RuleMemberCounts.oktaAttributedCount`) rather than inside it.
 *
 * **`exact` means exact given the inputs supplied**, not a claim about Okta's
 * books. Two caller-side gaps can make one wrong: a partial rule inventory makes
 * every group look untargeted (use {@link unclassifiedMemberships} instead), and
 * a partial user profile resolves an absent attribute to `null`, which compares
 * as a definitive `no-match` rather than `unevaluable`.
 *
 * Any change to the classification behavior belongs in its own commit with the
 * characterization assertions flipped.
 */

import type {
  OktaGroup,
  OktaUser,
  MembershipRule,
  GroupMembership,
  MembershipAttribution,
} from '../types';
import {
  tryEvaluateRuleExpression,
  type RuleGroupContext,
  type RuleMatchOutcome,
} from '../ruleEvaluator';
import { conditionExpressionOf } from '../membership/ruleExpression';
import { createLogger } from './logger';

const log = createLogger('membershipAnalysis');

/** What an attribution class means to a consumer that has to act on it. */
export interface AttributionSemantics {
  /**
   * `fact` when the classification was proven from data; `deduction` when the
   * classifier guessed. A `deduction` must never be rendered with the visual
   * weight of an answer, and is what the group meter counts as indeterminate.
   */
  evidence: 'fact' | 'deduction';
  /**
   * Whether the rules the membership carries may be **named** as its source.
   * `false` for `ambiguous`: the list is a candidate set, so crediting any of
   * its entries would manufacture an attribution the classifier does not have.
   */
  namesRules: boolean;
}

/**
 * How each attribution class is to be acted on. A `Record` keyed by
 * {@link MembershipAttribution} so widening the union is a compile error rather
 * than a silent fall-through into the confident branch.
 */
const ATTRIBUTION_SEMANTICS: Record<MembershipAttribution, AttributionSemantics> = {
  exact: { evidence: 'fact', namesRules: true },
  inferred: { evidence: 'deduction', namesRules: true },
  ambiguous: { evidence: 'deduction', namesRules: false },
};

/**
 * How to act on one attribution class — see {@link AttributionSemantics}.
 *
 * @returns Its evidence kind and whether its rules may be named as the source.
 */
export function attributionSemantics(attribution: MembershipAttribution): AttributionSemantics {
  return ATTRIBUTION_SEMANTICS[attribution];
}

/**
 * Whether an attribution is a deduction rather than a fact — i.e. whether a
 * caller must present it as unconfirmed.
 *
 * @returns `true` for every guessing class, `false` only for `exact`.
 */
export function isDeducedAttribution(attribution: MembershipAttribution): boolean {
  return ATTRIBUTION_SEMANTICS[attribution].evidence === 'deduction';
}

/**
 * Whether an attribution licenses naming the rules it carries as the
 * membership's source — crediting them in a tally, deep-linking them as
 * "added by".
 *
 * @returns `true` when each carried rule is at least a plausible source.
 */
export function attributionNamesRules(attribution: MembershipAttribution): boolean {
  return ATTRIBUTION_SEMANTICS[attribution].namesRules;
}

/**
 * Whether `userId` is explicitly excluded from a rule. Excluded users are not
 * affected by the rule even if they otherwise match its conditions.
 *
 * Reads **both** shapes a rule can arrive in: a raw Okta rule carries its
 * exclusions under `conditions.people.users.exclude`, and a formatted rule (all
 * the user path ever sees) carries {@link MembershipRule.excludedUserIds}.
 *
 * @param rule - The rule, raw or formatted.
 * @returns `true` when the rule names this user in its exclusion list.
 */
function isUserExcludedFromRule(rule: MembershipRule, userId: string): boolean {
  // The union, not the first shape that answers: the formatter always sets
  // `excludedUserIds` (empty when there are none), so preferring it would make an
  // empty formatted list hide a raw `conditions` block on any rule carrying both.
  return (
    (rule.excludedUserIds?.includes(userId) ?? false) ||
    (rule.conditions?.people?.users?.exclude?.includes(userId) ?? false)
  );
}

/**
 * Whether a rule excludes the user by **group** —
 * `conditions.people.groups.exclude`. Reads both rule shapes for the same reason
 * {@link isUserExcludedFromRule} does.
 *
 * **Answerable only with a group context.** Without the user's complete group
 * list, "not in any excluded group" cannot be told from "we do not know which
 * groups they are in", so a caller with no context gets `false` and the
 * evaluation that follows reports the uncertainty.
 *
 * @param groups - The user's complete group list, or `undefined`.
 * @returns `true` when the user is in a group the rule excludes.
 */
function isUserExcludedByGroup(
  rule: MembershipRule,
  groups: RuleGroupContext | undefined,
): boolean {
  if (!groups || groups.length === 0) return false;
  const excluded = [
    ...(rule.excludedGroupIds ?? []),
    ...(rule.conditions?.people?.groups?.exclude ?? []),
  ];
  if (excluded.length === 0) return false;
  const excludedIds = new Set(excluded);
  return groups.some((group) => excludedIds.has(group.id));
}

/**
 * Either exclusion route: the rule names this user, or names a group they are
 * in. Exported so the comparison's access-cause classifier asks this question
 * through one implementation rather than keeping its own.
 *
 * @param rule - The rule, raw or formatted.
 * @param groups - The user's complete group list, or `undefined` when the caller
 *   has none; the group route is then not answerable and is not claimed.
 * @returns `true` when the rule is established to exclude this user.
 */
export function isUserExcluded(
  rule: MembershipRule,
  userId: string,
  groups: RuleGroupContext | undefined,
): boolean {
  return exclusionRouteOf(rule, userId, groups) !== 'none';
}

/**
 * Which route a rule's exclusion took. `'none'` is a fact only when `groups` was
 * the user's complete list — with no context the group route is unanswerable
 * and reads as `'none'`, exactly as {@link isUserExcluded} reads it as `false`.
 */
export type ExclusionRoute = 'none' | 'user' | 'group';

/**
 * {@link isUserExcluded} with the route named, for a surface that states *why*
 * a rule passes this user over. The user route is checked first: it is stated
 * on the rule itself, so it is the stronger fact when both apply.
 *
 * @param rule - The rule, raw or formatted.
 * @param groups - The user's complete group list, or `undefined`.
 * @returns The route, or `'none'` when the rule is not established to exclude them.
 */
export function exclusionRouteOf(
  rule: MembershipRule,
  userId: string,
  groups: RuleGroupContext | undefined,
): ExclusionRoute {
  if (isUserExcludedFromRule(rule, userId)) return 'user';
  if (isUserExcludedByGroup(rule, groups)) return 'group';
  return 'none';
}

/**
 * Coarse scorer, used only for candidate rules whose conditions could not be
 * evaluated. Returns every candidate whose referenced user attribute values
 * appear as a lowercased substring of its own condition text — crude, and the
 * only positive evidence this heuristic can produce. When it produces none, the
 * caller must not treat the first array element as an answer.
 *
 * @param rules - Candidate rules, already filtered to exclusions and `no-match`;
 *   a definitive `no-match` outranks any amount of substring coincidence.
 * @returns The candidates with positive scoring evidence, possibly empty.
 */
function scoreCandidateRules(rules: MembershipRule[], user: OktaUser): MembershipRule[] {
  return rules.filter((rule) => {
    const condition = conditionExpressionOf(rule).toLowerCase();
    const userAttrs = rule.userAttributes || [];

    let attributesMatch = 0;
    let attributesChecked = 0;

    for (const attr of userAttrs) {
      attributesChecked++;
      const userValue = (user.profile as Record<string, unknown>)[attr];

      // Only a present, non-empty value can be evidence of anything.
      if (userValue !== undefined && userValue !== null && userValue !== '') {
        const valueStr = String(userValue).toLowerCase();
        if (condition.includes(valueStr) || condition.includes(`"${valueStr}"`)) {
          attributesMatch++;
        }
      }
    }

    return attributesChecked > 0 && attributesMatch >= attributesChecked * 0.5;
  });
}

/** A classified membership, before the group is attached. */
type Classification = Pick<GroupMembership, 'membershipType' | 'rules' | 'attribution'>;

/**
 * A membership no rule explains. A factory rather than a shared constant so no
 * two memberships ever alias the same `rules` array.
 */
const direct = (): Classification => ({
  membershipType: 'DIRECT',
  rules: [],
  attribution: 'exact',
});

/**
 * The answer for groups that could **not** be classified, because the inputs the
 * classifier needs were unavailable. Use it instead of calling
 * {@link analyzeMemberships} with a partial rule list, which would come back
 * `DIRECT`/`exact` — a fact claim manufactured out of a failed fetch.
 *
 * `UNKNOWN` plus `ambiguous` is the vocabulary's way to say "not classified".
 * Callers must not cache the result as an analysis: it describes the load that
 * failed, not the org.
 *
 * @returns One unclassified {@link GroupMembership} per group, in input order.
 */
export function unclassifiedMemberships(groups: OktaGroup[]): GroupMembership[] {
  return groups.map((group) => ({
    group,
    membershipType: 'UNKNOWN' as const,
    rules: [],
    attribution: 'ambiguous' as const,
  }));
}

/** Options for {@link analyzeMemberships}. */
export interface MembershipAnalysisOptions {
  /**
   * The user's **complete** group list, which turns every `isMemberOf*` clause
   * and every group-based rule exclusion from unevaluable into a real verdict.
   *
   * **Never derived from the `groups` argument.** `groupSource` and
   * `memberSourceIndex` call this with a one-group array — one member of one
   * group, not a person's whole access — so deriving a context there would turn
   * every group that member belongs to into a confident "they are not in it".
   * Omit it rather than passing a subset; see {@link RuleGroupContext}.
   */
  readonly groups?: RuleGroupContext;
}

/**
 * Classify each of a user's groups as `RULE_BASED` or `DIRECT`.
 *
 * The ladder, in order:
 * 1. `APP_GROUP`s are always application-managed → `RULE_BASED`, no rule,
 *    `attribution: 'exact'`.
 * 2. A group with no targeting ACTIVE rule → `DIRECT` (`exact`).
 * 3. A user excluded from EVERY targeting ACTIVE rule — by name, or by being in
 *    a group the rule excludes — yet still in the group → `DIRECT` (`exact`);
 *    they were added manually despite the rules.
 * 4. The user satisfies one or more non-excluding ACTIVE rules' conditions →
 *    `RULE_BASED` (`exact`), attributed to **all** of them. Two rules really can
 *    both put the same user in the same group; reporting only the first would be
 *    a fabricated singular answer.
 * 5. Every non-excluding ACTIVE rule's condition was evaluated and none matched
 *    → `DIRECT` (`exact`) — a manual add into a rule-fed group.
 * 6. Some condition is outside the client-side evaluable subset → `RULE_BASED`
 *    via the coarse scorer, over the candidates the evaluator did **not** rule
 *    out. Labelled `inferred` when the scorer found evidence or exactly one
 *    candidate survived; `ambiguous` when several indistinguishable candidates
 *    survived and no evidence separates them.
 *
 * Only case 6 guesses, and it says which kind of guess it made.
 *
 * @param options - See {@link MembershipAnalysisOptions}. Supplying `groups` is
 *   what lets an `isMemberOf*` rule be answered rather than deferred.
 * @returns One {@link GroupMembership} per input group, annotated with the
 *   evidence behind its classification and, when rule-based, the attributed
 *   rules.
 */
export function analyzeMemberships(
  groups: OktaGroup[],
  rules: MembershipRule[],
  user: OktaUser,
  options: MembershipAnalysisOptions = {},
): GroupMembership[] {
  // Argument building is deferred: this runs per member on the group path, and
  // counting the ACTIVE rules is O(rules) work a production build never logs.
  log.debugLazy(() => [
    'Analyzing memberships for user:',
    user.id,
    'Total rules:',
    rules.length,
    'Active rules:',
    rules.filter((r) => r.status === 'ACTIVE').length,
    'Total groups:',
    groups.length,
  ]);

  return groups.map((group) => ({
    group,
    ...classify(group, () => activeRulesTargeting(group, rules), user, options.groups),
  }));
}

/**
 * A classifier for **one** group across many users, with the rule scan that
 * finds the group's targeting rules paid once rather than once per user.
 *
 * Answers exactly what `analyzeMemberships([group], rules, user, options)[0]`
 * answers for each user; it exists for callers that classify a whole member
 * list against the same group and rule set (`summarizeMemberSources`), where a
 * per-user scan made the fallback path O(members × rules).
 *
 * @param group - The group every classified user is a member of.
 * @param rules - The rule inventory, scanned at most once, on the first
 *   non-`APP_GROUP` classification; treat it as frozen from then on.
 * @returns A function classifying one user's membership in `group`.
 */
export function createGroupMembershipClassifier(
  group: OktaGroup,
  rules: MembershipRule[],
): (user: OktaUser, options?: MembershipAnalysisOptions) => GroupMembership {
  let targeting: MembershipRule[] | undefined;
  const targetingRules = (): MembershipRule[] => (targeting ??= activeRulesTargeting(group, rules));
  return (user, options = {}) => ({
    group,
    ...classify(group, targetingRules, user, options.groups),
  });
}

/** The ACTIVE rules that assign users to `group`, in inventory order. */
function activeRulesTargeting(group: OktaGroup, rules: MembershipRule[]): MembershipRule[] {
  return rules.filter((rule) => {
    if (rule.status !== 'ACTIVE') return false;
    const groupIds = rule.groupIds || rule.actions?.assignUserToGroups?.groupIds || [];
    return groupIds.includes(group.id);
  });
}

/**
 * The per-group decision behind {@link analyzeMemberships}. Logging here is
 * reason codes and identifiers only — never condition text, group names, or
 * resolved profile values — and every line is built lazily, since this runs
 * once per group per user.
 *
 * @param targetingRulesOf - The group's ACTIVE targeting rules, supplied as a
 *   thunk so an `APP_GROUP` never pays for the scan and a caller classifying
 *   many users can share one scan.
 */
function classify(
  group: OktaGroup,
  targetingRulesOf: () => MembershipRule[],
  user: OktaUser,
  groupContext: RuleGroupContext | undefined,
): Classification {
  // 1. APP_GROUPs are always managed by the application (rule-based), and no
  //    *group rule* explains them, so there is nothing to attribute.
  if (group.type === 'APP_GROUP') {
    log.debugLazy(() => [`Group ${group.id}: APP_GROUP (application managed)`]);
    return { membershipType: 'RULE_BASED', rules: [], attribution: 'exact' };
  }

  // Find ACTIVE rules that assign users to this group.
  const targetingRules = targetingRulesOf();

  log.debugLazy(() => [`Group ${group.id}: Found ${targetingRules.length} active rules`]);

  // 2. No active rule targets this group — it must be a direct assignment.
  if (targetingRules.length === 0) {
    log.debugLazy(() => [`Group ${group.id}: DIRECT (no active rules)`]);
    return direct();
  }

  // 3. Excluded from every targeting rule but still in the group = manual add.
  const candidates = targetingRules.filter((rule) => !isUserExcluded(rule, user.id, groupContext));

  if (candidates.length === 0) {
    log.debugLazy(() => [
      `Group ${group.id}: DIRECT (user excluded from all ${targetingRules.length} rules)`,
    ]);
    return direct();
  }

  if (candidates.length < targetingRules.length) {
    log.debugLazy(() => [
      `Group ${group.id}: user excluded from ${targetingRules.length - candidates.length} rule(s)`,
    ]);
  }

  // Ask each candidate rule whether the user actually satisfies its condition.
  // `unevaluable` is deliberately distinct from `no-match`: concluding "not
  // rule-managed" from an expression we failed to parse would be a new,
  // confidently wrong answer.
  const outcomes = candidates.map((rule): [MembershipRule, RuleMatchOutcome] => [
    rule,
    tryEvaluateRuleExpression(conditionExpressionOf(rule), user, groupContext),
  ]);

  // 4. Every rule the user provably satisfies — not just the first one found.
  const matched = outcomes.filter(([, outcome]) => outcome === 'match').map(([rule]) => rule);
  if (matched.length > 0) {
    log.debugLazy(() => [
      `Group ${group.id}: RULE_BASED (${matched.length} matched rule(s), evidence: proven)`,
    ]);
    return { membershipType: 'RULE_BASED', rules: matched, attribution: 'exact' };
  }

  // 5. Everything was evaluable and nothing matched → added by hand.
  const unevaluated = outcomes
    .filter(([, outcome]) => outcome === 'unevaluable')
    .map(([rule]) => rule);
  if (unevaluated.length === 0) {
    log.debugLazy(() => [
      `Group ${group.id}: DIRECT (no rule condition matches; evidence: proven)`,
    ]);
    return direct();
  }

  // 6. Fall back to the coarse scorer — but only over rules the evaluator did
  //    NOT rule out. A rule that returned `no-match` provably does not apply to
  //    this user, and no amount of substring coincidence outranks that.
  const scored = scoreCandidateRules(unevaluated, user);
  if (scored.length > 0) {
    log.debugLazy(() => [
      `Group ${group.id}: RULE_BASED (${scored.length} scored rule(s), evidence: attribute-in-condition)`,
    ]);
    return { membershipType: 'RULE_BASED', rules: scored, attribution: 'inferred' };
  }

  // Nothing scored. A single surviving candidate is still evidence; several are
  // not, so carry the whole candidate set and report it unresolved rather than
  // dressing array order up as an answer.
  const attribution: MembershipAttribution = unevaluated.length === 1 ? 'inferred' : 'ambiguous';
  log.debugLazy(() => [
    `Group ${group.id}: RULE_BASED (${unevaluated.length} unevaluable candidate(s), evidence: ${attribution === 'inferred' ? 'sole-candidate' : 'none'})`,
  ]);
  return { membershipType: 'RULE_BASED', rules: unevaluated, attribution };
}
