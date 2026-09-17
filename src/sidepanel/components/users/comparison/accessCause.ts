/**
 * @module sidepanel/components/users/comparison/accessCause
 * @description Why one user has access another does not, grouped by the remedy that would close it.
 *
 * `cannot-determine` is a first-class answer and never folds into a confident
 * bucket: an unevaluable clause means the user *might* qualify, and reporting it
 * as `blocked-by-attribute` would send an admin to change a value that was never
 * the problem.
 *
 * @see {@link module:shared/rules/explainExpression} — the clause-level engine this builds on.
 * @see {@link module:shared/utils/membershipAnalysis} — the attribution table.
 */

import {
  explainRuleExpression,
  type ClauseGroupReference,
  type ClauseGroupRequirement,
  type ClauseTreeNode,
  type LeafClauseNode,
} from '../../../../shared/rules/explainExpression';
import type { RuleGroupContext } from '../../../../shared/ruleEvaluator';
import { groupContextOf } from '../../../../shared/membership/groupContext';
import { conditionExpressionOf } from '../../../../shared/membership/ruleExpression';
import { isDeducedAttribution, isUserExcluded } from '../../../../shared/utils/membershipAnalysis';
import type { GroupMembership, MembershipRule, OktaUser } from '../../../../shared/types';

/**
 * What an admin would DO to close an access difference, most to least actionable.
 *
 * The remedy follows the **provenance** first — how the compared user actually
 * holds the membership (`membershipType`, `attribution`, `group.type`) — and only
 * then refines the rule-based case, so a hand-added group never reports a profile
 * fix no rule would have applied.
 *
 * - `blocked-by-attribute` — a rule grants the other user the group and this
 *   user's profile fails at least one clause that was actually evaluated. Only
 *   ever assigned on a `fail`, never on a `not-evaluated`.
 * - `needs-group-membership` — the failing clause is an `isMemberOf*` call; no
 *   profile edit closes it.
 * - `blocked-by-group-membership` — the failing clause is a **negated**
 *   `isMemberOf*` call. Outranks `needs-group-membership` when both apply: while
 *   they hold the excluded membership, joining anything else changes nothing.
 * - `excluded-by-rule` — the user is on a targeting rule's exclusion list.
 * - `manual-add` — the other user was added by hand. Claimed whether or not a
 *   rule also targets the group.
 * - `app-managed` — an application masters the group's roster.
 * - `cannot-determine` — a relevant clause was unevaluable, the attribution was
 *   ambiguous, or the rule inventory was unavailable. Never merged into another
 *   bucket, and never presented as a failure.
 */
export type AccessRemedy =
  | 'blocked-by-attribute'
  | 'needs-group-membership'
  | 'blocked-by-group-membership'
  | 'excluded-by-rule'
  | 'manual-add'
  | 'app-managed'
  | 'cannot-determine';

/**
 * Why `cannot-determine` was reached, so the UI can say something more useful
 * than a shrug. Codes only — never interpolate expression text or profile values.
 */
export type UndeterminedReason =
  | 'unevaluable-clause'
  | 'needs-group-context'
  | 'ambiguous-attribution'
  | 'no-rule-inventory'
  | 'no-condition';

/**
 * One access difference, classified by what would close it. Carries evidence
 * rather than pre-rendered copy. Nothing here may be logged: clause text and
 * resolved values are tenant data and PII respectively.
 */
