/**
 * @module shared/membership/blastRadius
 * @description **What does this profile edit do to this user's group access?**
 *
 * A pure, synchronous, zero-API-call engine. It takes the user as Okta holds
 * them, a proposed patch, their complete membership list and the org's rule
 * inventory, and returns a {@link BlastRadiusReport}: the groups the edit adds
 * or removes, the rules whose verdict moves, and — with equal
 * standing — everything it declined to predict and why.
 *
 * This module never logs, and must not gain a logger import: every string it
 * touches is untrusted tenant data or PII. The report carries reason codes
 * (`WithheldReason`, `RuleUnevaluableReason`), not sentences — those live in
 * `shared/rules/unevaluableReasonText`.
 *
 * An addition needs a rule to start matching and the user not to already hold
 * the group; a **removal** must clear seven gates ({@link removalEffect}), so that
 * "we could not evaluate that other rule" is never read as "that other rule does
 * not hold them".
 *
 * Second-order effects are reported, not resolved. The engine makes a single
 * pass and then scans ({@link cascadeScan}) for rules whose condition *reads* an
 * affected group, with the direction taken from the clause's own
 * `member`/`non-member` sense. It does not iterate to a fixed point: `isMemberOf*`
 * is two-valued over the list it is given, so each extra round would compound the
 * previous round's error. No cascade rule is claimed to fire, and because the scan
 * under-reports, a surface may render what a cascade holds but never its absence
 * — including as a count.
 *
 * Exclusion lists are consulted ({@link isUserExcluded}, both rule shapes): a
 * rule that names this user — or a group they are in — never placed them, so its
 * verdict moving predicts nothing about them (D-126).
 *
 * Two known gaps behind a prediction remain, both open product questions rather
 * than engine bugs: `ruleEvaluator` reimplements a documented subset of Okta EL,
 * not Okta EL; and rule application is asynchronous, so even a correct prediction
 * describes a state Okta has not reached yet.
 *
 * @see {@link module:shared/membership/ruleImpact} — the rule-centric mirror of the removal test.
 * @see {@link module:sidepanel/components/users/comparison/accessCause} — the "why does this user NOT have it" seam.
 * @see {@link module:sidepanel/components/users/membershipVerdict} — the single membership classifier reused here.
 */

import {
  tryEvaluateRuleExpressionDetailed,
  type RuleGroupContext,
  type RuleMatchResult,
} from '../ruleEvaluator';
import {
  explainRuleExpression,
  userAttributeNamesRead,
  type ClauseGroupReference,
  type ClauseGroupRequirement,
  type ClauseTreeNode,
  type LeafClauseNode,
} from '../rules/explainExpression';
import type { ClauseGroupMatch } from '../rules/clauseShape';
import { matchSafeRegex } from '../rules/safeRegex';
import { isUserExcluded } from '../utils/membershipAnalysis';
import { groupContextOf } from './groupContext';
import { conditionExpressionOf } from './ruleExpression';
import {
  isMembershipAttributionDeduced,
  membershipBucket,
} from '../../sidepanel/components/users/membershipVerdict';
import type { GroupMembership, MembershipRule, OktaUser } from '../types';
import type {
  BlastRadiusCounts,
  BlastRadiusInput,
  BlastRadiusReport,
  CascadeDirection,
  GroupCascade,
  GroupCascadeRule,
  GroupEffect,
  GroupEffectKind,
  RuleEffect,
  RuleTransition,
  WithheldReason,
} from './blastRadiusTypes';

/**
 * The groups a rule assigns matched users into, from either rule shape. Same
 * accessor as `accessCause.rulesTargeting` and `ruleImpact.toImpactRule`.
 */
function targetGroupIdsOf(rule: MembershipRule): readonly string[] {
  return rule.groupIds || rule.actions?.assignUserToGroups?.groupIds || [];
}

/**
 * The user as they would be after the draft lands.
 *
 * The cast is needed because `draft` is `Record<string, unknown>` while
 * `OktaUser['profile']` pins required strings; `ruleEvaluator` type-checks every
 * operand at evaluation time and answers `operand-type` rather than throwing. A
 * key present with `undefined` clears the attribute and reads the same as an
 * absent one — both resolve to `null` (ADR-0004).
 *
 * Exported so the Clause Ledger re-explains byte-identical input to what the
 * engine judged, and cannot contradict the badge above it.
 */
