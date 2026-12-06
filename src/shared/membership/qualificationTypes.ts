/**
 * @module shared/membership/qualificationTypes
 * @description The types of a qualification check, "does this user qualify for this rule or
 * this group?", as typed unions a surface gates on.
 *
 * @remarks
 * - Nothing here is a sentence. Copy lives in the components.
 * - A qualification verdict is never rendered from a {@link RuleMatchResult} alone. The rule's
 *   status, its exclusion list and the user's existing memberships are facts the expression
 *   cannot carry, so they ride beside the condition verdict rather than being folded into it.
 * - Behaviour-free, like `blastRadiusTypes`, and imports no logger.
 *
 * @see docs/claims.md
 */

import type { ClauseGroupReference, LeafClauseNode } from '../rules/explainExpression';
import type { RuleMatchResult } from '../ruleEvaluator';
import type { GroupRuleStatus } from '../types';
import type { ExclusionRoute } from '../utils/membershipAnalysis';

/** One target group of a rule, and whether the subject already holds it. */
export interface TargetGroupFact {
  readonly groupId: string;
  /** From the names the caller supplied; absent when nothing named it. Untrusted. */
  readonly groupName?: string;
  /** Held today: read from the subject's **complete** group list. */
  readonly member: boolean;
  /**
   * The producer's verdict that no group in the org has this id
   * (`FormattedRule.missingGroupIds`). Absent when the producer did not ask.
   */
  readonly missing?: boolean;
}

/** How the subject's memberships relate to the rule's targets. */
export type TargetCoverage = 'no-targets' | 'none' | 'some' | 'all';

/**
 * The headline of a rule × user check.
 *
 * Precedence: `excluded` → `undetermined` → `does-not-match` → (`grants` if
 * the rule is ACTIVE, else `inactive-would-match`). Exclusion is stated on the
 * rule itself, so it outranks a verdict deduced from a profile.
 */
export type RuleUserHeadline =
  /** ACTIVE, not excluded, condition `match`: the rule places them. */
  | 'grants'
  /** Not ACTIVE (`INVALID` included), not excluded, condition `match`: places nobody today. */
  | 'inactive-would-match'
  /** Not excluded, condition `no-match`. `active` says whether that matters today. */
  | 'does-not-match'
  /** Named on the rule's exclusion list, or in a group it excludes; the condition is still reported as evidence. */
  | 'excluded'
  /** Not excluded, and the condition is `unevaluable` or absent. Never rounded to `does-not-match`. */
  | 'undetermined';

/** Why an `undetermined` headline was reached. The evaluator's own code is on `condition`. */
export type QualificationUndeterminedReason = 'unevaluable-clause' | 'no-condition';

/** Everything the panel may say about one rule and one user. */
export interface RuleUserVerdict {
  readonly ruleId: string;
  /** Untrusted tenant text. */
  readonly ruleName: string;
  readonly status: GroupRuleStatus;
  /** `status === 'ACTIVE'`. */
  readonly active: boolean;
  /** The condition expression evaluated; `''` when the rule carries none. Untrusted. */
  readonly expression: string;
  /** Always answerable here: the engine requires a complete group list. */
  readonly exclusion: ExclusionRoute;
  /** The three-valued condition verdict, never rounded. */
  readonly condition: RuleMatchResult;
  readonly headline: RuleUserHeadline;
  /** Present exactly when `headline === 'does-not-match'`. */
  readonly failure?: {
    readonly failingClauses: readonly LeafClauseNode[];
    readonly onlyGroupClausesFailed: boolean;
    readonly requiredGroups: readonly ClauseGroupReference[];
    readonly blockingGroups: readonly ClauseGroupReference[];
  };
  /** Present exactly when `headline === 'undetermined'`. */
  readonly undeterminedReason?: QualificationUndeterminedReason;
  readonly targets: readonly TargetGroupFact[];
  readonly coverage: TargetCoverage;
}

/**
 * Everything the panel may say about one group and one user, from every rule
 * that feeds the group. Provenance first: an app-managed roster and an
 * existing membership are answers whatever the rules say.
 */
export type GroupUserVerdict =
  /** The subject already holds the group. Rules still assessed, as evidence. */
  | { readonly kind: 'already-member'; readonly rules: readonly RuleUserVerdict[] }
  /** An `APP_GROUP` roster is managed by its application; no rule places anyone. */
  | { readonly kind: 'app-managed' }
  /** The feeding-rule list could not be obtained, so nothing can be concluded. */
  | { readonly kind: 'inventory-unavailable' }
  /** The list was obtained and no rule assigns into this group. */
  | { readonly kind: 'no-feeding-rule' }
  /** At least one ACTIVE feeding rule grants; Okta applies rules asynchronously. */
  | {
      readonly kind: 'would-be-added';
      readonly grantingRuleIds: readonly string[];
      readonly rules: readonly RuleUserVerdict[];
    }
  /** Every feeding rule is excluded, does-not-match, or inactive. */
  | { readonly kind: 'not-qualified'; readonly rules: readonly RuleUserVerdict[] }
  /** No rule grants, and at least one could not be determined. */
  | { readonly kind: 'undetermined'; readonly rules: readonly RuleUserVerdict[] };
