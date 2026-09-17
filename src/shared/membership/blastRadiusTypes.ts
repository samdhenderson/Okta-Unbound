/**
 * @module shared/membership/blastRadiusTypes
 * @description The vocabulary of the blast-radius report — "if I change these
 * profile attributes, what happens to this user's group access?"
 *
 * Behaviour-free, so a surface can render a report or a hook can hold one in
 * state without importing the evaluator behind it. `not-predicted` is a peer of
 * `added`/`removed`, never a quieter "no": it always carries a
 * {@link WithheldReason}.
 *
 * Rule names, condition expressions, group names and drafted attribute values
 * are untrusted tenant data — render escaped, `escapeCSV` on export, never log.
 * Only the reason codes and enum members are safe to log.
 *
 * @see {@link module:shared/membership/blastRadius} — the engine that produces these.
 * @see {@link module:shared/rules/unevaluableReasonText} — reason code → sentence, for the UI.
 */

import type { RuleUnevaluableReason } from '../ruleEvaluator';
import type { ClauseGroupMatch } from '../rules/explainExpression';
import type { GroupMembership, GroupRuleStatus, MembershipRule, OktaUser } from '../types';
import type { MembershipBucket } from '../../sidepanel/components/users/membershipVerdict';

/**
 * What is known about the org's group-rule inventory.
 *
 * Structurally identical to `sidepanel/hooks/useUserMemberships`'s type of the
 * same name, and not imported from it because `shared/` may not depend on the
 * side panel; `blastRadius.test.ts` pins the two-way assignability.
 *
 * Three answers that must never collapse into two: `unresolved` (no attempt has
 * completed — report nothing), `available` (obtained; `rules` may be empty), and
 * `unavailable` (an attempt failed — itself a reportable finding).
 */
export type RuleInventoryState =
  | { readonly status: 'unresolved' }
  | { readonly status: 'available'; readonly rules: readonly MembershipRule[] }
  | { readonly status: 'unavailable' };

/** Input for `analyzeBlastRadius`. Pure data — the engine performs no I/O. */
export interface BlastRadiusInput {
  /** The user as Okta currently holds them, before the edit. */
  readonly user: OktaUser;
  /**
   * Proposed patch, attribute name → raw value, merged over `user.profile`.
   *
   * A key present with `undefined` means "clear it", and evaluates the same way
   * an absent attribute does. **PII** — never log.
   */
  readonly draft: Readonly<Record<string, unknown>>;
  /**
   * The user's **COMPLETE** membership list. It becomes the `RuleGroupContext`
   * every `isMemberOf*` clause is answered from, and that answer is two-valued
   * over the list it is given — so a subset turns every omitted group into a
   * fabricated confident `false`.
   */
  readonly memberships: readonly GroupMembership[];
  /** Three-state, never a bare array. See {@link RuleInventoryState}. */
  readonly rules: RuleInventoryState;
  /**
   * Group id → display name, from `loadCachedGroupNames()`. A miss falls back to
   * the id, so an incomplete map degrades the labels and nothing else.
   * **Untrusted** — render escaped, never log.
   */
  readonly groupNames: ReadonlyMap<string, string>;
}

/**
 * What the draft does to one rule's verdict about this user.
 *
 * `undetermined` means at least one of the two evaluations produced no answer, so
 * the pair cannot be compared; it absorbs an `unevaluable` on either side.
 *
 * `unchanged-unevaluable` means neither side could be evaluated **and** the
 * expression provably reads none of the drafted attributes — a claim about the
 * edit, never about the rule, and never roundable to `unchanged-no-match`. The
 * proof comes from the parsed AST (`rules/explainExpression`'s
 * `userAttributeNamesRead`), never from {@link RuleEffect.touchedAttributes},
 * which is allowed to miss.
 */
export type RuleTransition =
  | 'starts-matching'
  | 'stops-matching'
  | 'unchanged-match'
  | 'unchanged-no-match'
  | 'unchanged-unevaluable'
  | 'undetermined';

