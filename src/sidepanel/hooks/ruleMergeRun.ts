/**
 * @module sidepanel/hooks/ruleMergeRun
 * @description Runs a merge of duplicate rules: re-read the set, refuse on any change, save the
 * kept rule's groups (and name) in place, retire the others, then record it.
 *
 * @remarks
 * - The planning is pure and lives in `shared/rules/ruleMerge`. This module owns the side
 *   effects, in a fixed order: re-read, re-plan, write, record.
 * - A rule that cannot be read stops the run before anything is written.
 * - The re-plan is compared with the plan the reader confirmed ({@link isSameMerge}). Any
 *   difference, whether a group, a name or a condition, refuses as `changed-since` and writes
 *   nothing.
 * - Every write answers in three states: `done`, `rejected`, `unknown`. An `unknown` may have
 *   applied, so it is never reported as a rejection.
 * - The log carries rule ids and step outcomes only.
 */

import type { OktaGroupRule, AuditLogEntry } from '../../shared/types';
import type { MergeRulesMetadata, RuleTargetsState, UndoAction } from '../../shared/undoTypes';
import type { Actor } from './useOktaApi/core';
import type { RuleUpdateResult, RuleLifecycleResult } from './useOktaApi/ruleWrites';
import {
  isSameMerge,
  planRuleMerge,
  type MergeRefusal,
  type RetireTarget,
  type RuleMergePlan,
} from '../../shared/rules/ruleMerge';
import type { TargetEditStep } from '../../shared/rules/ruleTargets';
import { logAction } from '../../shared/undoManager';
import { auditStore } from '../../shared/storage/auditStore';
import { createLogger } from '../../shared/utils/logger';
import type { BatchOutcome } from '../../shared/scheduler/runBatch';
import { stepOutcomeText } from '../selection/verbs/misses';
import type { useOktaApi } from './useOktaApi';

const log = createLogger('ruleMergeRun');

/** The slice of the Okta client a merge needs. */
export type RuleMergeApi = Pick<
  ReturnType<typeof useOktaApi>,
  | 'getRawGroupRule'
  | 'updateGroupRule'
  | 'activateGroupRule'
  | 'deactivateGroupRule'
  | 'deleteGroupRule'
  | 'runOperation'
  | 'getCurrentUser'
>;

/** What the reader asked to merge. */
export interface RuleMergeRequest {
  /** Every rule in the set, the kept one included. */
  ruleIds: readonly string[];
  /** The rule to keep. */
  keptRuleId: string;
  /** The kept rule's new name, or omitted to leave it. */
  nextName?: string;
  /** Names of every other loaded rule, for the `name-taken` check. */
  takenNames?: readonly string[];
}

/** One write of a merge, in run order. */
export type MergeStep =
  | { kind: 'kept'; step: TargetEditStep }
  | { kind: 'retire'; ruleId: string; step: 'deactivate' | 'delete' };

/** How one step ended; `not-run` means it was never sent. */
export type MergeStepStatus = 'done' | 'rejected' | 'unknown' | 'not-run';

/** One step's outcome. */
export interface MergeStepReport {
  step: MergeStep;
  status: MergeStepStatus;
  /** The outcome as a code (`refused (403)`, `no answer`), never Okta's own text. */
  error?: string;
}

/**
 * What happened to one rule the merge set out to retire.
 *
 * - `retired`: Okta confirmed the delete.
 * - `refused`: Okta rejected the deactivate or the delete; the rule is still there.
 * - `unknown`: a deactivate or delete was not confirmed; it may have applied.
 * - `not-run`: the kept rule's save did not land, so no retire was attempted.
 */
export type RetireOutcome = 'retired' | 'refused' | 'unknown' | 'not-run';

/** One retired rule's outcome. */
export interface RetireReport {
  rule: RetireTarget;
  outcome: RetireOutcome;
  error?: string;
}

