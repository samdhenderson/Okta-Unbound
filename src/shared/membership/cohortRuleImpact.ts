/**
 * @module shared/membership/cohortRuleImpact
 * @description "If I set this one attribute across these users, which group
 * rules change their answer?"
 *
 * The cohort-wide counterpart to {@link module:shared/membership/blastRadius},
 * which answers the same question for one user and one edit. Pure: no API calls,
 * no React, no I/O.
 *
 * **A rule is reported only when its verdict actually moves.** Referencing the
 * attribute is not enough — a rule testing `user.department == "Marketing"` is
 * silent when nobody in the cohort holds `"Marketing"` and nobody is being given
 * it, because it fails before and fails after and moves no one. What earns a
 * mention is a user for whom the before-verdict and the after-verdict differ.
 *
 * **Group membership is never assumed.** A condition asking `isMemberOfGroup`
 * cannot be answered without the user's complete group list, which costs one
 * request per user and which this analysis deliberately does not buy. Those
 * rules come back as {@link CohortRuleImpact.undetermined} carrying the reason,
 * never as "no change" — the evaluator answers group clauses two-valued over the
 * list it is given, so passing an empty one would invent a confident `false`.
 * The context argument is therefore omitted rather than defaulted.
 *
 * Rule names, condition expressions and profile values are untrusted tenant
 * data: render escaped, `escapeCSV` on export, never log. Only reason codes and
 * counts are safe to log.
 *
 * @see {@link module:shared/membership/blastRadius} — the per-user analysis.
 * @see {@link module:shared/rules/unevaluableReasonText} — reason code → sentence.
 */
import { tryEvaluateRuleExpressionDetailed, type RuleUnevaluableReason } from '../ruleEvaluator';
import { conditionExpressionOf } from './ruleExpression';
import { draftedUser } from './blastRadius';
import type { RuleInventoryState } from './blastRadiusTypes';
import type { MembershipRule, OktaUser } from '../types';

/** A rule whose verdict moves, in one direction, for some of the cohort. */
export interface CohortRuleFlip {
  readonly ruleId: string;
  readonly ruleName: string;
  /**
   * `starts-matching` — these users would be added to the rule's target groups.
   * `stops-matching` — they match today and would not after, so Okta drops the
   * memberships this rule is keeping.
   */
  readonly transition: 'starts-matching' | 'stops-matching';
  /** How many of the cohort move this way. Always at least one. */
  readonly userCount: number;
  /** The groups the rule assigns into. Ids; the caller resolves names. */
  readonly targetGroupIds: readonly string[];
}

/** A rule that reads the attribute and whose verdict could not be reached. */
export interface CohortRuleUndetermined {
  readonly ruleId: string;
  readonly ruleName: string;
  /** Why no verdict was reached — the first reason seen across the cohort. */
  readonly reason: RuleUnevaluableReason;
  /** How many of the cohort it could not be answered for. */
  readonly userCount: number;
  readonly targetGroupIds: readonly string[];
}

/**
 * What the write would do to rule-driven membership.
 *
 * `not-computed` is a peer of `computed`, never a quieter "nothing happens": it
 * says the question was not asked, and why.
 */
export type CohortRuleImpact =
  | {
      readonly status: 'not-computed';
      /**
       * `rules-unresolved` — nobody has tried to read the org's rules.
       * `rules-unavailable` — an attempt was made and failed.
       */
      readonly reason: 'rules-unresolved' | 'rules-unavailable';
    }
  | {
      readonly status: 'computed';
      /** Rules that move someone, in cohort-descending order. */
      readonly flips: readonly CohortRuleFlip[];
      /** Rules that read the attribute and could not be answered. */
      readonly undetermined: readonly CohortRuleUndetermined[];
    };

/** Inputs to {@link analyzeCohortRuleImpact}. Pure data. */
export interface CohortRuleImpactInput {
  /** The profile attribute the run sets. */
  readonly attributeName: string;
  /**
   * The value it is set to, already coerced to the schema's type. **PII** —
   * never log.
   */
  readonly newValue: unknown;
  /**
   * The users the run will actually change, as Okta currently holds them —
   * never the whole selection. A user already holding the value is not written
   * to, so no rule can move for them.
   */
  readonly targets: readonly OktaUser[];
  /** Three-state, never a bare array. */
  readonly rules: RuleInventoryState;
}

/**
 * The ids a rule explicitly excludes, from either shape it may arrive in.
 *
 * An excluded user is never placed by the rule, so its verdict moving for them
 * changes no membership and must not be counted as a change.
 */
