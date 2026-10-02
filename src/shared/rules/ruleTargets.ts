/**
 * @module shared/rules/ruleTargets
 * @description Pure planning for an in-place edit of a group rule's target
 * groups (and, for a merge, its name).
 *
 * Okta lets an existing rule's targets change, but only while the rule is
 * inactive: an active rule is paused, saved, and resumed. {@link planTargetEdit}
 * decides whether an edit may run at all ({@link BlockReason}), which of those
 * three writes it needs, what each costs, and the exact `PUT` body — built from
 * the **freshly re-read** raw rule, so the conditions sent back are the ones Okta
 * holds now, never a cached copy.
 *
 * Pure: no request is made here. The executor is `hooks/useRuleTargetWrite`.
 *
 * @see {@link planTargetEdit}
 */

import type { OktaGroupRule } from '../types';
import { RULE_TARGET_FACTS, type RuleTargetFacts } from './ruleTargetFacts';

/**
 * Okta caps a group rule's name at 50 characters — the one declaration of that
 * limit (D-090), shared by the rename check here and the create-a-rule draft.
 */
export const MAX_RULE_NAME_LENGTH = 50;

/** Okta caps a group rule at 100 target groups. */
export const MAX_RULE_TARGETS = 100;

/**
 * Why an edit cannot run. A code, never a sentence: the editor and the merge
 * confirm each phrase it, and neither branches on the phrasing.
 *
 * - `broken`        — the rule is `INVALID`; Okta accepts only a delete.
 * - `name-empty`    — the new name is blank once trimmed.
 * - `name-too-long` — the new name is over {@link MAX_RULE_NAME_LENGTH}.
 * - `name-taken`    — another loaded rule already has the name (case-insensitive),
 *   checked only while `RULE_TARGET_FACTS.namesAreUnique` holds.
 * - `zero`          — the edit leaves no target groups.
 * - `over-limit`    — the edit leaves more than {@link MAX_RULE_TARGETS}.
 * - `unchanged`     — the groups (as a set) and the name match what Okta has.
 */
export type BlockReason =
  'over-limit' | 'broken' | 'zero' | 'unchanged' | 'name-empty' | 'name-too-long' | 'name-taken';

/** One write of an edit, in run order. */
export type TargetEditStep = 'pause' | 'save' | 'resume';

/** The `PUT /api/v1/groups/rules/{id}` body: the whole rule, groups (and name) replaced. */
export interface UpdateRulePayload {
  type: string;
  name: string;
  conditions: OktaGroupRule['conditions'];
  actions: { assignUserToGroups: { groupIds: string[] } };
}

/** What an edit costs, counted from its plan — the executor's re-read included. */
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
  blocked: BlockReason;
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
 * The ids in `ids`, first occurrence kept, in order.
 *
 * @param ids - A list that may repeat an id.
 */
function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

/**
 * Whether two id lists hold the same ids, ignoring order and repeats. Okta treats
 * a rule's targets as a set, so a reorder is not a change.
 *
 * @param a - One id list.
 * @param b - The other.
 */
export function sameGroupSet(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a);
  const right = new Set(b);
  if (left.size !== right.size) return false;
  for (const id of left) if (!right.has(id)) return false;
  return true;
}

/**
 * The difference between two target lists: what `next` adds to and removes from
 * `current`, each in its own list's order.
 *
 * @param current - The groups the rule has.
 * @param next - The groups it would have.
 */
export function diffGroupIds(
  current: readonly string[],
  next: readonly string[],
): { added: string[]; removed: string[] } {
  const had = new Set(current);
  const will = new Set(next);
  return {
    added: uniqueIds(next).filter((id) => !had.has(id)),
    removed: uniqueIds(current).filter((id) => !will.has(id)),
  };
}

/**
 * The rule's current target group ids, or an empty list when it has none.
 *
 * @param rule - A raw rule.
 */
export function ruleGroupIds(rule: OktaGroupRule): string[] {
  return rule.actions?.assignUserToGroups?.groupIds ?? [];
}

/** The {@link BlockReason}s a rename alone can hit. */
export type RenameBlock = Extract<BlockReason, 'name-empty' | 'name-too-long' | 'name-taken'>;

/**
 * The block a rename hits, if any — the same check {@link planTargetEdit} runs,
 * exported so a rename field can say what is wrong while it is typed, before any
 * read.
 *
 * @param name - The proposed name, already trimmed.
 * @param currentName - The rule's name now.
 * @param takenNames - Names of the **other** loaded rules. Omitted, a collision is not checked.
 * @param facts - The facts to branch on; defaults to `RULE_TARGET_FACTS`.
 * @returns `null` when the name may be used (including when it is unchanged).
 */
export function renameBlock(
  name: string,
  currentName: string,
  takenNames?: readonly string[],
  facts: RuleTargetFacts = RULE_TARGET_FACTS,
): RenameBlock | null {
  if (name === currentName) return null;
  if (name.length === 0) return 'name-empty';
  if (name.length > MAX_RULE_NAME_LENGTH) return 'name-too-long';
  if (!facts.namesAreUnique || !takenNames) return null;
  const folded = name.toLowerCase();
  // A rule may be renamed to a case variant of its own name; only *another*
  // rule's name collides.
  if (folded === currentName.toLowerCase()) return null;
  return takenNames.some((taken) => taken.trim().toLowerCase() === folded) ? 'name-taken' : null;
}

/**
 * Plan an edit of a rule's target groups, and optionally its name.
 *
 * Checks run in a fixed order and the first that applies wins: `broken`, then the
 * name checks, then `zero`, `over-limit`, and finally `unchanged`. A rule that
 * is not `ACTIVE` gets only the save step — pausing an inactive rule is a write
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
  facts = RULE_TARGET_FACTS,
}: PlanTargetEditInput): TargetEditPlan {
  if (raw.status === 'INVALID') return { blocked: 'broken' };

  const name = nextName === undefined ? raw.name : nextName.trim();
  const renamed = name !== raw.name;
  if (renamed) {
    const block = renameBlock(name, raw.name, takenNames, facts);
    if (block) return { blocked: block };
  }

  const groupIds = uniqueIds(nextGroupIds);
  if (groupIds.length === 0) return { blocked: 'zero' };
  if (groupIds.length > MAX_RULE_TARGETS) return { blocked: 'over-limit' };
  if (!renamed && sameGroupSet(groupIds, ruleGroupIds(raw))) return { blocked: 'unchanged' };

  const steps: readonly TargetEditStep[] =
    raw.status === 'ACTIVE' ? ['pause', 'save', 'resume'] : ['save'];

  return {
    blocked: null,
    steps,
    body: {
      type: raw.type || 'group_rule',
      name,
      conditions: raw.conditions,
      actions: { assignUserToGroups: { groupIds } },
    },
    cost: { requests: steps.length + 1, writes: steps.length },
    groupIds,
    name,
    renamed,
  };
}