export function draftedUser(user: OktaUser, draft: Readonly<Record<string, unknown>>): OktaUser {
  return { ...user, profile: { ...user.profile, ...draft } as OktaUser['profile'] };
}

/**
 * Whether this draft could possibly move the rule's verdict: `true` unless the
 * expression's reads are exactly enumerable and disjoint from the drafted keys.
 *
 * The read set comes from the parsed AST, never from the regex scan behind
 * {@link RuleEffect.touchedAttributes}. An expression whose reads cannot be listed
 * (unparseable, or a computed key like `user[x]`) answers `true`.
 */
function draftCouldMove(expression: string, draftKeys: ReadonlySet<string>): boolean {
  const reads = userAttributeNamesRead(expression);
  if (reads === undefined) return true;
  for (const name of reads) if (draftKeys.has(name)) return true;
  return false;
}

/** `user.<name>` reads in an expression — a display aid only. See {@link RuleEffect.touchedAttributes}. */
const USER_ATTRIBUTE_PATTERN = /\buser\.([A-Za-z_$][A-Za-z0-9_$]*)/g;

/**
 * Which drafted attribute names this rule appears to read — approximate, and used
 * for display only. The engine never pre-filters rules on it, since a miss in the
 * derived `userAttributes` would drop a real effect.
 */
function touchedAttributesOf(
  rule: MembershipRule,
  expression: string,
  draftKeys: ReadonlySet<string>,
): readonly string[] {
  const named = new Set(rule.userAttributes ?? []);
  for (const match of expression.matchAll(USER_ATTRIBUTE_PATTERN)) named.add(match[1]);
  return [...named].filter((name) => draftKeys.has(name)).sort();
}

/**
 * The two verdicts, paired. `undetermined` absorbs an `unevaluable` on either
 * side and is checked first, so a half-known pair never becomes
 * `unchanged-no-match`.
 */
function transitionOf(
  before: RuleMatchResult,
  after: RuleMatchResult,
  movable: boolean,
): RuleTransition {
  if (before.outcome === 'unevaluable' || after.outcome === 'unevaluable') {
    // An unreadable rule the edit provably cannot reach is settled even though its
    // verdict is not — a claim about the edit, never about the rule.
    return movable ? 'undetermined' : 'unchanged-unevaluable';
  }
  if (before.outcome === after.outcome) {
    return before.outcome === 'match' ? 'unchanged-match' : 'unchanged-no-match';
  }
  return after.outcome === 'match' ? 'starts-matching' : 'stops-matching';
}

/** One rule, its report row, and the post-draft verdict the group pass re-reads. */
interface RuleEvaluation {
  readonly effect: RuleEffect;
  /** The post-draft verdict, kept so the blocking-rule test needs no re-evaluation. */
  readonly after: RuleMatchResult;
  readonly targetGroupIds: readonly string[];
  /**
   * Whether this rule's exclusion lists name the user, by either route. Computed
   * once here because the source `MembershipRule` does not survive into the group
   * pass, and it is a fact about the rule, not about the draft.
   */
  readonly excludesUser: boolean;
}

/**
 * Evaluate one rule twice against the **same** group context — the pre-draft
 * membership list on both sides, since a profile patch does not move the user
 * between groups and feeding a prediction back in would iterate.
 */
function evaluateRule(
  rule: MembershipRule,
  user: OktaUser,
  drafted: OktaUser,
  context: RuleGroupContext,
  groupNames: ReadonlyMap<string, string>,
  draftKeys: ReadonlySet<string>,
): RuleEvaluation {
  const expression = conditionExpressionOf(rule);
  const before = tryEvaluateRuleExpressionDetailed(expression, user, context);
  const after = tryEvaluateRuleExpressionDetailed(expression, drafted, context);
  const targetGroupIds = targetGroupIdsOf(rule);

  return {
    after,
    targetGroupIds,
    // The shared predicate, which reads both rule shapes and both exclusion
    // routes — never a local read of `conditions.people`.
    excludesUser: isUserExcluded(rule, user.id, context),
    effect: {
      ruleId: rule.id,
      ruleName: rule.name,
      expression,
      transition: transitionOf(before, after, draftCouldMove(expression, draftKeys)),
      ...(before.outcome === 'unevaluable' ? { beforeReason: before.reasonCode } : {}),
      ...(after.outcome === 'unevaluable' ? { afterReason: after.reasonCode } : {}),
      targetGroupIds,
      targetGroupNames: targetGroupIds.map((id) => groupNames.get(id) ?? id),
      touchedAttributes: touchedAttributesOf(rule, expression, draftKeys),
      active: rule.status === 'ACTIVE',
      status: rule.status,
    },
  };
}