function excludedUserIdsOf(rule: MembershipRule): ReadonlySet<string> {
  const formatted = rule.excludedUserIds ?? [];
  const raw = rule.conditions?.people?.users?.exclude ?? [];
  return new Set([...formatted, ...raw]);
}

/** Whether answering this rule at all would need the user's group list. */
function needsGroupContext(rule: MembershipRule): boolean {
  const formatted = rule.excludedGroupIds ?? [];
  const raw = rule.conditions?.people?.groups?.exclude ?? [];
  return formatted.length > 0 || raw.length > 0;
}

/** Target group ids, from either shape. */
function targetGroupIdsOf(rule: MembershipRule): readonly string[] {
  return rule.groupIds ?? rule.actions?.assignUserToGroups?.groupIds ?? [];
}

/**
 * Which rules the write moves, and which it could not be judged against.
 *
 * Only `ACTIVE` rules are considered: an inactive rule places nobody, so its
 * verdict moving changes no membership today. Only rules that reference the
 * written attribute are considered: the drafted user differs from the live one
 * in that attribute alone, so a rule that does not read it cannot answer
 * differently. Both filters are the reason the analysis is cheap — a handful of
 * candidate rules, not the whole inventory.
 *
 * @param input - See {@link CohortRuleImpactInput}.
 * @returns The impact, or `not-computed` with the reason the rules were unknown.
 */
export function analyzeCohortRuleImpact(input: CohortRuleImpactInput): CohortRuleImpact {
  const { attributeName, newValue, targets, rules } = input;

  if (rules.status === 'unresolved') return { status: 'not-computed', reason: 'rules-unresolved' };
  if (rules.status === 'unavailable')
    return { status: 'not-computed', reason: 'rules-unavailable' };

  const candidates = rules.rules.filter(
    (rule) => rule.status === 'ACTIVE' && (rule.userAttributes ?? []).includes(attributeName),
  );

  const flips: CohortRuleFlip[] = [];
  const undetermined: CohortRuleUndetermined[] = [];
  const draft = { [attributeName]: newValue };

  for (const rule of candidates) {
    const expression = conditionExpressionOf(rule);
    const excluded = excludedUserIdsOf(rule);
    const targetGroupIds = targetGroupIdsOf(rule);
    const groupGated = needsGroupContext(rule);

    let starts = 0;
    let stops = 0;
    let unknown = 0;
    let reason: RuleUnevaluableReason | undefined;

    for (const user of targets) {
      // The rule will not place this person whatever its condition says, so a
      // moving verdict moves no membership.
      if (excluded.has(user.id)) continue;

      if (groupGated) {
        unknown += 1;
        reason ??= 'group-membership-fn';
        continue;
      }

      // No group context, deliberately: see the module header. A clause that
      // needs one comes back `unevaluable` with its own reason code.
      const before = tryEvaluateRuleExpressionDetailed(expression, user);
      const after = tryEvaluateRuleExpressionDetailed(expression, draftedUser(user, draft));

      if (before.outcome === 'unevaluable' || after.outcome === 'unevaluable') {
        unknown += 1;
        reason ??=
          before.outcome === 'unevaluable'
            ? before.reasonCode
            : (after as { reasonCode: RuleUnevaluableReason }).reasonCode;
        continue;
      }
      if (before.outcome === after.outcome) continue;
      if (after.outcome === 'match') starts += 1;
      else stops += 1;
    }

    if (starts > 0) {
      flips.push({
        ruleId: rule.id,
        ruleName: rule.name,
        transition: 'starts-matching',
        userCount: starts,
        targetGroupIds,
      });
    }
    if (stops > 0) {
      flips.push({
        ruleId: rule.id,
        ruleName: rule.name,
        transition: 'stops-matching',
        userCount: stops,
        targetGroupIds,
      });
    }
    if (unknown > 0 && reason !== undefined) {
      undetermined.push({
        ruleId: rule.id,
        ruleName: rule.name,
        reason,
        userCount: unknown,
        targetGroupIds,
      });
    }
  }

  // Biggest movement first, then by rule name so the order is stable across runs
  // rather than an artefact of inventory order.
  flips.sort((a, b) => b.userCount - a.userCount || a.ruleName.localeCompare(b.ruleName));
  undetermined.sort((a, b) => b.userCount - a.userCount || a.ruleName.localeCompare(b.ruleName));

  return { status: 'computed', flips, undetermined };
}
