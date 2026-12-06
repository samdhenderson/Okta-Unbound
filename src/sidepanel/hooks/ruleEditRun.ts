/**
 * @module sidepanel/hooks/ruleEditRun
 * @description Runs a write of a group rule's definition: an in-place edit of its name, target
 * groups and condition expression ({@link executeRuleEdit}), or a new rule
 * ({@link executeRuleCreate}).
 *
 * @remarks
 * - The planning is pure and lives in `shared/rules/ruleEdit`. This module runs its side
 *   effects.
 * - An edit runs in a fixed order: re-read the rule, plan from that read, write the plan's
 *   steps one at a time, record the outcome. A copy that has gone stale is refused as
 *   `changed-since` and nothing is written.
 * - Every step answers in three states (`done` | `rejected` | `unknown`). An `unknown` may
 *   have applied and is never reported as a rejection.
 * - A create is recorded in the audit trail only. It has no undo entry.
 * - The org-rules source is invalidated by the write layer itself (`noteRuleWrite` in
 *   `useOktaApi/ruleWrites`).
 * - The log carries rule ids and step outcomes only, never a name, a group id or an expression.
 */

import type { OktaGroupRule, AuditLogEntry } from '../../shared/types';
import type {
  RuleDefinitionState,
  RuleTargetsState,
  UndoAction,
  UndoActionMetadata,
} from '../../shared/undoTypes';
import type { Actor } from './useOktaApi/core';
import type { RuleRejection, RuleUpdateResult, RuleLifecycleResult } from './useOktaApi/ruleWrites';
import {
  diffGroupIds,
  planRuleCreate,
  planRuleEdit,
  ruleGroupIds,
  sameGroupSet,
  type BlockReason,
  type CreateBlock,
  type RuleCreateStep,
  type RuleEditNext,
  type RuleEditStep,
} from '../../shared/rules/ruleEdit';
import { logAction } from '../../shared/undoManager';
import { stepOutcomeText } from '../selection/verbs/misses';
import { auditStore } from '../../shared/storage/auditStore';
import { createLogger } from '../../shared/utils/logger';
import type { useOktaApi } from './useOktaApi';

const log = createLogger('ruleEditRun');

/** The slice of the Okta client an edit needs. */
export type RuleEditApi = Pick<
  ReturnType<typeof useOktaApi>,
  | 'getRawGroupRule'
  | 'updateGroupRule'
  | 'activateGroupRule'
  | 'deactivateGroupRule'
  | 'runOperation'
  | 'getCurrentUser'
>;

/** The slice of the Okta client a create needs. */
export type RuleCreateApi = Pick<
  ReturnType<typeof useOktaApi>,
  'createGroupRule' | 'activateGroupRule' | 'runOperation' | 'getCurrentUser'
>;

/**
 * How one step ended. `not-run` means it was never sent: an earlier step halted
 * the run, or the run was cancelled before it started.
 */
export type StepStatus = 'done' | 'rejected' | 'unknown' | 'not-run';

/** One step's outcome, in run order. */
export interface RuleStepReport<S extends string> {
  step: S;
  status: StepStatus;
  /** The outcome as a code (`refused (403)`, `no answer`), never Okta's own text. */
  error?: string;
  /** For `rejected`, the rejecting response's HTTP status, when Okta sent one. */
  httpStatus?: number;
  /** For `rejected`, the structured reason Okta's response carried, when it did. */
  rejection?: RuleRejection;
}

/**
 * What happened to the rule's definition: its name, groups and condition.
 *
 * - `saved`: Okta confirmed the save.
 * - `unchanged`: the save was rejected or never sent; the rule is as found.
 * - `unknown`: the save was sent and not confirmed; it may have applied.
 */
export type DefinitionOutcome = 'saved' | 'unchanged' | 'unknown';