/** Everything both group decisions read, gathered once. */
interface GroupPassContext {
  readonly evaluations: readonly RuleEvaluation[];
  readonly membershipByGroupId: ReadonlyMap<string, GroupMembership>;
  readonly groupNames: ReadonlyMap<string, string>;
}

/** The fields every {@link GroupEffect} carries, whatever the verdict. */
function baseEffect(
  groupId: string,
  candidates: readonly RuleEvaluation[],
  context: GroupPassContext,
): Omit<GroupEffect, 'kind'> {
  const held = context.membershipByGroupId.get(groupId);
  return {
    groupId,
    groupName: held?.group.profile.name ?? context.groupNames.get(groupId) ?? groupId,
    contributingRuleIds: candidates.map((candidate) => candidate.effect.ruleId),
    // Two or more implicated rules would make `ruleId` an artefact of inventory
    // order, so it is left absent.
    ...(candidates.length === 1
      ? { ruleId: candidates[0].effect.ruleId, ruleName: candidates[0].effect.ruleName }
      : {}),
    ...(held ? { currentBucket: membershipBucket(held) } : {}),
    currentlyHeld: held !== undefined,
  };
}

/** A withheld verdict — `not-predicted` always names why. */
function withheld(
  groupId: string,
  candidates: readonly RuleEvaluation[],
  context: GroupPassContext,
  withheldReason: WithheldReason,
  blockingRuleName?: string,
): GroupEffect {
  return {
    ...baseEffect(groupId, candidates, context),
    kind: 'not-predicted',
    withheldReason,
    ...(blockingRuleName === undefined ? {} : { blockingRuleName }),
  };
}

/** A predicted verdict, attributed to the rules that actually drive it. */
function predicted(
  groupId: string,
  candidates: readonly RuleEvaluation[],
  context: GroupPassContext,
  kind: Extract<GroupEffectKind, 'added' | 'removed'>,
): GroupEffect {
  return { ...baseEffect(groupId, candidates, context), kind };
}

/**
 * What a set of `starts-matching` rules does to one group the rules target.
 *
 * 1. The user already holds the group → nothing is emitted (checked first: it is
 *    a fact, while `rule-inactive` is a hedge).
 * 2. No ACTIVE rule among the candidates → `rule-inactive`.
 * 3. Every remaining candidate excludes the user → `rule-excludes-user`. A rule
 *    that names them (or a group they are in) never places them, so its starting
 *    to match is not a gain; the engine withholds rather than asserting the
 *    opposite, since "Okta would place them elsewhere" is not a claim this makes.
 * 4. Otherwise → `added`, attributed to the candidates that can actually place them.
 *
 * There is no `app-mastered-group` gate here, and it is a known gap: a group's
 * `type` reaches this module only on a `GroupMembership`, so for an unheld group
 * it is unknown. The removal path enforces it fully.
 */
function additionEffect(
  groupId: string,
  candidates: readonly RuleEvaluation[],
  context: GroupPassContext,
): GroupEffect | undefined {
  if (context.membershipByGroupId.has(groupId)) return undefined;

  const active = candidates.filter((candidate) => candidate.effect.active);
  if (active.length === 0) return withheld(groupId, candidates, context, 'rule-inactive');

  const placing = active.filter((candidate) => !candidate.excludesUser);
  if (placing.length === 0) return withheld(groupId, active, context, 'rule-excludes-user');

  return predicted(groupId, placing, context, 'added');
}

