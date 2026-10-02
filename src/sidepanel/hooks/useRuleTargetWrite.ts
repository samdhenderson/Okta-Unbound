/**
 * @module sidepanel/hooks/useRuleTargetWrite
 * @description Runs an in-place edit of a group rule's target groups (and,
 * optionally, its name): re-read, refuse on change, pause → save → resume,
 * then record it.
 *
 * The planning is pure and lives in `shared/rules/ruleTargets`. This module owns
 * the side effects, in a fixed order:
 *
 * 1. **Re-read the rule.** The editor started from a list that may be stale. If
 *    the rule's groups (or, when given, its name) no longer match what the
 *    editor started from, the run refuses as `changed-since` and writes nothing.
 * 2. **Plan** from that fresh read, so the `PUT` body carries the conditions
 *    Okta holds now.
 * 3. **Write** the plan's steps through `coreApi.runOperation`, one at a time.
 *    A pause that does not land halts the run. A save that does not land still
 *    resumes the rule, so a rejected edit leaves the rule as it was found
 *    rather than paused.
 * 4. **Record** it: an undo-history entry (`UPDATE_RULE_TARGETS`) when the groups
 *    were saved or may have been, and an audit-trail entry with the resolved
 *    actor whenever a write was attempted — the same attribution rules as
 *    `useRuleLifecycle` (`D-013`): a resolved admin's email, or `null` with
 *    `actorResolution: 'unavailable'`, never a placeholder.
 *
 * {@link executeRuleTargetWrite} is the whole sequence as a plain function, so
 * the undo path (`useUndoAction`) runs exactly the same steps.
 *
 * Every step answers in three states (`done` | `rejected` | `unknown`); an
 * `unknown` may have applied and is never reported as a rejection. The log
 * carries the rule id and step outcomes only — no name, no group id.
 */

import { useCallback } from 'react';
import type { OktaGroupRule, AuditLogEntry } from '../../shared/types';
import type { RuleTargetsState, UndoAction } from '../../shared/undoTypes';
import type { Actor } from './useOktaApi/core';
import type { RuleUpdateResult, RuleLifecycleResult } from './useOktaApi/ruleWrites';
import type { AlertMessageData } from '../components/shared/AlertMessage';
import {
  diffGroupIds,
  planTargetEdit,
  ruleGroupIds,
  sameGroupSet,
  type BlockReason,
  type TargetEditStep,
} from '../../shared/rules/ruleTargets';
import { logAction } from '../../shared/undoManager';
import { auditStore } from '../../shared/storage/auditStore';
import { createLogger } from '../../shared/utils/logger';
import type { useOktaApi } from './useOktaApi';
import { useActorNotice } from './useActorNotice';

const log = createLogger('useRuleTargetWrite');

/** The slice of the Okta client an edit needs. */
export type RuleTargetWriteApi = Pick<
  ReturnType<typeof useOktaApi>,
  | 'getRawGroupRule'
  | 'updateGroupRule'
  | 'activateGroupRule'
  | 'deactivateGroupRule'
  | 'runOperation'
  | 'getCurrentUser'
>;

/**
 * How one step ended. `not-run` means it was never sent: an earlier step halted
 * the run, or the run was cancelled before it started.
 */
export type StepStatus = 'done' | 'rejected' | 'unknown' | 'not-run';

/** One step's outcome, in run order. */
export interface StepReport {
  step: TargetEditStep;
  status: StepStatus;
  /** Okta's reason, for `rejected`; the unconfirmed-write sentence, for `unknown`. */
  error?: string;
}

/**
 * What happened to the rule's target groups.
 *
 * - `saved`     — Okta confirmed the save.
 * - `unchanged` — the save was rejected or never sent; the groups are as found.
 * - `unknown`   — the save was sent and not confirmed; it may have applied.
 */
export type GroupsOutcome = 'saved' | 'unchanged' | 'unknown';

/**
 * Whether the rule is active or inactive as it was found.
 *
 * - `as-before` — the rule's status is what it was (it was never paused, or it
 *   was paused and resumed).
 * - `paused`    — it was paused and the resume was rejected or never sent; it
 *   adds no one until it is resumed.
 * - `unknown`   — the pause or the resume was not confirmed.
 */
export type RuleStatusOutcome = 'as-before' | 'paused' | 'unknown';