/**
 * Whether the rule is active or inactive as it was found.
 *
 * - `as-before`: the rule's status is what it was (it was never paused, or it
 *   was paused and resumed, or an asked-for activation did not land; the
 *   `resume` step's report says which).
 * - `paused`: it was paused and the resume was rejected or never sent; it
 *   adds no one until it is resumed.
 * - `unknown`: the pause or the resume was not confirmed.
 */
export type RuleStatusOutcome = 'as-before' | 'paused' | 'unknown';

/**
 * {@link RuleStatusOutcome}, plus `activated`: an inactive rule asked to turn on
 * after the save, and Okta confirmed it.
 */
export type RuleEditStatusOutcome = RuleStatusOutcome | 'activated';

/**
 * A rule's definition at one moment, as this run read or wrote it. `expression`
 * is `null` when the rule carries no condition expression.
 */
export interface RuleEditState extends RuleTargetsState {
  expression: string | null;
}

/** What the editor started from. A rule that no longer has it is refused. */
export interface RuleEditExpected {
  /** The target groups, compared as a set. */
  groupIds: readonly string[];
  /** The name. Omitted, the name is not checked. */
  name?: string;
  /**
   * The condition expression, compared byte for byte; `null` for a rule loaded
   * with none. Omitted, the expression is not checked.
   */
  expression?: string | null;
}

/** Input to {@link executeRuleEdit}. */
export interface RuleEditInput {
  ruleId: string;
  /** See {@link RuleEditExpected}. */
  expected: RuleEditExpected;
  /** What changes. An omitted field keeps what Okta holds. */
  next: RuleEditNext;
  /** Turn an `INACTIVE` rule on after the save. An `ACTIVE` rule is resumed regardless. */
  activate?: boolean;
  /** Names of the other loaded rules, for the `name-taken` check. */
  takenNames?: readonly string[];
  /** Set when this write undoes an earlier history entry. */
  undoOfActionId?: string;
  /** Called as each step starts (`active`) and settles, for the running stage's lines. */
  onStep?: (step: RuleEditStep, status: StepStatus | 'active') => void;
}

/**
 * The result of {@link executeRuleEdit}. `S` narrows `ruleStatus` for a caller
 * that never asks to activate.
 */
export type RuleEditResult<S extends RuleEditStatusOutcome = RuleEditStatusOutcome> =
  /** The re-read failed, so nothing was written. */
  | { kind: 'unreadable' }
  /**
   * The rule no longer matches what the editor started from; nothing was
   * written. `added`/`removed` are relative to `expected.groupIds`.
   */
  | {
      kind: 'changed-since';
      current: RuleEditState;
      expected: RuleEditExpected;
      added: string[];
      removed: string[];
      nameChanged: boolean;
      /** The expression differs from `expected.expression`; `false` when it was not checked. */
      expressionChanged: boolean;
    }
  /** The fresh read made the edit impossible; nothing was written. */
  | { kind: 'blocked'; reason: BlockReason }
  /** The plan ran. Read `definition` and `ruleStatus`; `steps` carries the detail. */
  | {
      kind: 'ran';
      steps: RuleStepReport<RuleEditStep>[];
      definition: DefinitionOutcome;
      ruleStatus: S;
      before: RuleEditState;
      /** The rule now, as Okta returned it when it confirmed the save. */
      after: RuleEditState;
      /** Whether the plan changed the condition expression. */
      expressionChanged: boolean;
      /** The undo-history entry, or `null` when the definition did not change. */
      entry: UndoAction | null;
      /** Who the write was attributed to. */
      actor: Actor;
    };

/** A step that did not land, thrown so `runOperation` records it as rejected. */
class StepMiss extends Error {
  constructor(
    readonly result: Exclude<RuleUpdateResult | RuleLifecycleResult, { kind: 'saved' | 'done' }>,
  ) {
    super(result.error);
  }
}

/** A create that did not land, or whose landing nobody confirmed. */
class CreateMiss extends Error {
  constructor(
    readonly result: {
      kind: 'failed' | 'unknown';
      error: string;
      status?: number;
      rejection?: RuleRejection;
    },
  ) {
    super(result.error);
  }
}

