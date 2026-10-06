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
 * {@link executeRuleTargetWrite} is the whole sequence as a plain function. It
 * is a target-and-name view of `executeRuleEdit` (`./ruleEditRun`), which owns
 * the steps for every in-place rule write — a condition edit included — so
 * this edit and a condition edit cannot drift apart.
 *
 * Every step answers in three states (`done` | `rejected` | `unknown`); an
 * `unknown` may have applied and is never reported as a rejection. The log
 * carries the rule id and step outcomes only — no name, no group id.
 */

import { useCallback } from 'react';
import type { RuleTargetsState, UndoAction } from '../../shared/undoTypes';
import type { Actor } from './useOktaApi/core';
import type { AlertMessageData } from '../components/shared/AlertMessage';
import type { BlockReason, TargetEditStep } from '../../shared/rules/ruleTargets';
import {
  executeRuleEdit,
  type DefinitionOutcome,
  type RuleEditApi,
  type RuleEditState,
  type RuleStatusOutcome,
  type RuleStepReport,
  type StepStatus,
} from './ruleEditRun';
import { useActorNotice } from './useActorNotice';

export type { RuleStatusOutcome, StepStatus } from './ruleEditRun';

/** The slice of the Okta client an edit needs. */
export type RuleTargetWriteApi = RuleEditApi;

/** One step's outcome, in run order. */
export type StepReport = RuleStepReport<TargetEditStep>;

/**
 * What happened to the rule's target groups.
 *
 * - `saved`     — Okta confirmed the save.
 * - `unchanged` — the save was rejected or never sent; the groups are as found.
 * - `unknown`   — the save was sent and not confirmed; it may have applied.
 */
export type GroupsOutcome = DefinitionOutcome;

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

/** The groups and name of a state — this edit never reports the expression. */
function targetsOf(state: RuleEditState): RuleTargetsState {
  return { groupIds: state.groupIds, name: state.name };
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
  // No expression in `expected` or `next`: the condition is neither checked nor
  // changed, so the edit records as `UPDATE_RULE_TARGETS`.
  const result = await executeRuleEdit(api, {
    ruleId: input.ruleId,
    expected: { groupIds: input.expectedGroupIds, name: input.expectedName },
    next: { groupIds: input.nextGroupIds, name: input.nextName },
    takenNames: input.takenNames,
    undoOfActionId: input.undoOfActionId,
    onStep: input.onStep,
  });

  switch (result.kind) {
    case 'unreadable':
    case 'blocked':
      return result;
    case 'changed-since':
      return {
        kind: 'changed-since',
        current: targetsOf(result.current),
        expected: { groupIds: result.expected.groupIds, name: result.expected.name },
        added: result.added,
        removed: result.removed,
        nameChanged: result.nameChanged,
      };
    case 'ran':
      return {
        kind: 'ran',
        steps: result.steps,
        groups: result.definition,
        ruleStatus: result.ruleStatus,
        before: targetsOf(result.before),
        after: targetsOf(result.after),
        entry: result.entry,
        actor: result.actor,
      };
  }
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