/**
 * What happened to the kept rule's groups.
 *
 * - `saved`: Okta confirmed the save.
 * - `untouched`: the plan had no edit: the kept rule already held every group.
 * - `rejected`: the save, or the pause before it, was refused; nothing changed.
 * - `unknown`: the save, or the pause before it, was not confirmed.
 */
export type KeptOutcome = 'saved' | 'untouched' | 'rejected' | 'unknown';

/**
 * Whether the kept rule ends as active or inactive as it was found.
 * `paused` means paused and the resume was refused or never sent; `unknown` means the
 * pause or the resume was not confirmed.
 */
export type KeptStatusOutcome = 'as-before' | 'paused' | 'unknown';

/** The result of {@link executeRuleMerge}. */
export type RuleMergeResult =
  /** Some rules could not be re-read, so nothing was written. */
  | { kind: 'unreadable'; unread: number; total: number }
  /** Okta's rules no longer match the confirmed plan; nothing was written. */
  | { kind: 'changed-since' }
  /** The fresh read makes the merge impossible; nothing was written. */
  | { kind: 'refused'; refusal: MergeRefusal }
  /** The writes ran. */
  | {
      kind: 'ran';
      plan: RuleMergePlan;
      steps: MergeStepReport[];
      kept: KeptOutcome;
      keptError?: string;
      keptStatus: KeptStatusOutcome;
      retired: RetireReport[];
      before: RuleTargetsState;
      after: RuleTargetsState;
      /** The history entry, or `null` when nothing was written. */
      entry: UndoAction | null;
      actor: Actor;
    };

/** The step label, for the running stage. Identifiers and counts only. */
export function stepLabel(step: MergeStep, plan: RuleMergePlan): string {
  if (step.kind === 'retire') {
    return step.step === 'deactivate' ? `Deactivate ${step.ruleId}` : `Retire ${step.ruleId}`;
  }
  if (step.step === 'pause') return `Deactivate ${plan.kept.id}`;
  if (step.step === 'resume') return `Activate ${plan.kept.id}`;
  const groups = `${plan.union.length} target group${plan.union.length === 1 ? '' : 's'}`;
  return plan.edit?.renamed
    ? `Save ${groups} and the new name on ${plan.kept.id}`
    : `Save ${groups} on ${plan.kept.id}`;
}

/** A stable key per step, for the step list. */
export function stepKey(step: MergeStep): string {
  return step.kind === 'kept' ? `kept:${step.step}` : `${step.ruleId}:${step.step}`;
}

/** The plan's writes, in run order. */
export function mergeSteps(plan: RuleMergePlan): MergeStep[] {
  const kept: MergeStep[] = (plan.edit?.steps ?? []).map((step) => ({ kind: 'kept', step }));
  const retire: MergeStep[] = plan.retire.flatMap((rule) => [
    ...(rule.status === 'ACTIVE'
      ? [{ kind: 'retire' as const, ruleId: rule.id, step: 'deactivate' as const }]
      : []),
    { kind: 'retire' as const, ruleId: rule.id, step: 'delete' as const },
  ]);
  return [...kept, ...retire];
}

/** A write that did not land, thrown so `runOperation` records it as rejected. */
class StepMiss extends Error {
  constructor(
    readonly result: Exclude<RuleUpdateResult | RuleLifecycleResult, { kind: 'saved' | 'done' }>,
  ) {
    super(result.error);
  }
}

/** Returned for a step whose precondition did not hold: nothing was sent. */
const NOT_RUN = 'not-run' as const;

/**
 * Read every rule in the set through the tracked runner.
 *
 * @returns The rules in request order, or how many could not be read.
 */
export async function readMergeSet(
  api: Pick<RuleMergeApi, 'getRawGroupRule' | 'runOperation'>,
  ruleIds: readonly string[],
): Promise<{ raws: OktaGroupRule[] } | { unread: number }> {
  const read = new Map<string, OktaGroupRule>();
  await api.runOperation('Re-read rules before merge', [...ruleIds], async (ruleId) => {
    const raw = await api.getRawGroupRule(ruleId);
    if (raw) read.set(ruleId, raw);
  });
  const raws = ruleIds.flatMap((id) => read.get(id) ?? []);
  return raws.length === ruleIds.length ? { raws } : { unread: ruleIds.length - raws.length };
}