/** The rule's definition as one state. */
function stateOf(rule: OktaGroupRule): RuleEditState {
  return {
    groupIds: ruleGroupIds(rule),
    name: rule.name,
    expression: rule.conditions?.expression?.value ?? null,
  };
}

/** The groups and name of a state: the `UPDATE_RULE_TARGETS` side. */
function targetsOf(state: RuleEditState): RuleTargetsState {
  return { groupIds: state.groupIds, name: state.name };
}

/**
 * The `UPDATE_RULE_CONDITION` side of a state. A rule with no expression is
 * recorded as `''`, which a restore refuses as `expression-empty` ("the edit
 * recorded no previous condition").
 */
function definitionOf(state: RuleEditState): RuleDefinitionState {
  return { groupIds: state.groupIds, name: state.name, expression: state.expression ?? '' };
}

/**
 * Turn `runOperation`'s per-item results into step reports, telling a classified
 * miss from a throw nobody classified (a write nobody confirmed).
 */
function reportsOf<S extends string>(
  results: readonly { status: 'fulfilled' | 'rejected' | 'skipped'; item: S; error?: unknown }[],
): RuleStepReport<S>[] {
  return results.map((result) => {
    if (result.status === 'fulfilled') return { step: result.item, status: 'done' };
    if (result.status === 'skipped') return { step: result.item, status: 'not-run' };
    const miss =
      result.error instanceof StepMiss || result.error instanceof CreateMiss
        ? result.error.result
        : null;
    return {
      step: result.item,
      status: miss?.kind === 'failed' ? 'rejected' : 'unknown',
      error: stepOutcomeText(miss),
      ...(miss?.kind === 'failed' && 'status' in miss && miss.status !== undefined
        ? { httpStatus: miss.status }
        : {}),
      ...(miss?.kind === 'failed' && miss.rejection ? { rejection: miss.rejection } : {}),
    };
  });
}

/** The audit entry's per-step failure lines: the step and its coded outcome. */
function auditErrorsOf(steps: readonly RuleStepReport<string>[]): string[] {
  return steps.flatMap((s) => (s.error === undefined ? [] : [`${s.step}: ${s.error}`]));
}

/** Collapse the step reports into what happened to the definition. */
function definitionOutcome(steps: readonly RuleStepReport<RuleEditStep>[]): DefinitionOutcome {
  const save = steps.find((s) => s.step === 'save');
  if (save?.status === 'done') return 'saved';
  if (save?.status === 'unknown') return 'unknown';
  return 'unchanged';
}

/** Collapse the step reports into what happened to the rule's status. */
function statusOutcome(steps: readonly RuleStepReport<RuleEditStep>[]): RuleEditStatusOutcome {
  const pause = steps.find((s) => s.step === 'pause');
  const resume = steps.find((s) => s.step === 'resume');
  if (pause) {
    if (pause.status === 'rejected' || pause.status === 'not-run') return 'as-before';
    if (pause.status === 'unknown') return 'unknown';
    if (resume?.status === 'done') return 'as-before';
    if (resume?.status === 'unknown') return 'unknown';
    return 'paused';
  }
  // No pause: the rule was inactive. A resume is an asked-for activation.
  if (resume?.status === 'done') return 'activated';
  if (resume?.status === 'unknown') return 'unknown';
  return 'as-before';
}

/** The history entry's sentence. */
function entryDescription(
  after: RuleEditState,
  before: RuleEditState,
  expressionChanged: boolean,
  isUndo: boolean,
): string {
  const renamed = after.name !== before.name;
  if (expressionChanged) {
    if (isUndo) return `Undid the condition edit on rule: ${after.name}`;
    return renamed
      ? `Renamed rule ${before.name} to ${after.name} and edited its condition`
      : `Edited the condition of rule ${after.name}`;
  }
  if (isUndo) {
    return renamed
      ? `Undid the target-group edit and rename of rule: ${after.name}`
      : `Undid the target-group edit on rule: ${after.name}`;
  }
  return renamed
    ? `Renamed rule ${before.name} to ${after.name} and edited its target groups`
    : `Edited target groups on rule: ${after.name}`;
}