/** One rule, evaluated against the user before and after the draft. */
export interface RuleEffect {
  /** Okta rule id (`0pr…`). */
  readonly ruleId: string;
  /** Rule display name. **Untrusted** — render escaped, never log. */
  readonly ruleName: string;
  /**
   * The condition expression evaluated, from `conditionExpression` (or a raw
   * rule's `conditions.expression.value`) — **never** `FormattedRule.condition`,
   * which is a display string with `user.` stripped and does not parse.
   * **Untrusted** — render escaped, never log.
   */
  readonly expression: string;
  /** How the verdict moved. See {@link RuleTransition}. */
  readonly transition: RuleTransition;
  /**
   * Why the **pre-draft** evaluation gave up. Present whenever it did — under
   * `undetermined`, and also under `unchanged-unevaluable`, where the rule was
   * still not read and the row still says so.
   */
  readonly beforeReason?: RuleUnevaluableReason;
  /** Why the **post-draft** evaluation gave up. Present on the same terms as {@link beforeReason}. */
  readonly afterReason?: RuleUnevaluableReason;
  /** Groups this rule assigns matched users into. */
  readonly targetGroupIds: readonly string[];
  /**
   * The same groups, labelled from {@link BlastRadiusInput.groupNames}, index for
   * index with {@link targetGroupIds}; an unresolved id appears as itself.
   * **Untrusted.**
   */
  readonly targetGroupNames: readonly string[];
  /**
   * Which of the **drafted** attribute names this expression appears to read — a
   * display aid, approximate by construction and never load-bearing. It is the
   * union of the rule's derived `userAttributes` and a textual scan of the
   * expression, intersected with the draft's keys; the engine never pre-filters
   * rules on it, since a miss would drop a real effect.
   */
  readonly touchedAttributes: readonly string[];
  /** Whether the rule is `ACTIVE`. Neither `INACTIVE` nor `INVALID` places anybody. */
  readonly active: boolean;
  /**
   * The rule's {@link GroupRuleStatus} as Okta reported it, so a caller can
   * distinguish a deactivated rule from a broken one — a distinction
   * {@link active} collapses, since the engine's gates only need "does this rule
   * place anybody" (D-085). Optional for older fixtures; the engine always sets it.
   */
  readonly status?: GroupRuleStatus;
}

/**
 * What is predicted for one group. `not-predicted` is emitted only where
 * something *was* implicated and we declined to call it, and always names why in
 * {@link GroupEffect.withheldReason}.
 */
export type GroupEffectKind = 'added' | 'removed' | 'not-predicted';

/**
 * Why a prediction was withheld. Codes only — the sentences live in
 * `shared/rules/unevaluableReasonText` and the UI's own copy, so this module
 * ships no prose and nothing here is sensitive.
 *
 * - `rule-unevaluable-after` — another ACTIVE rule targeting the group could not
 *   be evaluated against the drafted user, so we do not know that it fails to
 *   hold them. Predicting removal here would turn an `unevaluable` into a "no".
 * - `another-active-rule-still-matches` — a different ACTIVE rule targeting the
 *   group matches the drafted user, so the membership survives. Named in
 *   {@link GroupEffect.blockingRuleName}.
 * - `membership-not-credited-to-rule` — the membership is not in the `rule`
 *   bucket at all (a manual add, an app-mastered group, or unresolved), so no
 *   rule's verdict changing can take it away.
 * - `membership-attribution-deduced` — the membership *is* rule-bucketed, but
 *   *which* rule feeds it was deduced (`inferred`, `ambiguous`) rather than
 *   established. A deduced cause cannot support an asserted consequence.
 * - `rule-inactive` — the only implicated rules are `INACTIVE`. They place
 *   nobody, so their verdict flipping changes nothing.
 * - `app-mastered-group` — an `APP_GROUP` roster is managed by its application.
 *   No group rule adds to it and none removes from it.
 * - `rule-excludes-user` — every implicated rule names this user, or a group they
 *   are in, in its exclusion list. Such a rule never placed them, so its verdict
 *   moving predicts neither a gain nor a loss for them (D-126).
 */
export type WithheldReason =
  | 'rule-unevaluable-after'
  | 'another-active-rule-still-matches'
  | 'membership-not-credited-to-rule'
  | 'membership-attribution-deduced'
  | 'rule-inactive'
  | 'app-mastered-group'
  | 'rule-excludes-user';

/**
 * Which way this edit turns the membership test a rule makes of an affected group.
 *
 * Structural, never a prediction: derived from the clause's `member`/`non-member`
 * sense against the group's `added`/`removed` kind, not from a second evaluation.
 * A `toward-match` rule has not been shown to match. `undetermined` means one rule
 * reads the group in both directions at once, and absorbs on merge.
 */
export type CascadeDirection = 'toward-match' | 'away-from-match' | 'undetermined';

/**
 * One rule that reads an affected group in its condition. Carries ids, not names —
 * join by {@link ruleId} against {@link BlastRadiusReport.rules}.
 */