/**
 * What a set of `stops-matching` rules does to one group the user holds — the
 * user-centric mirror of `ruleImpact.classifyGroupImpact`.
 *
 * `removed` requires all seven gates to clear, and each failure names its own
 * reason rather than falling through to a quiet "no change":
 *
 * 1. The user does not hold the group → nothing is emitted.
 * 2. No ACTIVE rule among the candidates → `rule-inactive`.
 * 3. Every remaining candidate excludes the user → `rule-excludes-user`; a rule
 *    that never placed them cannot take the membership away by ceasing to match.
 * 4. `APP_GROUP` → `app-mastered-group`; the application owns the roster.
 * 5. `membershipBucket(m) !== 'rule'` → `membership-not-credited-to-rule`.
 * 6. `isMembershipAttributionDeduced(m)` → `membership-attribution-deduced`. Past
 *    gate 5 the membership is rule-bucketed, but `inferred`/`ambiguous` mean the
 *    rule was worked out rather than established, and a deduced cause cannot
 *    carry an asserted consequence. This gate asks the classifier a structural
 *    question and must keep doing so — never a badge label.
 * 7. Another ACTIVE rule targeting the group still matches the drafted user →
 *    `another-active-rule-still-matches`, naming it; or one is **unevaluable**
 *    against the drafted user → `rule-unevaluable-after`, since not knowing a
 *    rule fails to hold them is not the same as knowing it does not.
 *
 * Gates 5 and 6 go through `membershipVerdict`'s classifier rather than re-reading
 * `membershipType`/`attribution`/`provenance`, so this engine cannot predict a
 * removal for a membership the Groups pane displays as `Direct`.
 *
 * The blocker scan at gate 7 deliberately does **not** filter excluding rules out:
 * an excluding-but-matching rule counted as a blocker only ever withholds a
 * removal, and withholding is the safe direction — dropping it would turn a
 * withhold into an asserted loss, which is the opposite of what D-126 is about.
 */
function removalEffect(
  groupId: string,
  candidates: readonly RuleEvaluation[],
  context: GroupPassContext,
): GroupEffect | undefined {
  const held = context.membershipByGroupId.get(groupId);
  if (!held) return undefined;

  const active = candidates.filter((candidate) => candidate.effect.active);
  if (active.length === 0) return withheld(groupId, candidates, context, 'rule-inactive');

  const decline = (reason: WithheldReason, blockingRuleName?: string): GroupEffect =>
    withheld(groupId, active, context, reason, blockingRuleName);

  // A rule that excludes this user never placed them, so its ceasing to match
  // cannot be what takes the membership away.
  const placing = active.filter((candidate) => !candidate.excludesUser);
  if (placing.length === 0) return decline('rule-excludes-user');

  if (held.group.type === 'APP_GROUP') return decline('app-mastered-group');
  if (membershipBucket(held) !== 'rule') return decline('membership-not-credited-to-rule');
  if (isMembershipAttributionDeduced(held)) return decline('membership-attribution-deduced');

  const stopping = new Set(placing.map((candidate) => candidate.effect.ruleId));
  const others = context.evaluations.filter(
    (evaluation) =>
      evaluation.effect.active &&
      !stopping.has(evaluation.effect.ruleId) &&
      evaluation.targetGroupIds.includes(groupId),
  );

  const blocker = others.find((evaluation) => evaluation.after.outcome === 'match');
  if (blocker) {
    return decline('another-active-rule-still-matches', blocker.effect.ruleName);
  }
  if (others.some((evaluation) => evaluation.after.outcome === 'unevaluable')) {
    return decline('rule-unevaluable-after');
  }

  return predicted(groupId, placing, context, 'removed');
}

/**
 * The affected groups, as the `isMemberOf*` arguments would have to name them.
 * {@link AffectedGroup.kind} is load-bearing: the cascade direction is the XOR of
 * it and the reading clause's `member`/`non-member` sense.
 */
interface AffectedGroup {
  readonly id: string;
  readonly name: string;
  /** Whether this edit adds the group or takes it away. Never `not-predicted`. */
  readonly kind: 'added' | 'removed';
}

/**
 * Whether one `isMemberOf*` argument names an affected group. Name comparisons are
 * case-sensitive: two groups differing only in case are two different groups.
 *
 * `nameRegex` runs the tenant pattern through the linear-time engine (ADR-0002),
 * never a `RegExp`. A decline reads as "does not name this group", which
 * under-reports a possible cascade rather than inventing one.
 */