/**
 * Write one audit-trail entry, never letting a storage failure reach the caller.
 *
 * @param entry - The entry to record.
 */
function recordAudit(entry: AuditLogEntry): void {
  auditStore.logOperation(entry).catch(() => {
    log.error('Failed to log audit entry', { action: entry.action });
  });
}

/**
 * Re-read, check, plan, write and record one edit of a rule's definition.
 *
 * The side effects run in a fixed order:
 *
 * 1. **Re-read the rule.** The editor started from a copy that may be stale. If the rule's
 *    groups, its name (when given) or its condition expression (when given, compared byte
 *    for byte) no longer match what the editor started from, the run refuses as
 *    `changed-since` and writes nothing.
 * 2. **Plan** from that fresh read, so the `PUT` body carries the conditions Okta holds now,
 *    exclusions and unmodelled fields included.
 * 3. **Write** the plan's steps through `coreApi.runOperation`, one at a time. A pause that
 *    does not land halts the run. On a rule that was active, a save that does not land still
 *    resumes it, so a rejected edit leaves the rule as it was found rather than paused. On a
 *    rule that was inactive and asked to turn on, a save that does not land halts the run
 *    instead: resuming would turn on the old condition, which nobody asked for.
 * 4. **Record** it: an undo-history entry when the definition was saved or may have been
 *    (`UPDATE_RULE_CONDITION` when the expression changed, `UPDATE_RULE_TARGETS` for a name or
 *    target edit), and an audit-trail entry with the resolved actor whenever a write was
 *    attempted (a resolved admin's email, or `null` with `actorResolution: 'unavailable'`).
 *
 * @param api - The Okta client slice (see {@link RuleEditApi}).
 * @param input - See {@link RuleEditInput}.
 * @returns A {@link RuleEditResult}. Never throws for an Okta outcome.
 *
 * @example
 * ```ts
 * const result = await executeRuleEdit(api, {
 *   ruleId,
 *   expected: { groupIds: rule.groupIds, name: rule.name, expression: loaded },
 *   next: { expression: draft },
 * });
 * if (result.kind === 'ran' && result.definition === 'saved') flash();
 * ```
 */