export interface AccessCause {
  /** The group the compared user has and the context user does not. */
  readonly groupId: string;
  /** Group display name. **Untrusted** — render escaped, never log. */
  readonly groupName: string;
  /** What to do about it. */
  readonly remedy: AccessRemedy;
  /**
   * Present exactly when `remedy` is `cannot-determine` — why we could not say.
   * Absent otherwise.
   */
  readonly undeterminedReason?: UndeterminedReason;
  /** The rule this hinges on, when exactly one is implicated. */
  readonly ruleId?: string;
  /** Rule display name. **Untrusted** — render escaped, never log. */
  readonly ruleName?: string;
  /**
   * The individual clauses that actually failed, for `blocked-by-attribute` and
   * `needs-group-membership`; empty for every other remedy. Never populated from
   * `not-evaluated` rows.
   *
   * Atomic leaves of the explanation tree, collected by walking only subtrees
   * whose own verdict is `fail` — so a clause that failed inside a sibling OR the
   * verdict never needed is not listed.
   *
   * **PII:** `resolvedValue` and `reads[].value` are profile data. Render
   * escaped, never log, and escape for CSV.
   */
  readonly failingClauses: readonly LeafClauseNode[];
  /**
   * The groups a failing `isMemberOf*` clause asks about — ones to join.
   *
   * Every candidate is listed with its own `satisfied` flag, not only the
   * unsatisfied ones. Non-empty exactly when a failing clause named groups, which
   * includes the `blocked-by-attribute` case where a profile clause failed too.
   * Absent ≡ empty.
   *
   * **Untrusted:** ids and names are tenant data. Render escaped, never log.
   */
  readonly requiredGroups?: readonly ClauseGroupReference[];
  /**
   * The groups a failing **negated** `isMemberOf*` clause excludes and this user
   * is in — ones to leave.
   *
   * Unlike {@link requiredGroups} this is filtered to the **satisfied**
   * references, since a rule may exclude twenty groups of which the user is in
   * one. The full excluded set stays on the clause's own `groupReferences`.
   * Absent ≡ empty.
   *
   * **Untrusted:** ids and names are tenant data. Render escaped, never log.
   */
  readonly blockingGroups?: readonly ClauseGroupReference[];
}

/** Input for {@link classifyAccessCauses}. */
export interface AccessCauseInput {
  /**
   * Memberships the compared user has that the context user does not — the
   * `onlyCompared` bucket from `bucketGroups`.
   */
  readonly onlyCompared: readonly GroupMembership[];
  /** The user who LACKS the access — the one whose profile is evaluated. */
  readonly contextUser: OktaUser;
  /**
   * **All** of the context user's group memberships, which turn `isMemberOf*`
   * clauses into real verdicts. Must be the complete set — a clause finding no
   * match here is reported as an actionable failure. Omit it rather than passing
   * a subset.
   */
  readonly contextGroups?: readonly GroupMembership[];
  /**
   * Every rule known to target the groups in question. `null` means the rule
   * inventory could not be obtained, which yields `cannot-determine` /
   * `no-rule-inventory` for every row rather than a confident `manual-add`.
   */
  readonly rules: readonly MembershipRule[] | null;
}

/**
 * Classify each access difference by the action that would close it. Pure — no
 * API calls, no logging, no I/O.
 *
 * @returns One {@link AccessCause} per input membership, in input order.
 */
export function classifyAccessCauses(input: AccessCauseInput): AccessCause[] {
  const { onlyCompared, contextUser, rules, contextGroups } = input;
  // Built once for the whole batch: it is the same user's group list for every
  // membership, and rebuilding it per row would re-map it dozens of times.
  const groupContext = contextGroups ? groupContextOf(contextGroups) : undefined;
  return onlyCompared.map((membership) =>
    classifyOne(membership, contextUser, rules, groupContext),
  );
}

/**
 * ACTIVE rules that assign users into `groupId`, in inventory order.
 *
 * Same targeting test as `membershipAnalysis.classify`: an INACTIVE rule grants
 * nothing, so it can neither block a user nor explain a membership.
 */
function rulesTargeting(rules: readonly MembershipRule[], groupId: string): MembershipRule[] {
  return rules.filter((rule) => {
    if (rule.status !== 'ACTIVE') return false;
    const groupIds = rule.groupIds || rule.actions?.assignUserToGroups?.groupIds || [];
    return groupIds.includes(groupId);
  });
}

/**
 * What one targeting rule says about the context user. `grants` is the
 * contradictory case — the rule matches a user who is not in the group — and is
 * not an answer: no attribute fix closes a rule that already accepts them.
 */