/** Collapse a step's outcome from the batch result. */
function stepReports(
  outcome: BatchOutcome<MergeStep, MergeStep | typeof NOT_RUN>,
): MergeStepReport[] {
  return outcome.results.map((result) => {
    const step = result.item;
    if (result.status === 'skipped') return { step, status: 'not-run' };
    if (result.status === 'fulfilled') {
      return { step, status: result.value === NOT_RUN ? 'not-run' : 'done' };
    }
    const miss = result.error instanceof StepMiss ? result.error.result : null;
    return {
      step,
      // A throw that is not a classified miss is a write nobody confirmed.
      status: miss?.kind === 'failed' ? 'rejected' : 'unknown',
      error: stepOutcomeText(miss),
    };
  });
}

/** What happened to the kept rule's groups, from its step reports. */
function keptOutcome(plan: RuleMergePlan, steps: readonly MergeStepReport[]): KeptOutcome {
  if (!plan.edit) return 'untouched';
  const kept = steps.filter((s) => s.step.kind === 'kept');
  const pause = kept.find((s) => s.step.kind === 'kept' && s.step.step === 'pause');
  if (pause && pause.status !== 'done') return pause.status === 'unknown' ? 'unknown' : 'rejected';
  const save = kept.find((s) => s.step.kind === 'kept' && s.step.step === 'save');
  if (save?.status === 'done') return 'saved';
  return save?.status === 'unknown' ? 'unknown' : 'rejected';
}

/** Whether the kept rule ends active as it was found, from its step reports. */
function keptStatusOutcome(steps: readonly MergeStepReport[]): KeptStatusOutcome {
  const find = (name: TargetEditStep) =>
    steps.find((s) => s.step.kind === 'kept' && s.step.step === name);
  const pause = find('pause');
  if (!pause || pause.status === 'rejected' || pause.status === 'not-run') return 'as-before';
  if (pause.status === 'unknown') return 'unknown';
  const resume = find('resume');
  if (resume?.status === 'done') return 'as-before';
  return resume?.status === 'unknown' ? 'unknown' : 'paused';
}

/** Each retired rule's outcome, from its deactivate and delete reports. */
function retireReports(plan: RuleMergePlan, steps: readonly MergeStepReport[]): RetireReport[] {
  return plan.retire.map((rule) => {
    const own = steps.filter((s) => s.step.kind === 'retire' && s.step.ruleId === rule.id);
    const missed = own.find((s) => s.status === 'rejected' || s.status === 'unknown');
    if (missed) {
      return {
        rule,
        outcome: missed.status === 'rejected' ? 'refused' : 'unknown',
        error: missed.error,
      };
    }
    const deleted = own.find((s) => s.step.kind === 'retire' && s.step.step === 'delete');
    return { rule, outcome: deleted?.status === 'done' ? 'retired' : 'not-run' };
  });
}

/**
 * Re-read, check, write and record one merge.
 *
 * The steps:
 *
 * 1. **Re-read every rule in the set** through `coreApi.runOperation`.
 * 2. **Re-plan** from that read and compare it with the confirmed plan.
 * 3. **Write**, one step at a time through `runOperation`: the kept rule's pause, save,
 *    resume, then each retired rule's deactivate and delete (`DELETE` without `removeUsers`).
 *    A pause that does not land halts the run. A save that does not land still resumes the
 *    kept rule, and retires nothing, because a retire before the kept rule holds the groups
 *    would drop them. A retired rule whose deactivate does not land is not deleted. Each skip
 *    is reported as `not-run`, never as a failure.
 * 4. **Record** it: one non-undoable `CONSOLIDATE_RULE` history entry carrying the kept rule's
 *    old and new name, and one `merge_rules` audit entry with the resolved actor (a resolved
 *    email, or `null` with `actorResolution: 'unavailable'`).
 *
 * @param api - The Okta client slice (see {@link RuleMergeApi}).
 * @param request - What the reader asked to merge.
 * @param confirmed - The plan the confirm showed; the run refuses if Okta no longer matches it.
 * @param onStep - Called as each step starts (`active`) and settles.
 * @returns A {@link RuleMergeResult}. Never throws for an Okta outcome.
 */
