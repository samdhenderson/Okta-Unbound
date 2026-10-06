/**
 * @module shared/rules/ruleEdit
 * @description Pure planning for writing a group rule's definition: an in-place
 * edit of its name, target groups and condition expression
 * ({@link planRuleEdit}), or a new rule ({@link planRuleCreate}).
 *
 * Okta accepts a `PUT` only while a rule is inactive: an active rule is paused,
 * saved, and resumed. The planner decides whether a write may run at all
 * ({@link BlockReason}), which writes it needs, what each costs, and the exact
 * body — an edit's built from the **freshly re-read** raw rule, so the
 * exclusions and any field this panel does not model go back exactly as Okta
 * holds them now, never from a cached copy.
 *
 * The condition is checked only for whether it parses. One the evaluator cannot
 * evaluate here is still a valid Okta condition and is not blocked.
 *
 * Pure: no request is made here. `shared/rules/ruleTargets` plans a target-only
 * edit through {@link planRuleEdit}.
 *
 * @see {@link planRuleEdit}
 * @see {@link planRuleCreate}
 */

import type { OktaGroupRule } from '../types';
import { parseRuleExpression } from '../ruleEvaluator';
import type { CreateRulePayload } from './consolidation';
import { RULE_TARGET_FACTS, type RuleTargetFacts } from './ruleTargetFacts';

/**
 * Okta caps a group rule's name at 50 characters — the one declaration of that
 * limit (D-090), shared by the rename check here and the create-a-rule draft.
 */
export const MAX_RULE_NAME_LENGTH = 50;

/** Okta caps a group rule at 100 target groups. */
export const MAX_RULE_TARGETS = 100;