export function executeRuleEdit(
  api: RuleEditApi,
  input: RuleEditInput & { activate?: false },
): Promise<RuleEditResult<RuleStatusOutcome>>;
export function executeRuleEdit(api: RuleEditApi, input: RuleEditInput): Promise<RuleEditResult>;
export async function executeRuleEdit(
  api: RuleEditApi,
  input: RuleEditInput,
): Promise<RuleEditResult> {
  const { ruleId, onStep, expected } = input;
  const startTime = Date.now();

  // 1. Re-read. A single GET, before anything is written.
  const raw = await api.getRawGroupRule(ruleId);
  if (!raw) {
    log.error('Rule edit refused: the rule could not be re-read', { ruleId });
    return { kind: 'unreadable' };
  }

  const current = stateOf(raw);
  const nameChanged = expected.name !== undefined && raw.name !== expected.name;
  // Byte for byte: a whitespace or quoting difference is someone else's edit.
  const expressionChanged =
    expected.expression !== undefined && current.expression !== expected.expression;
  if (!sameGroupSet(current.groupIds, expected.groupIds) || nameChanged || expressionChanged) {
    log.info('Rule edit refused: the rule changed since it was read', { ruleId });
    const { added, removed } = diffGroupIds(expected.groupIds, current.groupIds);
    return {
      kind: 'changed-since',
      current,
      expected,
      added,
      removed,
      nameChanged,
      expressionChanged,
    };
  }

  // 2. Plan from the fresh read.
  const plan = planRuleEdit({
    raw,
    next: input.next,
    takenNames: input.takenNames,
    activate: input.activate,
  });
  if (plan.blocked !== null) {
    log.info('Rule edit blocked', { ruleId, reason: plan.blocked });
    return { kind: 'blocked', reason: plan.blocked };
  }

  // Attribution never gates the write; `getCurrentUser` never throws.
  const actor = await api.getCurrentUser();

  // 3. The writes, one at a time, through the tracked runner.
  const pausing = plan.steps.includes('pause');
  let saved: OktaGroupRule | null = null;
  const outcome = await api.runOperation(
    plan.expressionChanged ? 'Save rule condition' : 'Save rule target groups',
    [...plan.steps],
    async (step) => {
      onStep?.(step, 'active');
      const result =
        step === 'pause'
          ? await api.deactivateGroupRule(ruleId)
          : step === 'save'
            ? await api.updateGroupRule(ruleId, plan.body)
            : await api.activateGroupRule(ruleId);
      if (result.kind === 'saved' || result.kind === 'done') {
        if (result.kind === 'saved') saved = result.rule;
        onStep?.(step, 'done');
        return step;
      }
      onStep?.(step, result.kind === 'failed' ? 'rejected' : 'unknown');
      throw new StepMiss(result);
    },
    {
      concurrency: 1,
      // A pause that did not land halts the run: saving an active rule is the
      // write Okta refuses. A missed save on a paused rule still resumes it, so
      // the rule is left as it was found. A missed save on an inactive rule
      // halts: its resume would turn on a condition nobody asked for.
      stopOnError: (_error, step) => step === 'pause' || (step === 'save' && !pausing),
    },
  );

  const steps = reportsOf(outcome.results);
  for (const report of steps) {
    if (report.status === 'not-run') onStep?.(report.step, 'not-run');
  }

  const definition = definitionOutcome(steps);
  const ruleStatus = statusOutcome(steps);
  const savedRule = saved as OktaGroupRule | null;
  const after: RuleEditState =
    definition === 'unchanged'
      ? current
      : savedRule
        ? stateOf(savedRule)
        : { groupIds: [...plan.groupIds], name: plan.name, expression: plan.expression };

  log.info('Rule edit finished', {
    ruleId,
    steps: steps.map((s) => `${s.step}:${s.status}`),
    definition,
    ruleStatus,
    expressionChanged: plan.expressionChanged,
  });

  // 4. Record. History only when the definition changed or may have; the audit
  //    trail for every attempted write.
  let entry: UndoAction | null = null;
  if (definition !== 'unchanged') {
    const link = input.undoOfActionId === undefined ? {} : { undoOfActionId: input.undoOfActionId };
    const metadata: UndoActionMetadata = plan.expressionChanged
      ? {
          type: 'UPDATE_RULE_CONDITION',
          ruleId,
          ruleName: after.name,
          before: definitionOf(current),
          after: definitionOf(after),
          ...link,
        }
      : {
          type: 'UPDATE_RULE_TARGETS',
          ruleId,
          before: targetsOf(current),
          after: targetsOf(after),
          ...link,
        };
    entry = await logAction(
      entryDescription(after, current, plan.expressionChanged, input.undoOfActionId !== undefined),
      metadata,
      definition === 'saved' ? 'completed' : 'partial',
    );
  }

  // The status the run set out to leave: on for an asked-for activation, as
  // found otherwise.
  const askedStatus: RuleEditStatusOutcome =
    !pausing && plan.steps.includes('resume') ? 'activated' : 'as-before';
  const errors = auditErrorsOf(steps);
  recordAudit({
    id: crypto.randomUUID(),
    timestamp: new Date(),
    action: plan.expressionChanged ? 'update_rule_condition' : 'update_rule_targets',
    groupId: after.groupIds[0] || 'multiple',
    groupName: after.name,
    performedBy: actor.kind === 'resolved' ? actor.email : null,
    actorResolution: actor.kind === 'resolved' ? 'resolved' : 'unavailable',
    affectedUsers: [],
    result:
      definition === 'saved' && ruleStatus === askedStatus
        ? 'success'
        : definition === 'unchanged' && ruleStatus === 'as-before'
          ? 'failed'
          : 'partial',
    details: {
      usersSucceeded: 0,
      usersFailed: 0,
      // The re-read plus every step that was sent.
      apiRequestCount: 1 + steps.filter((s) => s.status !== 'not-run').length,
      durationMs: Date.now() - startTime,
      ...(errors.length > 0 ? { errorMessages: errors } : {}),
    },
  });

  return {
    kind: 'ran',
    steps,
    definition,
    ruleStatus,
    before: current,
    after,
    expressionChanged: plan.expressionChanged,
    entry,
    actor,
  };
}