function referenceNames(reference: ClauseGroupReference, group: AffectedGroup): boolean {
  switch (reference.match) {
    case 'id':
      return group.id === reference.value;
    case 'name':
      return group.name === reference.value;
    case 'nameStartsWith':
      return group.name.startsWith(reference.value);
    case 'nameContains':
      return group.name.includes(reference.value);
    case 'nameRegex': {
      const result = matchSafeRegex(reference.value, group.name);
      return result.kind === 'match' && result.matched;
    }
  }
}

/**
 * Every leaf anywhere in one rule's explanation that names groups, in source order.
 *
 * Walks the whole clause tree, since a membership call nested inside an `||` is
 * invisible to a flat top-level projection. Collects leaves rather than bare
 * references because `groupRequirement` lives on the leaf and is what separates
 * "this rule wants the group" from "this rule excludes it".
 */
function membershipLeavesUnder(node: ClauseTreeNode): readonly LeafClauseNode[] {
  if (node.node === 'leaf') return node.groupReferences?.length ? [node] : [];
  return node.children.flatMap(membershipLeavesUnder);
}

/**
 * Which way this edit turns one clause's test of one affected group: a clause
 * wanting membership of a group the edit grants, and one wanting non-membership of
 * a group the edit takes away, both move toward being satisfied.
 *
 * A leaf carrying references always carries a requirement, so the `undefined` arm
 * is unreachable in practice and answers `undetermined` rather than guessing.
 *
 * No correction for negation nesting is needed: a directly negated call folds into
 * the leaf's own `non-member`, and a negated connective yields no references.
 */
function directionOf(
  kind: AffectedGroup['kind'],
  requirement: ClauseGroupRequirement | undefined,
): CascadeDirection {
  if (!requirement) return 'undetermined';
  return (kind === 'added') === (requirement === 'member') ? 'toward-match' : 'away-from-match';
}

/** Transitions worth scanning: a rule already moving is reported on its own row. */
const SECOND_ORDER_TRANSITIONS: ReadonlySet<RuleTransition> = new Set<RuleTransition>([
  'unchanged-match',
  'unchanged-no-match',
  'undetermined',
  // Out of the edit's reach, but its condition can still name a group this edit moves.
  'unchanged-unevaluable',
]);

/**
 * The one-hop cascade: per affected group, the rules whose condition reads it.
 * Single pass — this names structure and resolves nothing.
 *
 * Three exclusions: a rule already moving has its own report row
 * ({@link SECOND_ORDER_TRANSITIONS}); an inactive rule places nobody; and a group
 * we declined to predict never reaches here.
 *
 * Two blind spots under-report rather than invent: a negated **connective**
 * (`!(isMemberOfGroup("…") || …)`) carries no structured group references, and
 * neither does an `isMemberOfGroupNameRegex` pattern the linear-time engine
 * declines (ADR-0002). Both are why {@link BlastRadiusReport.cascades} may be
 * rendered only as what it holds, never as an absence.
 *
 * @param evaluations - Every rule's report row.
 * @param affected - The groups predicted to be added or removed, with their kind.
 * @param drafted - The post-draft user, so the clause rows describe the state the cascade would start from.
 * @param context - The user's group list, for `isMemberOf*`.
 * @returns One entry per affected group that any rule reads, in `affected` order.
 */