/** The `type` of a group rule's condition expression — the only one Okta defines. */
export const OKTA_EXPRESSION_TYPE = 'urn:okta:expression:1.0';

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
 * - `unchanged`     — the groups (as a set), the name and the condition match
 *   what Okta has.
 * - `expression-empty` — the new condition is blank once trimmed.
 * - `expression-unparseable` — the new condition does not parse (including one
 *   past the parser's length bound). A condition that parses but that the
 *   evaluator cannot evaluate is not blocked.
 */
export type BlockReason =
  | 'over-limit'
  | 'broken'
  | 'zero'
  | 'unchanged'
  | 'name-empty'
  | 'name-too-long'
  | 'name-taken'
  | 'expression-empty'
  | 'expression-unparseable';

/** The {@link BlockReason}s only a changed condition can hit. */
export type ExpressionBlock = Extract<BlockReason, 'expression-empty' | 'expression-unparseable'>;

/** The {@link BlockReason}s an edit that leaves the condition alone can hit. */
export type EnvelopeBlock = Exclude<BlockReason, ExpressionBlock>;

/** The {@link BlockReason}s a new rule can hit: a new rule is neither Broken nor unchanged. */
export type CreateBlock = Exclude<BlockReason, 'broken' | 'unchanged'>;

/** The {@link BlockReason}s a rename alone can hit. */
export type RenameBlock = Extract<BlockReason, 'name-empty' | 'name-too-long' | 'name-taken'>;

/** One write of an edit, in run order. */
export type RuleEditStep = 'pause' | 'save' | 'resume';

/** One write of a create, in run order. `resume` turns the new rule on. */
export type RuleCreateStep = 'create' | 'resume';

/** The `PUT /api/v1/groups/rules/{id}` body: the whole rule, groups (and name) replaced. */
export interface UpdateRulePayload {
  type: string;
  name: string;
  conditions: OktaGroupRule['conditions'];
  actions: { assignUserToGroups: { groupIds: string[] } };
}

/** What a write costs, counted from its plan — an edit's re-read included. */
export interface RuleWriteCost {
  /** Every request the run makes: one per step, plus the re-read for an edit. */
  requests: number;
  /** The requests that change a rule in Okta: one per step. */
  writes: number;
}

/** The parts of a rule an edit replaces. An omitted field keeps what Okta holds. */
export interface RuleEditNext {
  /** A new name. Trimmed; equal to the current name leaves it alone. */
  name?: string;
  /** The target group ids afterwards. Duplicates are dropped. */
  groupIds?: readonly string[];
  /**
   * The condition expression afterwards, sent exactly as given — never trimmed.
   * Byte-for-byte equal to the current expression counts as unchanged.
   */
  expression?: string;
}

/** Input to {@link planRuleEdit}. */
export interface PlanRuleEditInput {
  /** The rule as just re-read from Okta. */
  raw: OktaGroupRule;
  /** What changes. See {@link RuleEditNext}. */
  next: RuleEditNext;
  /**
   * Names of the **other** loaded rules, for the `name-taken` check. Omitted, a
   * rename is not checked for a collision.
   */
  takenNames?: readonly string[];
  /**
   * Turn an `INACTIVE` rule on after the save. An `ACTIVE` rule is resumed
   * regardless; an `INVALID` one is blocked.
   */
  activate?: boolean;
  /** The facts to branch on; defaults to `RULE_TARGET_FACTS`. For tests. */
  facts?: RuleTargetFacts;
}

/** An edit that cannot run, and why. */
export interface BlockedRuleEdit<B extends BlockReason = BlockReason> {
  blocked: B;
}

/** An edit that can run: its writes, in order, the body to save, and the cost. */
export interface RunnableRuleEdit {
  blocked: null;
  /**
   * `['pause', 'save', 'resume']` for an active rule; `['save', 'resume']` for an
   * inactive one asked to activate; `['save']` otherwise.
   */
  steps: readonly RuleEditStep[];
  /** The full `PUT` body. */
  body: UpdateRulePayload;
  /** See {@link RuleWriteCost}. */
  cost: RuleWriteCost;
  /** The groups afterwards, de-duplicated, in the order given. */
  groupIds: readonly string[];
  /** The name afterwards (trimmed); the current name when not renamed. */
  name: string;
  /** Whether {@link RunnableRuleEdit.name} differs from the current name. */
  renamed: boolean;
  /** The condition expression afterwards, or `null` when the rule has none. */
  expression: string | null;
  /** Whether {@link RunnableRuleEdit.expression} differs from the current one. */
  expressionChanged: boolean;
}

/** The result of {@link planRuleEdit}: blocked with a reason, or runnable. */
export type RuleEditPlan<B extends BlockReason = BlockReason> =
  BlockedRuleEdit<B> | RunnableRuleEdit;

/** Input to {@link planRuleCreate}. */
export interface PlanRuleCreateInput {
  /** The new rule's name. Trimmed. */
  name: string;
  /** Its target group ids. Duplicates are dropped. */
  groupIds: readonly string[];
  /** Its condition expression, sent exactly as given — never trimmed. */
  expression: string;
  /** Names of every loaded rule, for the `name-taken` check. Omitted, not checked. */
  takenNames?: readonly string[];
  /** Turn the rule on after creating it. Okta creates a rule inactive. */
  activate?: boolean;
  /** The facts to branch on; defaults to `RULE_TARGET_FACTS`. For tests. */
  facts?: RuleTargetFacts;
}

/** A create that can run: its writes, in order, the body to post, and the cost. */
export interface RunnableRuleCreate {
  blocked: null;
  /** `['create', 'resume']` when asked to activate, `['create']` otherwise. */
  steps: readonly RuleCreateStep[];
  /** The full `POST` body. */
  body: CreateRulePayload;
  /** See {@link RuleWriteCost}. A create makes no re-read. */
  cost: RuleWriteCost;
  /** The groups, de-duplicated, in the order given. */
  groupIds: readonly string[];
  /** The name, trimmed. */
  name: string;
  /** The condition expression, exactly as given. */
  expression: string;
}

/** The result of {@link planRuleCreate}: blocked with a reason, or runnable. */
export type RuleCreatePlan = BlockedRuleEdit<CreateBlock> | RunnableRuleCreate;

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

/**
 * The block a name hits, if any, regardless of whether it is a change.
 *
 * @param name - The proposed name, already trimmed.
 * @param ownName - The rule's own name, which a case variant may reuse; `null` for a new rule.
 * @param takenNames - Names of the other loaded rules. Omitted, a collision is not checked.
 * @param facts - The facts to branch on.
 */
function nameBlock(
  name: string,
  ownName: string | null,
  takenNames: readonly string[] | undefined,
  facts: RuleTargetFacts,
): RenameBlock | null {
  if (name.length === 0) return 'name-empty';
  if (name.length > MAX_RULE_NAME_LENGTH) return 'name-too-long';
  if (!facts.namesAreUnique || !takenNames) return null;
  const folded = name.toLowerCase();
  // A rule may be renamed to a case variant of its own name; only *another*
  // rule's name collides.
  if (ownName !== null && folded === ownName.toLowerCase()) return null;
  return takenNames.some((taken) => taken.trim().toLowerCase() === folded) ? 'name-taken' : null;
}

/**
 * The block a rename hits, if any — the same check {@link planRuleEdit} runs,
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
  return nameBlock(name, currentName, takenNames, facts);
}

/**
 * The block a target list hits, if any.
 *
 * @param groupIds - The targets afterwards, already de-duplicated.
 */
function targetsBlock(groupIds: readonly string[]): 'zero' | 'over-limit' | null {
  if (groupIds.length === 0) return 'zero';
  if (groupIds.length > MAX_RULE_TARGETS) return 'over-limit';
  return null;
}

/**
 * The block a condition expression hits, if any: blank, or rejected by the
 * parser. Whether the evaluator can evaluate it is not asked.
 *
 * @param expression - The expression, untrimmed.
 */
function expressionBlock(expression: string): ExpressionBlock | null {
  if (expression.trim().length === 0) return 'expression-empty';
  const parsed = parseRuleExpression(expression);
  if (parsed.ok) return null;
  return parsed.reasonCode === 'empty' ? 'expression-empty' : 'expression-unparseable';
}

/**
 * Plan an edit of a rule's name, target groups and condition expression — any
 * subset of them.
 *
 * Checks run in a fixed order and the first that applies wins: `broken`, then the
 * name checks, then `zero`, `over-limit`, the condition checks, and finally
 * `unchanged`. The condition is checked only when it changes, so a rule whose
 * current expression this parser rejects can still be renamed or retargeted.
 * An `ACTIVE` rule is paused, saved and resumed. An `INACTIVE` one is only saved
 * — pausing it is a write that changes nothing — unless `activate` asks for it to
 * be turned on afterwards. Asking to activate does not by itself count as a
 * change.
 *
 * @param input - See {@link PlanRuleEditInput}.
 * @returns A {@link RuleEditPlan}. Given no expression, it cannot be an
 *   {@link ExpressionBlock}.
 *
 * @example
 * ```ts
 * const plan = planRuleEdit({ raw, next: { expression: 'user.department=="Sales"' } });
 * if (plan.blocked) showReason(plan.blocked);
 * else confirm(plan.cost.requests); // 4 for an active rule: re-read + 3 writes
 * ```
 */
export function planRuleEdit(
  input: PlanRuleEditInput & { next: RuleEditNext & { expression?: undefined } },
): RuleEditPlan<EnvelopeBlock>;
// eslint-disable-next-line no-redeclare -- a TypeScript overload, which the base rule misreads
export function planRuleEdit(input: PlanRuleEditInput): RuleEditPlan;
// eslint-disable-next-line no-redeclare -- the overloads' implementation
export function planRuleEdit({
  raw,
  next,
  takenNames,
  activate = false,
  facts = RULE_TARGET_FACTS,
}: PlanRuleEditInput): RuleEditPlan {
  if (raw.status === 'INVALID') return { blocked: 'broken' };

  const name = next.name === undefined ? raw.name : next.name.trim();
  const renamed = name !== raw.name;
  if (renamed) {
    const block = renameBlock(name, raw.name, takenNames, facts);
    if (block) return { blocked: block };
  }

  const currentGroupIds = ruleGroupIds(raw);
  const groupIds = uniqueIds(next.groupIds ?? currentGroupIds);
  const targets = targetsBlock(groupIds);
  if (targets) return { blocked: targets };

  const currentExpression = raw.conditions?.expression?.value;
  const nextExpression = next.expression;
  const expressionChanged = nextExpression !== undefined && nextExpression !== currentExpression;
  if (expressionChanged) {
    const block = expressionBlock(nextExpression);
    if (block) return { blocked: block };
  }

  if (!renamed && !expressionChanged && sameGroupSet(groupIds, currentGroupIds)) {
    return { blocked: 'unchanged' };
  }

  const steps: readonly RuleEditStep[] =
    raw.status === 'ACTIVE'
      ? ['pause', 'save', 'resume']
      : activate
        ? ['save', 'resume']
        : ['save'];

  // Unchanged, the conditions go back as the very object Okta sent: exclusions
  // and any field this panel does not model are never rebuilt.
  const conditions: OktaGroupRule['conditions'] = expressionChanged
    ? {
        ...raw.conditions,
        expression: { type: OKTA_EXPRESSION_TYPE, value: nextExpression },
      }
    : raw.conditions;

  return {
    blocked: null,
    steps,
    body: {
      type: raw.type || 'group_rule',
      name,
      conditions,
      actions: { assignUserToGroups: { groupIds } },
    },
    cost: { requests: steps.length + 1, writes: steps.length },
    groupIds,
    name,
    renamed,
    expression: expressionChanged ? nextExpression : (currentExpression ?? null),
    expressionChanged,
  };
}

/**
 * Plan a new group rule.
 *
 * Checks run in a fixed order and the first that applies wins: the name checks,
 * then `zero`, `over-limit`, then the condition checks. Okta creates a rule
 * inactive, so `activate` adds a `resume` step after the create.
 *
 * @param input - See {@link PlanRuleCreateInput}.
 * @returns A {@link RuleCreatePlan}.
 *
 * @example
 * ```ts
 * const plan = planRuleCreate({ name, groupIds: ['00gFAKE1'], expression, activate: true });
 * if (!plan.blocked) confirm(plan.cost.writes); // 2: create + resume
 * ```
 */
export function planRuleCreate({
  name: rawName,
  groupIds: rawGroupIds,
  expression,
  takenNames,
  activate = false,
  facts = RULE_TARGET_FACTS,
}: PlanRuleCreateInput): RuleCreatePlan {
  const name = rawName.trim();
  const named = nameBlock(name, null, takenNames, facts);
  if (named) return { blocked: named };

  const groupIds = uniqueIds(rawGroupIds);
  const targets = targetsBlock(groupIds);
  if (targets) return { blocked: targets };

  const condition = expressionBlock(expression);
  if (condition) return { blocked: condition };

  const steps: readonly RuleCreateStep[] = activate ? ['create', 'resume'] : ['create'];

  return {
    blocked: null,
    steps,
    body: {
      type: 'group_rule',
      name,
      conditions: { expression: { type: OKTA_EXPRESSION_TYPE, value: expression } },
      actions: { assignUserToGroups: { groupIds } },
    },
    cost: { requests: steps.length, writes: steps.length },
    groupIds,
    name,
    expression,
  };
}
