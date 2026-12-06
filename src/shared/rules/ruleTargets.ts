/**
 * @module shared/rules/ruleTargets
 * @description Pure planning for an in-place edit of a group rule's target groups (and, for a
 * merge, its name). A thin wrapper over `shared/rules/ruleEdit`'s `planRuleEdit`: a target
 * edit is a rule edit that leaves the condition alone.
 *
 * @remarks
 * - Okta lets an existing rule's targets change, but only while the rule is inactive: an
 *   active rule is paused, saved, and resumed.
 * - {@link planTargetEdit} decides whether an edit may run at all ({@link BlockReason}),
 *   which of those three writes it needs, what each costs, and the exact `PUT` body.
 * - The body is built from the freshly re-read raw rule, so the conditions sent back are the
 *   ones Okta holds now, never a cached copy.
 * - Pure: no request is made here. The executor is `hooks/useRuleTargetWrite`.
 *
 * @see docs/rule-builder.md
 */

import type { OktaGroupRule } from '../types';
import { planRuleEdit, type EnvelopeBlock, type UpdateRulePayload } from './ruleEdit';
import type { RuleTargetFacts } from './ruleTargetFacts';

// The limits, the block vocabulary, the PUT body and the set helpers moved to
// `./ruleEdit`, which plans every rule write; they are re-exported here so a
// target-edit caller keeps one import.
export {
  MAX_RULE_NAME_LENGTH,
  MAX_RULE_TARGETS,
  diffGroupIds,
  renameBlock,
  ruleGroupIds,
  sameGroupSet,
  type BlockReason,
  type RenameBlock,
  type UpdateRulePayload,
} from './ruleEdit';

/** One write of an edit, in run order. */
export type TargetEditStep = 'pause' | 'save' | 'resume';

/** What an edit costs, counted from its plan, the executor's re-read included. */
export interface TargetEditCost {
  /** Every request the run makes: one re-read plus one per step. */
  requests: number;
  /** The requests that change the rule in Okta: one per step. */
  writes: number;
}

/** Input to {@link planTargetEdit}. */
export interface PlanTargetEditInput {
  /** The rule as just re-read from Okta. */
  raw: OktaGroupRule;
  /** The target group ids the rule should hold afterwards. Duplicates are dropped. */
  nextGroupIds: readonly string[];
  /** A new name, for a rename. Omitted (or equal to the current name) leaves it alone. */
  nextName?: string;
  /**
   * Names of the **other** loaded rules, for the `name-taken` check. Omitted, a
   * rename is not checked for a collision.
   */
  takenNames?: readonly string[];
  /** The facts to branch on; defaults to `RULE_TARGET_FACTS`. For tests. */
  facts?: RuleTargetFacts;
}

/** An edit that cannot run, and why. */
export interface BlockedTargetEdit {
  /** Never an expression block: a target edit leaves the condition as Okta holds it. */
  blocked: EnvelopeBlock;
}

/** An edit that can run: its writes, in order, the body to save, and the cost. */
export interface RunnableTargetEdit {
  blocked: null;
  /** `['pause', 'save', 'resume']` for an active rule, `['save']` otherwise. */
  steps: readonly TargetEditStep[];
  /** The full `PUT` body. */
  body: UpdateRulePayload;
  /** See {@link TargetEditCost}. */
  cost: TargetEditCost;
  /** The groups afterwards, de-duplicated, in the order given. */
  groupIds: readonly string[];
  /** The name afterwards (trimmed); the current name when not renamed. */
  name: string;
  /** Whether {@link RunnableTargetEdit.name} differs from the current name. */
  renamed: boolean;
}

/** The result of {@link planTargetEdit}: blocked with a reason, or runnable. */
export type TargetEditPlan = BlockedTargetEdit | RunnableTargetEdit;

/**
 * Plan an edit of a rule's target groups, and optionally its name.
 *
 * Checks run in a fixed order and the first that applies wins: `broken`, then the
 * name checks, then `zero`, `over-limit`, and finally `unchanged`. A rule that
 * is not `ACTIVE` gets only the save step: pausing an inactive rule is a write
 * that changes nothing, and resuming one would turn on a rule the admin left off.
 *
 * @param input - See {@link PlanTargetEditInput}.
 * @returns A {@link TargetEditPlan}.
 *
 * @example
 * ```ts
 * const plan = planTargetEdit({ raw, nextGroupIds: ['00gFAKE1', '00gFAKE2'] });
 * if (plan.blocked) showReason(plan.blocked);
 * else confirm(plan.cost.requests); // 4 for an active rule: re-read + 3 writes
 * ```
 */
export function planTargetEdit({
  raw,
  nextGroupIds,
  nextName,
  takenNames,
  facts,
}: PlanTargetEditInput): TargetEditPlan {
  const plan = planRuleEdit({
    raw,
    next: { name: nextName, groupIds: nextGroupIds },
    takenNames,
    facts,
  });
  if (plan.blocked !== null) return { blocked: plan.blocked };
  const { steps, body, cost, groupIds, name, renamed } = plan;
  return { blocked: null, steps, body, cost, groupIds, name, renamed };
}