/** The result of {@link executeRuleTargetWrite}. */
export type RuleTargetWriteResult =
  /** The re-read failed, so nothing was written. */
  | { kind: 'unreadable' }
  /**
   * The rule no longer matches what the editor started from; nothing was
   * written. `added`/`removed` are relative to `expected`.
   */
  | {
      kind: 'changed-since';
      current: RuleTargetsState;
      expected: { groupIds: readonly string[]; name?: string };
      added: string[];
      removed: string[];
      nameChanged: boolean;
    }
  /** The fresh read made the edit impossible; nothing was written. */
  | { kind: 'blocked'; reason: BlockReason }
  /** The plan ran. Read `groups` and `ruleStatus`; `steps` carries the detail. */
  | {
      kind: 'ran';
      steps: StepReport[];
      groups: GroupsOutcome;
      ruleStatus: RuleStatusOutcome;
      before: RuleTargetsState;
      /** The groups and name the rule has now — as Okta returned them when it confirmed the save. */
      after: RuleTargetsState;
      /** The undo-history entry, or `null` when the groups did not change. */
      entry: UndoAction | null;
      /** Who the write was attributed to. */
      actor: Actor;
    };

/** Input to {@link executeRuleTargetWrite}. */
export interface RuleTargetWriteInput {
  ruleId: string;
  /** The groups the editor started from. A rule that no longer has them is refused. */
  expectedGroupIds: readonly string[];
  /** The name the editor started from. Omitted, the name is not checked. */
  expectedName?: string;
  /** The groups the rule should hold afterwards. */
  nextGroupIds: readonly string[];
  /** A new name, for a rename. */
  nextName?: string;
  /** Names of the other loaded rules, for the `name-taken` check. */
  takenNames?: readonly string[];
  /** Set when this write undoes an earlier history entry. */
  undoOfActionId?: string;
  /** Called as each step starts (`active`) and settles — for the running stage's lines. */
  onStep?: (step: TargetEditStep, status: StepStatus | 'active') => void;
}

/** A step that did not land, thrown so `runOperation` records it as rejected. */
class StepMiss extends Error {
  constructor(
    readonly result: Exclude<RuleUpdateResult | RuleLifecycleResult, { kind: 'saved' | 'done' }>,
  ) {
    super(result.error);
  }
}

/** The rule's groups and name as one state. */
function stateOf(rule: OktaGroupRule): RuleTargetsState {
  return { groupIds: ruleGroupIds(rule), name: rule.name };
}

/** Collapse the step reports into what happened to the groups. */
function groupsOutcome(steps: readonly StepReport[]): GroupsOutcome {
  const save = steps.find((s) => s.step === 'save');
  if (save?.status === 'done') return 'saved';
  if (save?.status === 'unknown') return 'unknown';
  return 'unchanged';
}

/** Collapse the step reports into what happened to the rule's status. */
function statusOutcome(steps: readonly StepReport[]): RuleStatusOutcome {
  const pause = steps.find((s) => s.step === 'pause');
  if (!pause || pause.status === 'rejected' || pause.status === 'not-run') return 'as-before';
  if (pause.status === 'unknown') return 'unknown';
  const resume = steps.find((s) => s.step === 'resume');
  if (resume?.status === 'done') return 'as-before';
  if (resume?.status === 'unknown') return 'unknown';
  return 'paused';
}

