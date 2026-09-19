/**
 * @module shared/membership/ruleAssessment
 * @description What one group rule says about one user: excluded, blocked by
 * named clauses, granted, or undetermined — the three-valued condition verdict
 * lifted to a shape that carries its evidence.
 *
 * Lifted from the comparison's access-cause classifier so the qualification
 * engine and the comparison ask the question through one implementation. This
 * module deliberately does **not** read `rule.status`: the comparison filters
 * INACTIVE rules before asking, and the qualification engine wants the condition
 * verdict *for* an inactive rule too, so the status gate stays with the callers.
 *
 * Pure. Imports no logger: every string it touches — rule names, condition text,
 * resolved values — is tenant data or PII and must never be logged.
 *
 * @see {@link module:shared/rules/explainExpression} — the clause-level engine this builds on.
 */

import {
  explainRuleExpression,
  type ClauseGroupReference,
  type ClauseGroupRequirement,
  type ClauseTreeNode,
  type LeafClauseNode,
} from '../rules/explainExpression';
import type { RuleGroupContext, RuleMatchResult } from '../ruleEvaluator';
import { conditionExpressionOf } from './ruleExpression';
import { exclusionRouteOf, type ExclusionRoute } from '../utils/membershipAnalysis';
import type { MembershipRule, OktaUser } from '../types';

/**
 * Why `unknown` was reached, so the UI can say something more useful than a
 * shrug. Codes only — never interpolate expression text or profile values.
 */
export type UndeterminedReason =
  | 'unevaluable-clause'
  | 'needs-group-context'
  | 'ambiguous-attribution'
  | 'no-rule-inventory'
  | 'no-condition';

/**
 * What one rule says about the user. `grants` on a user who is not in the
 * group is the contradictory case — no attribute fix closes a rule that already
 * accepts them.
 */
export type RuleAssessment =
  | {
      readonly kind: 'excluded';
      readonly rule: MembershipRule;
      /** Which exclusion route named them. */
      readonly route: Exclude<ExclusionRoute, 'none'>;
    }
  | {
      readonly kind: 'blocked';
      readonly rule: MembershipRule;
      readonly failingClauses: readonly LeafClauseNode[];
      /**
       * Whether **every** failing clause was a group-membership call. Decides a
       * group remedy over an attribute one: a rule that also fails a profile
       * clause keeps the attribute remedy and lists the groups alongside.
       */
      readonly onlyGroupClausesFailed: boolean;
      /** Groups a failing positive clause named, in clause order — ones to join. */
      readonly requiredGroups: readonly ClauseGroupReference[];
      /** Memberships a failing negated clause objects to — ones to leave. */
      readonly blockingGroups: readonly ClauseGroupReference[];
    }
  | { readonly kind: 'grants'; readonly rule: MembershipRule }
  | {
      readonly kind: 'unknown';
      readonly rule: MembershipRule;
      readonly reason: UndeterminedReason;
      /**
       * The whole-condition verdict, so a caller can print the evaluator's own
       * reason code. Absent when there was no condition to evaluate.
       */
      readonly condition?: RuleMatchResult;
    };

/**
 * Assess one rule against one user.
 *
 * `blocked` is claimed only when the three-valued verdict for the **whole**
 * condition is `no-match` *and* at least one clause resolved to `false`. So
 * `a && b` with `a` failed and `b` unevaluable is `blocked` on `a` alone, while
 * `a || b` with the same rows is `unknown` — `b` may yet be true.
 *
 * @param groupContext - The user's **complete** group list, or `undefined`
 *   when the caller has none; `isMemberOf*` clauses and the group-exclusion
 *   route then stay honestly unresolved.
 */
export function assessRule(
  rule: MembershipRule,
  user: OktaUser,
  groupContext: RuleGroupContext | undefined,
): RuleAssessment {
  // The shared predicate, not a local read of `conditions.people.users.exclude`:
  // it reads both rule shapes (the raw `conditions` block and a formatted rule's
  // `excludedUserIds`/`excludedGroupIds` carriers) and both exclusion routes, and
  // a local read would miss the group route entirely.
  const route = exclusionRouteOf(rule, user.id, groupContext);
  if (route !== 'none') return { kind: 'excluded', rule, route };

  const expression = conditionExpressionOf(rule);
  if (expression.trim() === '') return { kind: 'unknown', rule, reason: 'no-condition' };

  // With the group list in hand, `isMemberOf*` clauses resolve instead of
  // reporting `needs-group-context`.
  const { tree, summary } = explainRuleExpression(expression, user, {
    groups: groupContext,
  });
  if (summary.result.outcome === 'match') return { kind: 'grants', rule };

  const failingClauses = collectFailingLeaves(tree);
  // `truncated` needs no special case: the verdict is computed over the whole
  // expression, and every clause carried here still genuinely failed.
  if (summary.result.outcome === 'no-match' && failingClauses.length > 0) {
    return {
      kind: 'blocked',
      rule,
      failingClauses,
      onlyGroupClausesFailed: failingClauses.every(
        (clause) => (clause.groupReferences?.length ?? 0) > 0,
      ),
      // Polarity decides which references explain the failure: a positive clause
      // failed because none matched, so name every candidate; a negated one
      // failed because one DID, so name only the satisfied ones.
      requiredGroups: groupsFromClauses(failingClauses, 'member', () => true),
      blockingGroups: groupsFromClauses(
        failingClauses,
        'non-member',
        (reference) => reference.satisfied,
      ),
    };
  }

  return {
    kind: 'unknown',
    rule,
    // `needs-group-context` claims the panel lacks the group list, so it is only
    // offered when the list genuinely is absent. What survives a supplied list is
    // an `isMemberOfGroupNameRegex` pattern the linear-time matcher declines
    // (ADR-0002), which is an unevaluable clause, not a missing context.
    reason:
      groupContext === undefined && summary.needsGroupContext > 0
        ? 'needs-group-context'
        : 'unevaluable-clause',
    condition: summary.result,
  };
}

/**
 * The failing leaves of one rule's explanation tree — the atomic clauses that
 * resolved to `false` and are the reason the whole condition did.
 *
 * Descends only into subtrees whose own verdict reads `fail`, so a leaf that
 * failed inside a sibling `OR` the outcome never needed is never collected.
 */
export function collectFailingLeaves(node: ClauseTreeNode): readonly LeafClauseNode[] {
  if (node.node === 'leaf') return node.status === 'fail' ? [node] : [];
  if (node.verdict !== 'fail') return [];
  return node.children.flatMap(collectFailingLeaves);
}

/**
 * Group references from the failing clauses of one polarity, kept if `keep` says
 * so. A clause with no `groupRequirement` carries no group references either, so
 * it contributes nothing to any polarity.
 */
export function groupsFromClauses(
  clauses: readonly LeafClauseNode[],
  requirement: ClauseGroupRequirement,
  keep: (reference: ClauseGroupReference) => boolean,
): readonly ClauseGroupReference[] {
  return clauses
    .filter((clause) => clause.groupRequirement === requirement)
    .flatMap((clause) => clause.groupReferences ?? [])
    .filter(keep);
}
