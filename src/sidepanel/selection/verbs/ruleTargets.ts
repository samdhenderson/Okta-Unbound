/**
 * @module sidepanel/selection/verbs/ruleTargets
 * @description The two basket verbs behind the rule card's *Edit groups*: save
 * a staged change to one rule's target groups, and undo a saved one.
 *
 * ## Built per run, not registered
 *
 * Every other verb is a constant the panes list from a registry. These two act
 * on a draft the reader staged in the rule card — which groups, against which
 * starting list — and that draft is not something a basket can hold. So each is
 * a **factory**: the rule rung builds the verb from its draft, hands it a basket
 * of exactly that one rule (`selection/cohortBasket.ruleBasket`), and runs it
 * through the same `useVerbRun` / `VerbRunner` every verb uses. Neither appears
 * in the Selection tab's Actions pane — which is why this module sits beside
 * `types.ts` rather than under `definitions/`, every module of which the
 * registry globs and registers.
 *
 * ## Measure, then write
 *
 * The preflight re-reads the rule and plans the write
 * (`shared/rules/ruleTargets.planTargetEdit`) so the confirm quotes the real
 * cost: four requests for an active rule (the run's own re-read, then pause,
 * save, resume), two for an inactive one. A rule whose groups moved since the
 * card loaded them refuses as `changed-since` — the run would refuse it anyway,
 * and the reader should not be asked to agree to a write that will not happen.
 *
 * ## Reversible, so it confirms in `primary`
 *
 * An edit records an `UPDATE_RULE_TARGETS` history entry, and the results offer
 * **Undo**, which is the second verb here: the same edit with the previous list,
 * through its own confirm, refusing if the rule changed after the edit
 * (`hooks/useUndoAction`). The Audit log's Undo runs that same path.
 */
import { planTargetEdit, ruleGroupIds, sameGroupSet } from '@/shared/rules/ruleTargets';
import type { TargetEditStep } from '@/shared/rules/ruleTargets';
import type { UndoAction, UpdateRuleTargetsMetadata } from '@/shared/undoTypes';
import type { RuleTargetWriteInput, RuleTargetWriteResult } from '../../hooks/useRuleTargetWrite';
import type { UndoOutcome } from '../../hooks/useUndoAction';
import type {
  BasketVerb,
  StepStatus,
  VerbContext,
  VerbFollowUp,
  VerbOutcome,
  VerbPreflight,
} from './types';
import {
  BLOCK_SENTENCE,
  FOLLOW_UP_COPY,
  PAUSE_SENTENCE,
  changeLines,
  describeTargetUndo,
  describeTargetWrite,
  driftLines,
  stepLines,
  toStepStatus,
  type DescribedRun,
  type RuleTargetFollowUpKind,
} from './ruleTargetsOutcome';

/** The staged change an edit verb saves. */
export interface TargetEditDraft {
  /** The rule's id. */
  ruleId: string;
  /** The rule's name, for the results. */
  ruleName: string;
  /** The target groups the card loaded — the run refuses if Okta no longer has them. */
  currentGroupIds: readonly string[];
  /** The target groups to save. */
  nextGroupIds: readonly string[];
  /** Display names for every id either list mentions. */
  names: Readonly<Record<string, string>>;
}

/** What a run settled into, for the host to act on. Codes only. */
export interface RuleTargetSettlement {
  /** The groups Okta now holds are the ones this run asked for. */
  saved: boolean;
  /** A write was sent or the rule was found changed: the loaded copy is stale. */
  stale: boolean;
  /** The groups were saved and the rule was left paused or unconfirmed. */
  leftPaused: boolean;
}

/** The side the rung supplies: the write, the undo, and what happens after. */
export interface RuleTargetVerbHost {
  /** Run one edit. `hooks/useRuleTargetWrite`'s `writeTargets`. */
  writeTargets: (input: RuleTargetWriteInput) => Promise<RuleTargetWriteResult>;
  /** Undo one history entry. `hooks/useUndoAction`'s `undo`. */
  undo: (action: UndoAction) => Promise<UndoOutcome>;
  /** Called once a run (or a preflight that found the rule changed) settles. */
  settled: (settlement: RuleTargetSettlement) => void;
  /**
   * Do a follow-up the reader chose from the results. `entry` is the history
   * entry the run recorded, for `undo`.
   */
  act: (kind: RuleTargetFollowUpKind, entry: UndoAction | null) => void;
}