function cascadeScan(
  evaluations: readonly RuleEvaluation[],
  affected: readonly AffectedGroup[],
  drafted: OktaUser,
  context: RuleGroupContext,
): GroupCascade[] {
  if (affected.length === 0) return [];

  // groupId -> ruleId -> what we know so far about that pair.
  const found = new Map<
    string,
    Map<string, { direction: CascadeDirection; matchedBy: ClauseGroupMatch }>
  >();

  for (const evaluation of evaluations) {
    if (!SECOND_ORDER_TRANSITIONS.has(evaluation.effect.transition)) continue;
    if (!evaluation.effect.active) continue;

    const { tree } = explainRuleExpression(evaluation.effect.expression, drafted, {
      groups: context,
    });

    for (const leaf of membershipLeavesUnder(tree)) {
      for (const reference of leaf.groupReferences ?? []) {
        for (const group of affected) {
          if (!referenceNames(reference, group)) continue;

          const direction = directionOf(group.kind, leaf.groupRequirement);
          let perRule = found.get(group.id);
          if (!perRule) {
            perRule = new Map();
            found.set(group.id, perRule);
          }
          const existing = perRule.get(evaluation.effect.ruleId);
          if (!existing) {
            perRule.set(evaluation.effect.ruleId, { direction, matchedBy: reference.match });
            continue;
          }
          // Absorbing, as `transitionOf` treats a half-known pair: one rule
          // reading the group both ways has no single direction.
          if (existing.direction !== direction) {
            perRule.set(evaluation.effect.ruleId, {
              direction: 'undetermined',
              matchedBy: existing.matchedBy,
            });
          }
        }
      }
    }
  }

  // Built once: scanning `evaluations` inside the comparator would be quadratic.
  const ruleNames = new Map(
    evaluations.map((evaluation) => [evaluation.effect.ruleId, evaluation.effect.ruleName]),
  );

  // `affected` is already in report order, so iterating it keeps the cascades
  // aligned with the group rows they belong to.
  const cascades: GroupCascade[] = [];
  for (const group of affected) {
    const perRule = found.get(group.id);
    if (!perRule || perRule.size === 0) continue;

    const rules: GroupCascadeRule[] = [...perRule.entries()]
      .map(([ruleId, pair]) => ({ ruleId, ...pair }))
      .sort((a, b) =>
        // Rank is meaningless inside one cascade, so a constant keeps
        // `compareRanked`'s name-then-id tie-break, which makes the order total.
        compareRanked(
          { rank: 0, name: ruleNames.get(a.ruleId) ?? '', id: a.ruleId },
          { rank: 0, name: ruleNames.get(b.ruleId) ?? '', id: b.ruleId },
        ),
      );
    cascades.push({ groupId: group.id, rules });
  }
  return cascades;
}

/** Report order for {@link BlastRadiusReport.groups}: what changed, then what we declined to call. */
const KIND_ORDER: Record<GroupEffectKind, number> = {
  added: 0,
  removed: 1,
  'not-predicted': 2,
};

/** Report order for {@link BlastRadiusReport.rules}: what moved, what we could not tell, then the rest. */
const TRANSITION_ORDER: Record<RuleTransition, number> = {
  'starts-matching': 0,
  'stops-matching': 1,
  undetermined: 2,
  'unchanged-match': 3,
  'unchanged-no-match': 4,
  // Last: out of this edit's reach, so the least of the "no change" rows.
  'unchanged-unevaluable': 5,
};

/** A sortable position: coarse rank first, then the human-facing label. */
interface Ranked {
  readonly rank: number;
  readonly name: string;
  readonly id: string;
}

/**
 * Rank, then name, then id. The id tie-break makes the order total, since two
 * entries may share a display name.
 */