type RuleAssessment =
  | { readonly kind: 'excluded'; readonly rule: MembershipRule }
  | {
      readonly kind: 'blocked';
      readonly rule: MembershipRule;
      readonly failingClauses: readonly LeafClauseNode[];
      /**
       * Whether **every** failing clause was a group-membership call. Decides a
       * group remedy over `blocked-by-attribute`: a rule that also fails a profile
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
    };

/**
 * Assess one targeting rule against the user who lacks the access.
 *
 * `blocked` is claimed only when the three-valued verdict for the **whole**
 * condition is `no-match` *and* at least one clause resolved to `false`. So
 * `a && b` with `a` failed and `b` unevaluable is `blocked` on `a` alone, while
 * `a || b` with the same rows is `unknown` — `b` may yet be true.
 */
function assessRule(
  rule: MembershipRule,
  contextUser: OktaUser,
  groupContext: RuleGroupContext | undefined,
): RuleAssessment {
  // The shared predicate, not a local read of `conditions.people.users.exclude`:
  // it reads both rule shapes (the raw `conditions` block and a formatted rule's
  // `excludedUserIds`/`excludedGroupIds` carriers) and both exclusion routes, and
  // a local read would miss the group route entirely.
  if (isUserExcluded(rule, contextUser.id, groupContext)) return { kind: 'excluded', rule };

  const expression = conditionExpressionOf(rule);
  if (expression.trim() === '') return { kind: 'unknown', rule, reason: 'no-condition' };

  // With the group list in hand, `isMemberOf*` clauses resolve instead of
  // reporting `needs-group-context`.
  const { tree, summary } = explainRuleExpression(expression, contextUser, {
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
  };
}

/**
 * The failing leaves of one rule's explanation tree — the atomic clauses that
 * resolved to `false` and are the reason the whole condition did.
 *
 * Descends only into subtrees whose own verdict reads `fail`, so a leaf that
 * failed inside a sibling `OR` the outcome never needed is never collected.
 */
function collectFailingLeaves(node: ClauseTreeNode): readonly LeafClauseNode[] {
  if (node.node === 'leaf') return node.status === 'fail' ? [node] : [];
  if (node.verdict !== 'fail') return [];
  return node.children.flatMap(collectFailingLeaves);
}

/**
 * Group references from the failing clauses of one polarity, kept if `keep` says
 * so. A clause with no `groupRequirement` carries no group references either, so
 * it contributes nothing to any polarity.
 */
function groupsFromClauses(
  clauses: readonly LeafClauseNode[],
  requirement: ClauseGroupRequirement,
  keep: (reference: ClauseGroupReference) => boolean,
): readonly ClauseGroupReference[] {
  return clauses
    .filter((clause) => clause.groupRequirement === requirement)
    .flatMap((clause) => clause.groupReferences ?? [])
    .filter(keep);
}

/** An {@link AccessCause} shell for one membership, before the remedy is decided. */
function causeFor(membership: GroupMembership): Pick<AccessCause, 'groupId' | 'groupName'> {
  return { groupId: membership.group.id, groupName: membership.group.profile.name };
}

/** A cause with no clause evidence — every remedy decided from provenance alone. */
function plainCause(membership: GroupMembership, remedy: AccessRemedy): AccessCause {
  return { ...causeFor(membership), remedy, failingClauses: [] };
}

/** A `cannot-determine` cause — the only remedy that carries a reason. */
function undetermined(
  membership: GroupMembership,
  reason: UndeterminedReason,
  rule?: MembershipRule,
): AccessCause {
  return {
    ...causeFor(membership),
    remedy: 'cannot-determine',
    undeterminedReason: reason,
    ...(rule ? { ruleId: rule.id, ruleName: rule.name } : {}),
    failingClauses: [],
  };
}

/**
 * Classify one membership. **Provenance decides first** — how the compared user
 * holds the group is a fact on the membership, whereas what a rule would do to
 * the context user only matters once a rule is known to have granted the access.
 *
 * Order: app-mastered → no inventory → any deduction → proven manual add →
 * rule assessment (exclusion → block → undetermined).
 */
function classifyOne(
  membership: GroupMembership,
  contextUser: OktaUser,
  rules: readonly MembershipRule[] | null,
  groupContext: RuleGroupContext | undefined,
): AccessCause {
  // 1. An app masters this group's roster, so neither a rule fix nor a manual add
  //    is a remedy — true regardless of the rule inventory, hence checked first.
  if (membership.group.type === 'APP_GROUP') return plainCause(membership, 'app-managed');

  // 2. "We could not fetch the rules" is not "nobody was added by a rule".
  if (rules === null) return undetermined(membership, 'no-rule-inventory');

  const deduced = isDeducedAttribution(membership.attribution);

  // 3. Proven added-by-hand. Reproduce it by hand, whatever rules also target the
  //    group — a rule that did not grant their access is not the thing to copy.
  //    Gated on fact-grade evidence, never a deduction.
  if (!deduced && membership.membershipType === 'DIRECT') {
    return plainCause(membership, 'manual-add');
  }

  // 4. Otherwise a rule may be what grants it. Reached even on a deduced
  //    attribution: how the compared user came to hold the group says nothing
  //    about why this user is blocked.
  const targeting = rulesTargeting(rules, membership.group.id);
  if (targeting.length === 0) {
    // Nothing to assess. A deduction can support no confident answer; a
    // membership no supplied rule accounts for is simply unexplained — an
    // app-mastered group, a rule since deactivated, or a narrow inventory.
    return undetermined(membership, deduced ? 'ambiguous-attribution' : 'no-rule-inventory');
  }

  const assessments = targeting.map((rule) => assessRule(rule, contextUser, groupContext));

  // 2. An exclusion is the one cause that is stated outright in the rule rather
  //    than deduced from a profile, so it outranks everything below it.
  const excluded = assessments.find((a) => a.kind === 'excluded');
  if (excluded) {
    return {
      ...causeFor(membership),
      remedy: 'excluded-by-rule',
      ...ruleRef(excluded.rule),
      failingClauses: [],
    };
  }

  // 3. Every clause here resolved to `false` inside a rule whose whole-condition
  //    verdict was `no-match`. `ruleId` is named only when exactly one rule is
  //    implicated, so it is a fact rather than array order.
  const blocked = assessments.filter((a) => a.kind === 'blocked');
  if (blocked.length > 0) {
    const requiredGroups = blocked.flatMap((b) => b.requiredGroups);
    const blockingGroups = blocked.flatMap((b) => b.blockingGroups);
    // A group remedy applies only when nothing else failed; if a profile clause
    // failed too, the profile still needs fixing and the groups ride along as
    // evidence. Leaving outranks joining.
    const onlyGroups = blocked.every((b) => b.onlyGroupClausesFailed);
    const groupRemedy: AccessRemedy =
      blockingGroups.length > 0 ? 'blocked-by-group-membership' : 'needs-group-membership';
    return {
      ...causeFor(membership),
      remedy: onlyGroups ? groupRemedy : 'blocked-by-attribute',
      ...(blocked.length === 1 ? ruleRef(blocked[0].rule) : {}),
      failingClauses: blocked.flatMap((b) => b.failingClauses),
      requiredGroups,
      blockingGroups,
    };
  }

  // 4. Rules feed this group but none of them could be resolved for this user.
  const unknown = assessments.filter((a) => a.kind === 'unknown');
  if (unknown.length > 0) {
    const reason =
      unknown.find((u) => u.reason === 'needs-group-context')?.reason ?? unknown[0].reason;
    return undetermined(membership, reason, unknown.length === 1 ? unknown[0].rule : undefined);
  }

  // 5. Every targeting rule accepts the context user, yet they are not in the
  //    group: Okta and this evaluation disagree (a rule not yet applied, stale
  //    membership data, an exclusion invisible on a cache-served rule). No
  //    attribute can be named as the fix.
  return undetermined(membership, 'unevaluable-clause');
}

/** The rule identity fields, for a cause that hinges on exactly one rule. */
function ruleRef(rule: MembershipRule): Pick<AccessCause, 'ruleId' | 'ruleName'> {
  return { ruleId: rule.id, ruleName: rule.name };
}

/**
 * Group classified causes by remedy, preserving input order within each group.
 * `cannot-determine` is its own group and is never merged into another.
 *
 * @returns One entry per remedy that has at least one cause, in {@link AccessRemedy} order.
 */
export function groupCausesByRemedy(
  causes: readonly AccessCause[],
): { remedy: AccessRemedy; causes: AccessCause[] }[] {
  const order: AccessRemedy[] = [
    'blocked-by-attribute',
    'needs-group-membership',
    'blocked-by-group-membership',
    'excluded-by-rule',
    'manual-add',
    'app-managed',
    'cannot-determine',
  ];
  return order
    .map((remedy) => ({ remedy, causes: causes.filter((c) => c.remedy === remedy) }))
    .filter((entry) => entry.causes.length > 0);
}