/** What the edit preflight hands its run. */
interface EditPayload {
  wasActive: boolean;
  steps: readonly TargetEditStep[];
  groupCount: number;
}

/** Narrow the opaque preflight payload back to the edit's own. */
function isEditPayload(value: unknown): value is EditPayload {
  return (
    typeof value === 'object' &&
    value !== null &&
    'wasActive' in value &&
    'steps' in value &&
    'groupCount' in value
  );
}

/** A refusal-only preflight. */
function refusal(
  code: NonNullable<VerbPreflight['refusal']>['code'],
  message: string,
  lines: readonly string[] = [],
): VerbPreflight {
  // Nothing further will be spent: the read that found the refusal is behind us.
  return { cost: { requests: 0, writes: 0 }, items: 0, lines, refusal: { code, message } };
}

/** The described run as a {@link VerbOutcome}, its follow-ups bound to the host. */
function toOutcome(
  described: DescribedRun,
  host: RuleTargetVerbHost,
  entry: UndoAction | null,
): VerbOutcome {
  const followUps: VerbFollowUp[] = described.followUps.map((kind) => ({
    id: kind,
    ...FOLLOW_UP_COPY[kind],
    run: () => host.act(kind, entry),
  }));
  return {
    status: described.status,
    summary: described.summary,
    lines: described.lines,
    followUps,
  };
}

/**
 * Read the rule, check it still has `expected`, and plan the move to `next`.
 *
 * @returns A refusal preflight, or the plan and the rule's fresh state.
 */
async function measure(
  context: VerbContext,
  host: RuleTargetVerbHost,
  ruleId: string,
  expected: { groupIds: readonly string[]; name?: string },
  next: { groupIds: readonly string[]; name?: string },
  drift: { message: string; leftPhrase: string },
  names: Readonly<Record<string, string>>,
): Promise<VerbPreflight> {
  const raw = await context.api.getRawGroupRule(ruleId);
  if (!raw) throw new Error('The rule could not be read, so nothing was changed.');

  const now = { groupIds: ruleGroupIds(raw), name: raw.name };
  const moved =
    !sameGroupSet(now.groupIds, expected.groupIds) ||
    (expected.name !== undefined && now.name !== expected.name);
  if (moved) {
    host.settled({ saved: false, stale: true, leftPaused: false });
    return refusal(
      'changed-since',
      drift.message,
      driftLines(now, expected, drift.leftPhrase, names),
    );
  }

  const plan = planTargetEdit({ raw, nextGroupIds: next.groupIds, nextName: next.name });
  if (plan.blocked !== null) {
    return refusal(
      plan.blocked === 'unchanged' ? 'nothing-to-do' : 'invalid-value',
      BLOCK_SENTENCE[plan.blocked],
    );
  }

  const pauses = plan.steps.includes('pause');
  return {
    // The rule is one entity, however many writes it takes to change it.
    cost: { requests: plan.cost.requests, writes: 1 },
    items: 1,
    lines: [
      ...changeLines(now.groupIds, plan.groupIds, names),
      ...(pauses ? [PAUSE_SENTENCE] : []),
    ],
    payload: {
      wasActive: raw.status === 'ACTIVE',
      steps: plan.steps,
      groupCount: plan.groupIds.length,
    } satisfies EditPayload,
  };
}

/**
 * The verb that saves a staged change to one rule's target groups.
 *
 * @param draft - The staged change. See {@link TargetEditDraft}.
 * @param host - See {@link RuleTargetVerbHost}.
 *
 * @example
 * ```ts
 * run.start(editRuleTargetsVerb(draftFrom(edit), host));
 * ```
 */