export async function executeRuleMerge(
  api: RuleMergeApi,
  request: RuleMergeRequest,
  confirmed: RuleMergePlan,
  onStep?: (step: MergeStep, status: MergeStepStatus | 'active') => void,
): Promise<RuleMergeResult> {
  const startTime = Date.now();

  // 1. Re-read the whole set.
  const read = await readMergeSet(api, request.ruleIds);
  if ('unread' in read) {
    log.error('Rule merge refused: rules could not be re-read', { unread: read.unread });
    return { kind: 'unreadable', unread: read.unread, total: request.ruleIds.length };
  }

  // 2. Re-plan, and refuse anything the reader did not confirm.
  const planned = planRuleMerge({
    raws: read.raws,
    keptRuleId: request.keptRuleId,
    nextName: request.nextName,
    takenNames: request.takenNames,
  });
  if (planned.refusal !== null) {
    log.info('Rule merge refused', {
      keptRuleId: request.keptRuleId,
      refusal: planned.refusal.kind,
    });
    return { kind: 'refused', refusal: planned.refusal };
  }
  const plan = planned.plan;
  if (!isSameMerge(confirmed, plan)) {
    log.info('Rule merge refused: the rules changed since the review', {
      keptRuleId: request.keptRuleId,
    });
    return { kind: 'changed-since' };
  }

  // Attribution never gates the write; `getCurrentUser` never throws.
  const actor = await api.getCurrentUser();

  // 3. The writes, one at a time, with their preconditions held here.
  const keptId = plan.kept.id;
  let keptSaved = plan.edit === null;
  let savedRule: OktaGroupRule | null = null;
  const paused = new Set<string>();
  const outcome = await api.runOperation(
    'Merge duplicate rules',
    mergeSteps(plan),
    async (step): Promise<MergeStep | typeof NOT_RUN> => {
      if (step.kind === 'retire') {
        // Never retire before the kept rule holds the groups, and never delete
        // a rule whose pause did not land.
        const target = plan.retire.find((rule) => rule.id === step.ruleId);
        const needsPause = target?.status === 'ACTIVE';
        if (!keptSaved || (step.step === 'delete' && needsPause && !paused.has(step.ruleId))) {
          onStep?.(step, 'not-run');
          return NOT_RUN;
        }
      }
      onStep?.(step, 'active');
      const result =
        step.kind === 'retire'
          ? step.step === 'deactivate'
            ? await api.deactivateGroupRule(step.ruleId)
            : await api.deleteGroupRule(step.ruleId)
          : step.step === 'pause'
            ? await api.deactivateGroupRule(keptId)
            : step.step === 'save' && plan.edit
              ? await api.updateGroupRule(keptId, plan.edit.body)
              : await api.activateGroupRule(keptId);
      if (result.kind === 'saved' || result.kind === 'done') {
        if (result.kind === 'saved') {
          savedRule = result.rule;
          keptSaved = true;
        }
        if (step.kind === 'retire' && step.step === 'deactivate') paused.add(step.ruleId);
        onStep?.(step, 'done');
        return step;
      }
      onStep?.(step, result.kind === 'failed' ? 'rejected' : 'unknown');
      throw new StepMiss(result);
    },
    {
      concurrency: 1,
      // A kept-rule pause that did not land halts everything: the save is the
      // write Okta refuses on an active rule, and every retire waits on the save.
      stopOnError: (_error, step) => step.kind === 'kept' && step.step === 'pause',
    },
  );

  const steps = stepReports(outcome);
  for (const report of steps) {
    if (report.status === 'not-run') onStep?.(report.step, 'not-run');
  }
  const kept = keptOutcome(plan, steps);
  const keptStatus = keptStatusOutcome(steps);
  const retired = retireReports(plan, steps);
  // The miss that stopped the groups landing — the pause's or the save's, never the resume's.
  const keptMiss = steps.find(
    (s) =>
      s.step.kind === 'kept' &&
      s.step.step !== 'resume' &&
      (s.status === 'rejected' || s.status === 'unknown'),
  );

  const before: RuleTargetsState = { groupIds: plan.kept.groupIds, name: plan.kept.name };
  const fromOkta = savedRule as OktaGroupRule | null;
  const after: RuleTargetsState =
    kept === 'saved' && fromOkta
      ? { groupIds: fromOkta.actions?.assignUserToGroups?.groupIds ?? [], name: fromOkta.name }
      : kept === 'saved' || kept === 'unknown'
        ? { groupIds: [...plan.union], name: plan.edit?.name ?? plan.kept.name }
        : before;

  log.info('Rule merge finished', {
    keptRuleId: keptId,
    steps: steps.map((s) => `${stepKey(s.step)}:${s.status}`),
    kept,
    keptStatus,
  });

  // 4. Record. History when anything was written or may have been; the audit
  //    trail for every attempted write.
  const confirmedRetired = retired.filter((r) => r.outcome === 'retired');
  const unretired = retired.filter((r) => r.outcome !== 'retired');
  const wroteAnything =
    kept === 'saved' || kept === 'unknown' || retired.some((r) => r.outcome !== 'not-run');
  const clean = unretired.length === 0 && keptStatus === 'as-before' && kept !== 'unknown';

  let entry: UndoAction | null = null;
  if (wroteAnything) {
    const metadata: MergeRulesMetadata = {
      type: 'CONSOLIDATE_RULE',
      keptRuleId: keptId,
      before,
      after,
      retiredRules: confirmedRetired.map((r) => r.rule.snapshot),
      ...(unretired.length > 0
        ? { unretiredRules: unretired.map((r) => ({ id: r.rule.id, name: r.rule.name })) }
        : {}),
    };
    const renamed = after.name !== before.name ? ` (renamed from ${before.name})` : '';
    const count = plan.retire.length + 1;
    entry = await logAction(
      `Merged ${count} rules into ${after.name}${renamed}` +
        (unretired.length > 0 ? `; ${unretired.length} not retired` : ''),
      metadata,
      clean ? 'completed' : 'partial',
    );
  }

  const errors = steps.flatMap((s) => (s.error === undefined ? [] : [s.error]));
  const auditEntry: AuditLogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date(),
    action: 'merge_rules',
    groupId: after.groupIds[0] || 'multiple',
    groupName: after.name,
    performedBy: actor.kind === 'resolved' ? actor.email : null,
    actorResolution: actor.kind === 'resolved' ? 'resolved' : 'unavailable',
    affectedUsers: [],
    result: clean ? 'success' : wroteAnything ? 'partial' : 'failed',
    details: {
      usersSucceeded: 0,
      usersFailed: 0,
      // The re-reads plus every step that was sent.
      apiRequestCount: request.ruleIds.length + steps.filter((s) => s.status !== 'not-run').length,
      durationMs: Date.now() - startTime,
      ...(errors.length > 0 ? { errorMessages: errors } : {}),
    },
  };
  auditStore.logOperation(auditEntry).catch(() => {
    // Throws: an IndexedDB audit write; no Okta text. Fixed string only.
    log.error('Failed to log audit entry');
  });

  return {
    kind: 'ran',
    plan,
    steps,
    kept,
    ...(keptMiss?.error === undefined ? {} : { keptError: keptMiss.error }),
    keptStatus,
    retired,
    before,
    after,
    entry,
    actor,
  };
}
