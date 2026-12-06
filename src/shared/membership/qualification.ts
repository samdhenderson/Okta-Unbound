/**
 * @module shared/membership/qualification
 * @description The qualification engine: one rule, or every rule feeding one group, assessed
 * against one user whose **complete** group list is in hand.
 *
 * @remarks
 * - Builds on `shared/membership/ruleAssessment` for the condition verdict. It adds three facts
 *   the expression cannot carry (the rule's status, its exclusion routes, and which of its
 *   targets the user already holds) as separate fields, so a surface states each plainly
 *   instead of folding them into one hedge.
 * - Pure. It imports no logger: rule names, condition text and resolved values are tenant data
 *   and PII.
 *
 * @see docs/claims.md
 */

import type { RuleGroupContext, RuleMatchResult } from '../ruleEvaluator';
import type { MembershipRule, OktaUser } from '../types';
import { exclusionRouteOf } from '../utils/membershipAnalysis';
import { assessRule } from './ruleAssessment';
import { conditionExpressionOf, targetGroupIdsOf } from './ruleExpression';
import type {
  GroupUserVerdict,
  RuleUserVerdict,
  TargetCoverage,
  TargetGroupFact,
} from './qualificationTypes';

/**
 * The user a check is run for. `groupContext` is **required**, not optional:
 * every caller of this engine has the complete list, and a required parameter
 * is what stops a future caller passing a subset, which would report groups
 * the user *is* in as clauses they failed.
 */
export interface QualificationSubject {
  readonly user: OktaUser;
  /** The user's complete group list. */
  readonly groupContext: RuleGroupContext;
}

/** Input to {@link assessGroupForUser}. */
export interface GroupQualificationInput {
  readonly group: {
    readonly id: string;
    /** Okta's `type`; `APP_GROUP` short-circuits to `app-managed`. */
    readonly type?: string;
  };
  /**
   * Every rule that could feed the group, or `null` when that list could not be
   * obtained: an inventory that failed to load, never an empty one.
   */
  readonly feedingRules: readonly MembershipRule[] | null;
  readonly subject: QualificationSubject;
  /** Labels for target ids. Names only; never fetched here. */
  readonly groupNames?: ReadonlyMap<string, string>;
}

/** The condition verdict `unevaluable` for a rule that carries no condition. */
const NO_CONDITION: RuleMatchResult = { outcome: 'unevaluable', reasonCode: 'empty' };

/**
 * Assess one rule against the subject.
 *
 * @param groupNames - Labels for the rule's target ids. Absent names stay
 *   absent: the id is shown, never printed as a name.
 * @param missingGroupIds - The producer's list of target ids no org group
 *   holds (`FormattedRule.missingGroupIds`). Copied onto each target as
 *   `missing`; omitted, no target claims either way.
 */
export function assessRuleForUser(
  rule: MembershipRule,
  subject: QualificationSubject,
  groupNames?: ReadonlyMap<string, string>,
  missingGroupIds?: readonly string[],
): RuleUserVerdict {
  const { user, groupContext } = subject;
  const active = rule.status === 'ACTIVE';
  const expression = conditionExpressionOf(rule);
  const exclusion = exclusionRouteOf(rule, user.id, groupContext);
  const assessment = assessRule(rule, user, groupContext);

  const base = {
    ruleId: rule.id,
    ruleName: rule.name,
    status: rule.status,
    active,
    expression,
    exclusion,
    ...targetsOf(rule, groupContext, groupNames, missingGroupIds),
  };

  switch (assessment.kind) {
    case 'excluded':
      return {
        ...base,
        headline: 'excluded',
        // The condition is still evidence: re-run without the exclusion gate so
        // the ledger's chip and this field agree on what the expression says.
        condition: conditionVerdictIgnoringExclusion(rule, subject),
      };
    case 'grants':
      return {
        ...base,
        headline: active ? 'grants' : 'inactive-would-match',
        condition: { outcome: 'match' },
      };
    case 'blocked':
      return {
        ...base,
        headline: 'does-not-match',
        condition: { outcome: 'no-match' },
        failure: {
          failingClauses: assessment.failingClauses,
          onlyGroupClausesFailed: assessment.onlyGroupClausesFailed,
          requiredGroups: assessment.requiredGroups,
          blockingGroups: assessment.blockingGroups,
        },
      };
    case 'unknown':
      return {
        ...base,
        headline: 'undetermined',
        condition: assessment.condition ?? NO_CONDITION,
        // `needs-group-context` cannot occur here — the context is required —
        // so anything that is not "no condition" is a clause that declined.
        undeterminedReason:
          assessment.reason === 'no-condition' ? 'no-condition' : 'unevaluable-clause',
      };
  }
}