export function editRuleTargetsVerb(draft: TargetEditDraft, host: RuleTargetVerbHost): BasketVerb {
  return {
    id: 'edit-rule-targets',
    label: 'Save groups',
    title: 'Edit target groups',
    path: 'write',
    confirmTone: 'primary',
    reversal: 'You can undo this from the results, or later by editing the groups back.',
    needs: ['rule'],
    cost: () => ({ requests: 1, writes: 0 }),
    preflight: (context) =>
      measure(
        context,
        host,
        draft.ruleId,
        { groupIds: draft.currentGroupIds },
        { groupIds: draft.nextGroupIds },
        {
          message:
            'This rule’s target groups changed in Okta after this view loaded them, so nothing will be overwritten. Close this to see the groups it has now.',
          leftPhrase: 'This view loaded',
        },
        draft.names,
      ),
    run: async (context, preflight) => {
      const payload = isEditPayload(preflight?.payload)
        ? preflight.payload
        : { wasActive: false, steps: ['save'] as const, groupCount: draft.nextGroupIds.length };

      const statuses = new Map<TargetEditStep, StepStatus>(
        payload.steps.map((step) => [step, 'waiting']),
      );
      const report = (message: string) =>
        context.report(
          message,
          stepLines(
            [...statuses].map(([step, status]) => ({ step, status })),
            draft.ruleId,
            payload.groupCount,
          ),
        );
      report('Reading the rule again before saving…');

      let pausedAt: number | undefined;
      let pausedMs: number | undefined;
      const result = await host.writeTargets({
        ruleId: draft.ruleId,
        expectedGroupIds: draft.currentGroupIds,
        nextGroupIds: draft.nextGroupIds,
        onStep: (step, status) => {
          statuses.set(step, toStepStatus(status));
          if (status === 'done' && step === 'pause') pausedAt = Date.now();
          if (status === 'done' && step === 'resume' && pausedAt !== undefined) {
            pausedMs = Date.now() - pausedAt;
          }
          report('');
        },
      });

      host.settled({
        saved: result.kind === 'ran' && result.groups === 'saved',
        stale: result.kind === 'ran' || result.kind === 'changed-since',
        leftPaused:
          result.kind === 'ran' && result.groups === 'saved' && result.ruleStatus !== 'as-before',
      });

      const described = describeTargetWrite(result, {
        ruleName: draft.ruleName,
        wasActive: payload.wasActive,
        names: draft.names,
        pausedMs,
      });
      // Undo is offered only over an entry the history holds as completed —
      // the only status `useUndoAction` will reverse.
      const entry = result.kind === 'ran' && result.groups === 'saved' ? result.entry : null;
      return toOutcome(described, host, entry);
    },
  };
}

/** The history entry an undo verb reverses. */
export interface TargetUndoSubject {
  /** The entry, as `useRuleTargetWrite` recorded it. */
  entry: UndoAction;
  /** Its metadata, already narrowed. */
  metadata: UpdateRuleTargetsMetadata;
  /** Display names for every id either side mentions. */
  names: Readonly<Record<string, string>>;
}

/**
 * The verb that undoes one saved target-group edit: the same edit with the
 * previous list, through its own confirm.
 *
 * @param subject - See {@link TargetUndoSubject}.
 * @param host - See {@link RuleTargetVerbHost}.
 */
export function undoRuleTargetsVerb(
  subject: TargetUndoSubject,
  host: RuleTargetVerbHost,
): BasketVerb {
  const { entry, metadata, names } = subject;
  return {
    id: 'undo-rule-targets',
    label: 'Undo edit',
    title: 'Undo the target-group edit',
    path: 'write',
    confirmTone: 'primary',
    reversal: 'The undo is an edit of its own, recorded in the history beside the first.',
    needs: ['rule'],
    cost: () => ({ requests: 1, writes: 0 }),
    preflight: (context) =>
      measure(
        context,
        host,
        metadata.ruleId,
        metadata.after,
        metadata.before,
        {
          message:
            'This rule changed after your edit, so nothing will be overwritten. Close this to see the groups it has now.',
          leftPhrase: 'Your edit left',
        },
        names,
      ),
    run: async (context) => {
      context.report('Writing the previous groups back…');
      const outcome = await host.undo(entry);
      host.settled({
        saved: outcome.kind === 'undone',
        stale: outcome.kind !== 'not-undoable' && outcome.kind !== 'already-undone',
        leftPaused: outcome.kind === 'undone' && outcome.ruleStatus !== undefined,
      });
      return toOutcome(
        describeTargetUndo(outcome, metadata.before.name, metadata.after, names),
        host,
        null,
      );
    },
  };
}