/** Input to {@link executeRuleCreate}. */
export interface RuleCreateInput {
  /** The new rule's name. Trimmed. */
  name: string;
  /** Its target group ids. */
  groupIds: readonly string[];
  /** Its condition expression, sent exactly as given. */
  expression: string;
  /** Turn the rule on after creating it. Okta creates a rule inactive. */
  activate?: boolean;
  /** Names of every loaded rule, for the `name-taken` check. */
  takenNames?: readonly string[];
  /** Called as each step starts (`active`) and settles. */
  onStep?: (step: RuleCreateStep, status: StepStatus | 'active') => void;
}

/**
 * Whether the rule exists.
 *
 * - `created`: Okta confirmed it and returned the rule.
 * - `not-created`: Okta refused the create; nothing exists.
 * - `unknown`: the create may have applied. The call threw, or Okta accepted it and returned
 *   a response that failed validation.
 */
export type CreatedOutcome = 'created' | 'not-created' | 'unknown';

/**
 * The new rule's status, if it exists. Okta creates a rule inactive, so
 * `inactive` holds whenever the rule exists and no activation landed.
 */
export type CreatedRuleStatus = 'active' | 'inactive' | 'unknown';

/** The result of {@link executeRuleCreate}. */
export type RuleCreateResult =
  /** The plan refused the create; nothing was written. */
  | { kind: 'blocked'; reason: CreateBlock }
  /** The plan ran. */
  | {
      kind: 'ran';
      steps: RuleStepReport<RuleCreateStep>[];
      created: CreatedOutcome;
      /** The rule as Okta returned it, when `created`. */
      rule: OktaGroupRule | null;
      /** `null` when `created` is `not-created`: there is no rule to have a status. */
      ruleStatus: CreatedRuleStatus | null;
      /** Who the write was attributed to. */
      actor: Actor;
    };

/**
 * Plan, post, optionally activate, and record one new group rule.
 *
 * Audit-only: the create gets an audit-trail entry (`create_rule`) and no
 * undo-history entry.
 *
 * @param api - The Okta client slice (see {@link RuleCreateApi}).
 * @param input - See {@link RuleCreateInput}.
 * @returns A {@link RuleCreateResult}. Never throws for an Okta outcome.
 *
 * @example
 * ```ts
 * const result = await executeRuleCreate(api, {
 *   name: 'Sales', groupIds: ['00gFAKE1'], expression: draft, activate: true,
 * });
 * if (result.kind === 'ran' && result.created === 'created') openRule(result.rule.id);
 * ```
 */