function compareRanked(a: Ranked, b: Ranked): number {
  return a.rank - b.rank || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/** All-zero tallies, for the two statuses that report nothing. */
const NO_COUNTS: BlastRadiusCounts = {
  added: 0,
  removed: 0,
  notPredicted: 0,
  starts: 0,
  stops: 0,
  undetermined: 0,
};

/** A report that states nothing — the shape both non-`computed` statuses take. */
function emptyReport(status: 'not-computed' | 'unavailable'): BlastRadiusReport {
  return {
    status,
    groups: [],
    rules: [],
    counts: NO_COUNTS,
    cascades: [],
  };
}

/** Append `value` to the list at `key`, creating it on first use. */
function push<T>(index: Map<string, T[]>, key: string, value: T): void {
  const existing = index.get(key);
  if (existing) existing.push(value);
  else index.set(key, [value]);
}

/**
 * Predict what a profile edit does to one user's group access.
 *
 * Pure and synchronous: no API calls, no storage, no logging, no code execution.
 * Every rule in the inventory is evaluated twice — against the user and against
 * the user with the draft applied — using the same group context both times. The
 * inventory is never pre-filtered on `userAttributes`, which is derived and used
 * for `touchedAttributes` labelling only.
 *
 * @param input - See {@link BlastRadiusInput}. `memberships` must be the user's
 *   complete list, or every `isMemberOf*` clause becomes a confident false.
 * @returns A {@link BlastRadiusReport}. Under `not-computed` / `unavailable`
 *   every array is empty; only `computed` may be read as a finding. Every string
 *   in it is untrusted tenant data or PII: render escaped, escape for CSV, never
 *   log.
 *
 * @example
 * ```ts
 * const report = analyzeBlastRadius({
 *   user,
 *   draft: { department: 'Sales' },
 *   memberships,
 *   rules: ruleInventory,
 *   groupNames: await loadCachedGroupNames(),
 * });
 * report.counts.removed; // groups this edit takes away
 * report.groups.filter((g) => g.kind === 'not-predicted'); // and what we would not call
 * ```
 */
export function analyzeBlastRadius(input: BlastRadiusInput): BlastRadiusReport {
  // "Not yet" is not a finding, and "we tried and failed" is not "nothing to report".
  if (input.rules.status === 'unresolved') return emptyReport('not-computed');
  if (input.rules.status === 'unavailable') return emptyReport('unavailable');

  const groupContext = groupContextOf(input.memberships);
  const drafted = draftedUser(input.user, input.draft);
  const draftKeys = new Set(Object.keys(input.draft));

  const evaluations = input.rules.rules.map((rule) =>
    evaluateRule(rule, input.user, drafted, groupContext, input.groupNames, draftKeys),
  );

  const membershipByGroupId = new Map<string, GroupMembership>();
  for (const membership of input.memberships) {
    // First wins: a duplicated group id is Okta repeating itself, not two memberships.
    if (!membershipByGroupId.has(membership.group.id)) {
      membershipByGroupId.set(membership.group.id, membership);
    }
  }

  const context: GroupPassContext = {
    evaluations,
    membershipByGroupId,
    groupNames: input.groupNames,
  };

  // Gathered per group before any verdict, so a group fed by two rules is decided once.
  const additions = new Map<string, RuleEvaluation[]>();
  const removals = new Map<string, RuleEvaluation[]>();
  for (const evaluation of evaluations) {
    const index =
      evaluation.effect.transition === 'starts-matching'
        ? additions
        : evaluation.effect.transition === 'stops-matching'
          ? removals
          : undefined;
    if (!index) continue;
    for (const groupId of evaluation.targetGroupIds) push(index, groupId, evaluation);
  }

  const groups: GroupEffect[] = [];
  for (const [groupId, candidates] of additions) {
    const effect = additionEffect(groupId, candidates, context);
    if (effect) groups.push(effect);
  }
  for (const [groupId, candidates] of removals) {
    const effect = removalEffect(groupId, candidates, context);
    if (effect) groups.push(effect);
  }
  // An addition and a removal can never both survive for the same group — one
  // requires the user to hold it and the other requires them not to.

  const groupRank = (group: GroupEffect): Ranked => ({
    rank: KIND_ORDER[group.kind],
    name: group.groupName,
    id: group.groupId,
  });
  groups.sort((a, b) => compareRanked(groupRank(a), groupRank(b)));

  const ruleRank = (rule: RuleEffect): Ranked => ({
    rank: TRANSITION_ORDER[rule.transition],
    name: rule.ruleName,
    id: rule.ruleId,
  });
  const rules = evaluations
    .map((evaluation) => evaluation.effect)
    .sort((a, b) => compareRanked(ruleRank(a), ruleRank(b)));

  const affected: AffectedGroup[] = groups
    .filter(
      (group): group is GroupEffect & { kind: 'added' | 'removed' } =>
        group.kind !== 'not-predicted',
    )
    .map((group) => ({ id: group.groupId, name: group.groupName, kind: group.kind }));
  const cascades = cascadeScan(evaluations, affected, drafted, groupContext);

  const countKind = (kind: GroupEffectKind): number =>
    groups.filter((group) => group.kind === kind).length;
  const countTransition = (transition: RuleTransition): number =>
    rules.filter((rule) => rule.transition === transition).length;

  return {
    status: 'computed',
    groups,
    rules,
    counts: {
      added: countKind('added'),
      removed: countKind('removed'),
      notPredicted: countKind('not-predicted'),
      starts: countTransition('starts-matching'),
      stops: countTransition('stops-matching'),
      undetermined: countTransition('undetermined'),
    },
    cascades,
  };
}