/**
 * Assess every rule feeding one group against the subject.
 *
 * Provenance first, in this order: an `APP_GROUP` is app-managed whatever the
 * rules say; a held membership is `already-member`; a list that could not be
 * obtained is `inventory-unavailable`; an obtained-but-empty list is
 * `no-feeding-rule`. Only then do the rules decide: any ACTIVE grant is
 * `would-be-added`; else any `undetermined` withholds; else `not-qualified`.
 * An INACTIVE rule that would match never counts as a grant.
 */
export function assessGroupForUser(input: GroupQualificationInput): GroupUserVerdict {
  const { group, feedingRules, subject, groupNames } = input;

  if (group.type === 'APP_GROUP') return { kind: 'app-managed' };

  const isMember = subject.groupContext.some((entry) => entry.id === group.id);
  const rules =
    feedingRules
      ?.filter((rule) => targetGroupIdsOf(rule).includes(group.id))
      .map((rule) => assessRuleForUser(rule, subject, groupNames)) ?? null;

  if (isMember) return { kind: 'already-member', rules: rules ?? [] };
  if (rules === null) return { kind: 'inventory-unavailable' };
  if (rules.length === 0) return { kind: 'no-feeding-rule' };

  const grantingRuleIds = rules
    .filter((verdict) => verdict.headline === 'grants')
    .map((verdict) => verdict.ruleId);
  if (grantingRuleIds.length > 0) return { kind: 'would-be-added', grantingRuleIds, rules };
  if (rules.some((verdict) => verdict.headline === 'undetermined')) {
    return { kind: 'undetermined', rules };
  }
  return { kind: 'not-qualified', rules };
}

/** The rule's targets, each with whether the subject holds it, plus the coverage summary. */
function targetsOf(
  rule: MembershipRule,
  groupContext: RuleGroupContext,
  groupNames: ReadonlyMap<string, string> | undefined,
  missingGroupIds: readonly string[] | undefined,
): { targets: readonly TargetGroupFact[]; coverage: TargetCoverage } {
  const held = new Set(groupContext.map((entry) => entry.id));
  const targets: TargetGroupFact[] = targetGroupIdsOf(rule).map((groupId) => {
    const fact: TargetGroupFact = { groupId, member: held.has(groupId) };
    const groupName = groupNames?.get(groupId);
    if (groupName !== undefined)
      return withMissing({ ...fact, groupName }, groupId, missingGroupIds);
    return withMissing(fact, groupId, missingGroupIds);
  });
  return { targets, coverage: coverageOf(targets) };
}

/** Copy the producer's `missing` verdict onto a target only when the producer asked. */
function withMissing(
  fact: TargetGroupFact,
  groupId: string,
  missingGroupIds: readonly string[] | undefined,
): TargetGroupFact {
  if (missingGroupIds === undefined) return fact;
  return { ...fact, missing: missingGroupIds.includes(groupId) };
}

function coverageOf(targets: readonly TargetGroupFact[]): TargetCoverage {
  if (targets.length === 0) return 'no-targets';
  const held = targets.filter((target) => target.member).length;
  if (held === 0) return 'none';
  return held === targets.length ? 'all' : 'some';
}

/**
 * The condition verdict for a rule that excludes the subject: what the
 * expression alone says, so the ledger beneath the `excluded` headline and this
 * field never disagree. Reuses the assessment path with the exclusion gate
 * bypassed by evaluating a copy of the rule that names no exclusions.
 */
function conditionVerdictIgnoringExclusion(
  rule: MembershipRule,
  subject: QualificationSubject,
): RuleMatchResult {
  const stripped: MembershipRule = {
    ...rule,
    excludedUserIds: [],
    excludedGroupIds: [],
    conditions: rule.conditions ? { ...rule.conditions, people: undefined } : undefined,
  };
  const assessment = assessRule(stripped, subject.user, subject.groupContext);
  switch (assessment.kind) {
    case 'grants':
      return { outcome: 'match' };
    case 'blocked':
      return { outcome: 'no-match' };
    case 'unknown':
      return assessment.condition ?? NO_CONDITION;
    case 'excluded':
      // Unreachable: the copy names no exclusions. Withhold rather than guess.
      return NO_CONDITION;
  }
}