export interface GroupCascadeRule {
  /** Okta rule id (`0pr…`), joinable against {@link BlastRadiusReport.rules}. */
  readonly ruleId: string;
  /** Which way this edit turns the rule's test of this group. See {@link CascadeDirection}. */
  readonly direction: CascadeDirection;
  /**
   * How the rule's condition named this group — a literal id or name, or one of
   * the three pattern forms. A compile-time union rather than the matched
   * literal, so surfacing "this link is a pattern match" costs no untrusted string.
   */
  readonly matchedBy: ClauseGroupMatch;
}

/**
 * The rules that read one group this edit is predicted to add or remove — one hop
 * only. Every entry is a fact about the rule inventory's structure; none is a
 * claim that the rule will fire.
 */
export interface GroupCascade {
  /** The affected group's Okta id (`00g…`), joinable against {@link BlastRadiusReport.groups}. */
  readonly groupId: string;
  /** The rules whose condition reads it, in a total order. Never empty. */
  readonly rules: readonly GroupCascadeRule[];
}

/** What the draft is predicted to do to one group's membership. */
export interface GroupEffect {
  /** Okta group id (`00g…`). */
  readonly groupId: string;
  /**
   * Group display name, or the id when {@link BlastRadiusInput.groupNames} has no
   * entry. **Untrusted** — render escaped, never log.
   */
  readonly groupName: string;
  /** Added, removed, or declined. See {@link GroupEffectKind}. */
  readonly kind: GroupEffectKind;
  /**
   * The rule this hinges on — set iff exactly one rule is implicated, so it is a
   * fact rather than array order. See {@link contributingRuleIds} otherwise.
   */
  readonly ruleId?: string;
  /** That rule's name. **Untrusted.** */
  readonly ruleName?: string;
  /**
   * Every rule whose transition implicated this group, in report order. For a
   * withheld effect these are the rules that *would* have driven it.
   */
  readonly contributingRuleIds: readonly string[];
  /** Present exactly when `kind` is `not-predicted`. See {@link WithheldReason}. */
  readonly withheldReason?: WithheldReason;
  /**
   * The rule that keeps the membership alive — set only for
   * `another-active-rule-still-matches`. **Untrusted.**
   */
  readonly blockingRuleName?: string;
  /**
   * How the membership is currently accounted for, from `membershipVerdict`.
   * Absent when the user does not hold the group.
   */
  readonly currentBucket?: MembershipBucket;
  /** Whether the user holds this group today. */
  readonly currentlyHeld: boolean;
}

/** Per-kind and per-transition tallies, so a summary line needs no re-scan. */
export interface BlastRadiusCounts {
  /** Groups with `kind: 'added'`. */
  readonly added: number;
  /** Groups with `kind: 'removed'`. */
  readonly removed: number;
  /** Groups with `kind: 'not-predicted'`. */
  readonly notPredicted: number;
  /** Rules with `transition: 'starts-matching'`. */
  readonly starts: number;
  /** Rules with `transition: 'stops-matching'`. */
  readonly stops: number;
  /**
   * Rules with `transition: 'undetermined'` — unreadable **and** within the edit's
   * reach. Excludes `unchanged-unevaluable`.
   */
  readonly undetermined: number;
}

/**
 * The whole answer for one draft. `status` gates the rest: only `computed` may be
 * read as a finding, and under the other two every array is empty and every count
 * is zero.
 */
export interface BlastRadiusReport {
  /**
   * `not-computed` — the rule inventory has not resolved yet; render as
   * "not computed", **never** as a finding. `unavailable` — the inventory could
   * not be obtained; that is itself reportable. `computed` — the arrays below
   * are meaningful.
   */
  readonly status: 'not-computed' | 'unavailable' | 'computed';
  /**
   * One entry per implicated group, ordered `added` → `removed` →
   * `not-predicted`, then by name, then by id. Groups nothing implicates are
   * absent entirely.
   */
  readonly groups: readonly GroupEffect[];
  /**
   * **Every** rule in the inventory, ordered `starts-matching` →
   * `stops-matching` → `undetermined` → `unchanged-match` →
   * `unchanged-no-match` → `unchanged-unevaluable`, then by name, then by id.
   * Unchanged rules are carried so a caller can show "and 40 rules are unaffected".
   */
  readonly rules: readonly RuleEffect[];
  /** Tallies over {@link groups} and {@link rules}. */
  readonly counts: BlastRadiusCounts;
  /**
   * The one-hop cascade: for each group this draft adds or removes, the rules
   * whose condition reads that group. Reported, not resolved — whether those
   * rules then fire is a second pass the engine does not make.
   *
   * Groups with no cascade are absent entirely, and the scan under-reports (a
   * negated connective and a declined regex pattern both yield no references), so
   * render what is present and never render its lack.
   */
  readonly cascades: readonly GroupCascade[];
}