export async function executeRuleCreate(
  api: RuleCreateApi,
  input: RuleCreateInput,
): Promise<RuleCreateResult> {
  const { onStep } = input;
  const startTime = Date.now();

  const plan = planRuleCreate({
    name: input.name,
    groupIds: input.groupIds,
    expression: input.expression,
    takenNames: input.takenNames,
    activate: input.activate,
  });
  if (plan.blocked !== null) {
    log.info('Rule create blocked', { reason: plan.blocked });
    return { kind: 'blocked', reason: plan.blocked };
  }

  const actor = await api.getCurrentUser();

  let rule: OktaGroupRule | null = null;
  const outcome = await api.runOperation(
    'Create rule',
    [...plan.steps],
    async (step) => {
      onStep?.(step, 'active');
      if (step === 'create') {
        let created: Awaited<ReturnType<RuleCreateApi['createGroupRule']>>;
        try {
          created = await api.createGroupRule(plan.body);
        } catch {
          // A transport throw on a write that is never retried: it may have applied.
          onStep?.(step, 'unknown');
          throw new CreateMiss({
            kind: 'unknown',
            error: 'Okta did not confirm the create. Reload the rules to check whether it applied.',
          });
        }
        if (created.success && created.rule) {
          rule = created.rule;
          onStep?.(step, 'done');
          return step;
        }
        const miss = created.landed
          ? ({
              kind: 'unknown',
              error: 'Okta created the rule but returned an unreadable response.',
            } as const)
          : ({
              kind: 'failed',
              error: created.error || 'Okta rejected the rule',
              status: created.status,
              rejection: created.rejection,
            } as const);
        onStep?.(step, miss.kind === 'failed' ? 'rejected' : 'unknown');
        throw new CreateMiss(miss);
      }
      // `resume` runs only after a confirmed create, which set `rule`; the guard
      // proves it to the type system and sends nothing if that ever breaks.
      if (rule === null) {
        onStep?.(step, 'rejected');
        throw new CreateMiss({ kind: 'failed', error: 'There is no created rule to turn on.' });
      }
      const result = await api.activateGroupRule(rule.id);
      if (result.kind === 'done') {
        onStep?.(step, 'done');
        return step;
      }
      onStep?.(step, result.kind === 'failed' ? 'rejected' : 'unknown');
      throw new StepMiss(result);
    },
    // A create that did not land leaves nothing to turn on.
    { concurrency: 1, stopOnError: (_error, step) => step === 'create' },
  );

  const steps = reportsOf(outcome.results);
  for (const report of steps) {
    if (report.status === 'not-run') onStep?.(report.step, 'not-run');
  }

  const createStatus = steps.find((s) => s.step === 'create')?.status;
  const created: CreatedOutcome =
    createStatus === 'done' ? 'created' : createStatus === 'unknown' ? 'unknown' : 'not-created';
  const resume = steps.find((s) => s.step === 'resume');
  const ruleStatus: CreatedRuleStatus | null =
    created === 'not-created'
      ? null
      : resume?.status === 'done'
        ? 'active'
        : resume?.status === 'unknown'
          ? 'unknown'
          : 'inactive';
  const createdRule = rule as OktaGroupRule | null;

  log.info('Rule create finished', {
    ruleId: createdRule?.id ?? null,
    steps: steps.map((s) => `${s.step}:${s.status}`),
    created,
    ruleStatus,
  });

  const errors = auditErrorsOf(steps);
  const asked = plan.steps.includes('resume') ? 'active' : 'inactive';
  recordAudit({
    id: crypto.randomUUID(),
    timestamp: new Date(),
    action: 'create_rule',
    groupId: plan.groupIds[0] || 'multiple',
    groupName: plan.name,
    performedBy: actor.kind === 'resolved' ? actor.email : null,
    actorResolution: actor.kind === 'resolved' ? 'resolved' : 'unavailable',
    affectedUsers: [],
    result:
      created === 'created' && ruleStatus === asked
        ? 'success'
        : created === 'not-created'
          ? 'failed'
          : 'partial',
    details: {
      usersSucceeded: 0,
      usersFailed: 0,
      apiRequestCount: steps.filter((s) => s.status !== 'not-run').length,
      durationMs: Date.now() - startTime,
      ...(errors.length > 0 ? { errorMessages: errors } : {}),
    },
  });

  return { kind: 'ran', steps, created, rule: createdRule, ruleStatus, actor };
}