/** The history entry's sentence. */
function entryDescription(
  after: RuleTargetsState,
  before: RuleTargetsState,
  isUndo: boolean,
): string {
  const renamed = after.name !== before.name;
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
 * Re-read, check, plan, write and record one edit of a rule's target groups.
 *
 * @param api - The Okta client slice (see {@link RuleTargetWriteApi}).
 * @param input - See {@link RuleTargetWriteInput}.
 * @returns A {@link RuleTargetWriteResult}. Never throws for an Okta outcome.
 */
export async function executeRuleTargetWrite(
  api: RuleTargetWriteApi,
  input: RuleTargetWriteInput,
): Promise<RuleTargetWriteResult> {
  const { ruleId, onStep } = input;
  const startTime = Date.now();

  // 1. Re-read. A single GET, before anything is written.
  const raw = await api.getRawGroupRule(ruleId);
  if (!raw) {
    log.error('Rule target edit refused: the rule could not be re-read', { ruleId });
    return { kind: 'unreadable' };
  }

  const current = stateOf(raw);
  const nameChanged = input.expectedName !== undefined && raw.name !== input.expectedName;
  if (!sameGroupSet(current.groupIds, input.expectedGroupIds) || nameChanged) {
    log.info('Rule target edit refused: the rule changed since it was read', { ruleId });
    const { added, removed } = diffGroupIds(input.expectedGroupIds, current.groupIds);
    return {
      kind: 'changed-since',
      current,
      expected: { groupIds: input.expectedGroupIds, name: input.expectedName },
      added,
      removed,
      nameChanged,
    };
  }

  // 2. Plan from the fresh read.
  const plan = planTargetEdit({
    raw,
    nextGroupIds: input.nextGroupIds,
    nextName: input.nextName,
    takenNames: input.takenNames,
  });
  if (plan.blocked !== null) {
    log.info('Rule target edit blocked', { ruleId, reason: plan.blocked });
    return { kind: 'blocked', reason: plan.blocked };
  }

  // Attribution never gates the write (`D-013`); `getCurrentUser` never throws.
  const actor = await api.getCurrentUser();

  // 3. The writes, one at a time, through the tracked runner.
  let saved: OktaGroupRule | null = null;
  const outcome = await api.runOperation(
    'Save rule target groups',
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
      // write Okta refuses. A missed save still resumes, so the rule is left
      // as it was found.
      stopOnError: (_error, step) => step === 'pause',
    },
  );

  const steps: StepReport[] = outcome.results.map((result) => {
    if (result.status === 'fulfilled') return { step: result.item, status: 'done' };
    if (result.status === 'skipped') return { step: result.item, status: 'not-run' };
    const miss = result.error instanceof StepMiss ? result.error.result : null;
    return {
      step: result.item,
      // A throw that is not a classified miss is a write nobody confirmed.
      status: miss?.kind === 'failed' ? 'rejected' : 'unknown',
      error: miss?.error,
    };
  });
  for (const report of steps) {
    if (report.status === 'not-run') onStep?.(report.step, 'not-run');
  }

  const groups = groupsOutcome(steps);
  const ruleStatus = statusOutcome(steps);
  const savedRule = saved as OktaGroupRule | null;
  const after: RuleTargetsState =
    groups === 'unchanged'
      ? current
      : savedRule
        ? stateOf(savedRule)
        : { groupIds: [...plan.groupIds], name: plan.name };

  log.info('Rule target edit finished', {
    ruleId,
    steps: steps.map((s) => `${s.step}:${s.status}`),
    groups,
    ruleStatus,
  });

  // 4. Record. History only when the groups changed or may have; the audit
  //    trail for every attempted write.
  let entry: UndoAction | null = null;
  if (groups !== 'unchanged') {
    entry = await logAction(
      entryDescription(after, current, input.undoOfActionId !== undefined),
      {
        type: 'UPDATE_RULE_TARGETS',
        ruleId,
        before: current,
        after,
        ...(input.undoOfActionId === undefined ? {} : { undoOfActionId: input.undoOfActionId }),
      },
      groups === 'saved' ? 'completed' : 'partial',
    );
  }

  const errors = steps.flatMap((s) => (s.error === undefined ? [] : [s.error]));
  const auditEntry: AuditLogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date(),
    action: 'update_rule_targets',
    groupId: after.groupIds[0] || 'multiple',
    groupName: after.name,
    performedBy: actor.kind === 'resolved' ? actor.email : null,
    actorResolution: actor.kind === 'resolved' ? 'resolved' : 'unavailable',
    affectedUsers: [],
    result:
      groups === 'saved' && ruleStatus === 'as-before'
        ? 'success'
        : groups === 'unchanged' && ruleStatus === 'as-before'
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
  };
  auditStore.logOperation(auditEntry).catch((err) => {
    log.error('Failed to log audit entry:', err);
  });

  return { kind: 'ran', steps, groups, ruleStatus, before: current, after, entry, actor };
}

/** Options for {@link useRuleTargetWrite}. */
export interface UseRuleTargetWriteOptions {
  /**
   * The rung's one Okta client. Passed in rather than mounted here: a second
   * client is a second `wrapOperation` island (`docs/selection-verbs.md`).
   */
  api: RuleTargetWriteApi;
}

/** What {@link useRuleTargetWrite} returns. */
export interface UseRuleTargetWriteReturn {
  /** Run one edit. See {@link executeRuleTargetWrite}. */
  writeTargets: (input: RuleTargetWriteInput) => Promise<RuleTargetWriteResult>;
  /** Non-blocking notice when the last run could not name the acting admin (`D-013c`). */
  actorNotice: AlertMessageData | null;
  /** Dismiss {@link UseRuleTargetWriteReturn.actorNotice}. */
  dismissActorNotice: () => void;
}

/**
 * Bind {@link executeRuleTargetWrite} to the rung's Okta client and raise
 * the actor notice when the run could not name the admin.
 *
 * @param options - See {@link UseRuleTargetWriteOptions}.
 *
 * @example
 * ```ts
 * const { writeTargets } = useRuleTargetWrite({ api });
 * const result = await writeTargets({
 *   ruleId, expectedGroupIds: rule.groupIds, nextGroupIds,
 * });
 * if (result.kind === 'ran' && result.groups === 'saved') flash();
 * ```
 */
export function useRuleTargetWrite({ api }: UseRuleTargetWriteOptions): UseRuleTargetWriteReturn {
  const { actorNotice, noteActor, dismissActorNotice } = useActorNotice();

  const writeTargets = useCallback(
    async (input: RuleTargetWriteInput) => {
      const result = await executeRuleTargetWrite(api, input);
      if (result.kind === 'ran') noteActor(result.actor);
      return result;
    },
    [api, noteActor],
  );

  return { writeTargets, actorNotice, dismissActorNotice };
}
