/**
 * @module sidepanel/selection/verbs/ruleCondition
 * @description The two basket verbs behind the rule builder's Save: write an
 * edited definition (name, target groups, condition) onto an existing rule, and
 * create a new rule. Plus {@link conditionSaveAvailability}, the gate the
 * builder reads to decide whether Save is offered at all.
 *
 * ## Built per run, not registered
 *
 * Like `ruleTargets`, each is a **factory**: the builder rung builds the verb
 * from its draft, hands it a basket of the one rule (or `EMPTY_BASKET` for a
 * create), and runs it through `useVerbRun` / `VerbRunner`. Neither appears in
 * the Selection tab's Actions pane, which is why this module sits beside
 * `types.ts` rather than under `definitions/`.
 *
 * ## Measure, then write
 *
 * The edit's preflight re-reads the rule and plans the write
 * (`shared/rules/ruleEdit.planRuleEdit`) so the confirm quotes the real cost
 * (ADR-0007): four requests for an active rule (the run's own re-read, then
 * pause, save, resume), two for an inactive one, three when an inactive one is
 * also turned on. A rule whose name, groups or condition moved since the
 * builder loaded it refuses as `changed-since`. The create's preflight plans
 * without a read — nothing exists yet — and quotes one or two requests.
 *
 * Both preflights also read the admin roles of every target the save **adds**
 * (`ruleAdminTargets.adminPreflight`, through the draft's `checkAdminTargets`): a
 * group holding admin roles refuses the run, and a read Okta refused is stated
 * as not checked.
 *
 * The confirm states the predicted impact only from a preview run on the exact
 * text being saved (O2), and otherwise says no preview was run. Who leaves rests
 * on `conditionEditRemovesNonMatching`, withheld while it is pending.
 *
 * ## Reversible edit, audited create
 *
 * An edit records an undo-history entry and its results offer **Undo**, which
 * the host runs through `executeRuleEdit` too. A create is audit-only — the
 * confirm's reversal line says so. Nothing here logs; the executors log ids and
 * step outcomes only, never a name, a group id or an expression.
 */
import { planRuleCreate, planRuleEdit, ruleGroupIds, sameGroupSet } from '@/shared/rules/ruleEdit';
import type { BlockReason, RuleCreateStep, RuleEditStep } from '@/shared/rules/ruleEdit';
import {
  RULE_CONDITION_FACTS,
  conditionSaveNotice,
  type RuleConditionFacts,
} from '@/shared/rules/ruleConditionFacts';
import type { UndoAction } from '@/shared/undoTypes';
import type {
  RuleCreateInput,
  RuleCreateResult,
  RuleEditExpected,
  RuleEditInput,
  RuleEditResult,
} from '../../hooks/ruleEditRun';
import type {
  BasketVerb,
  StepStatus,
  VerbContext,
  VerbFollowUp,
  VerbOutcome,
  VerbPreflight,
  VerbRefusalCode,
} from './types';
import { changeLines, toStepStatus } from './ruleTargetsOutcome';
import { adminPreflight, type CheckAdminTargets } from './ruleAdminTargets';
import {
  CONDITION_BLOCK_SENTENCE,
  CONDITION_FOLLOW_UP_COPY,
  CONDITION_PAUSE_SENTENCE,
  conditionDriftLines,
  createStepLabel,
  describeConditionEdit,
  describeRuleCreate,
  editStepLabel,
  membershipLine,
  predictionLines,
  stepLinesOf,
  type DescribedConditionRun,
  type PreviewSummary,
  type RuleConditionFollowUpKind,
} from './ruleConditionOutcome';

/**
 * Why Save is withheld for a changed condition on an existing rule. A code; the
 * sentence is `conditionSaveNotice`.
 *
 * - `put-unverified` — whether Okta accepts an in-place condition change has not
 *   been verified (`putAcceptsExpressionChange` is pending).
 * - `put-refused` — verified: Okta does not accept it.
 */
export type ConditionSaveBlock = 'put-unverified' | 'put-refused';

/** Whether Save may be offered for a changed condition on an existing rule. */
export type ConditionSaveAvailability =
  { available: true } | { available: false; reason: ConditionSaveBlock };

/**
 * Whether the builder may offer Save for a changed condition on an **existing**
 * rule. A create does not depend on it — `POST` already ships — and neither does
 * a save that leaves the condition alone. While withheld, Save is omitted, never
 * shipped disabled; the builder offers Copy and states `conditionSaveNotice`.
 *
 * @param facts - Defaults to `RULE_CONDITION_FACTS`.
 */
export function conditionSaveAvailability(
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): ConditionSaveAvailability {
  const { state } = facts.putAcceptsExpressionChange;
  if (state.status === 'pending') return { available: false, reason: 'put-unverified' };
  return state.value ? { available: true } : { available: false, reason: 'put-refused' };
}

/** The staged edit an edit verb saves. */
export interface RuleConditionEditDraft {
  /** The rule's id. */
  ruleId: string;
  /** The rule as the builder loaded it. The run refuses if Okta no longer has it. */
  loaded: {
    name: string;
    groupIds: readonly string[];
    /** `null` for a rule loaded with no condition expression. */
    expression: string | null;
  };
  /** What changes. An omitted name or group list keeps what Okta holds. */
  next: { name?: string; groupIds?: readonly string[]; expression: string };
  /** Turn an inactive rule on after the save. */
  activate?: boolean;
  /** The preview the reader ran, if any. Quoted only when it matches `next.expression`. */
  prediction?: PreviewSummary | null;
  /** Display names for every group id either side mentions. Absent ids show as ids. */
  names?: Readonly<Record<string, string>>;
  /** Names of the other loaded rules, for the `name-taken` check. */
  takenNames?: readonly string[];
  /**
   * Read the admin roles of the targets this save adds, at preflight. Absent, the
   * confirm says nothing about admin roles.
   */
  checkAdminTargets?: CheckAdminTargets;
}

/** The new rule a create verb makes. */
export interface RuleCreateDraft {
  /** The rule's name. */
  name: string;
  /** Its target group ids. */
  groupIds: readonly string[];
  /** Its condition expression, sent exactly as given. */
  expression: string;
  /** Turn the rule on after creating it. */
  activate?: boolean;
  /** The preview the reader ran, if any. Quoted only when it matches `expression`. */
  prediction?: PreviewSummary | null;
  /** Display names for the target groups. Absent ids show as ids. */
  names?: Readonly<Record<string, string>>;
  /** Names of every loaded rule, for the `name-taken` check. */
  takenNames?: readonly string[];
  /** Read the admin roles of the rule's targets, at preflight. See the edit draft's. */
  checkAdminTargets?: CheckAdminTargets;
}

/** What a run settled into, for the host to act on. Codes only. */
export interface RuleConditionSettlement {
  /** The definition Okta now holds is the one this run asked for (or the rule was created). */
  saved: boolean;
  /** A write was sent or the rule was found changed: any loaded copy is stale. */
  stale: boolean;
  /**
   * Saved, and the rule is not on as asked: left paused, a resume or activation
   * Okta rejected, or one it did not confirm.
   */
  leftPaused: boolean;
  /** The rule's id — the edited rule, the created one, or `null` when none exists. */
  ruleId: string | null;
}

/** What a follow-up acts on. */
export interface RuleConditionFollowUpSubject {
  /** The history entry the run recorded as completed, for `undo`. */
  entry: UndoAction | null;
  /** The rule the follow-up acts on, or `null` when no rule is known to exist. */
  ruleId: string | null;
}

/** The side the builder rung supplies: the writes and what happens after. */
export interface RuleConditionVerbHost {
  /** Run one edit. `hooks/ruleEditRun.executeRuleEdit`, bound to the rung's client. */
  editRule: (input: RuleEditInput) => Promise<RuleEditResult>;
  /** Run one create. `hooks/ruleEditRun.executeRuleCreate`, bound to the rung's client. */
  createRule: (input: RuleCreateInput) => Promise<RuleCreateResult>;
  /** Called once a run (or a preflight that found the rule changed) settles. */
  settled: (settlement: RuleConditionSettlement) => void;
  /** Do a follow-up the reader chose from the results. */
  act: (kind: RuleConditionFollowUpKind, subject: RuleConditionFollowUpSubject) => void;
}

/** Options for {@link editRuleConditionVerb}. */
export interface RuleConditionVerbOptions {
  /** The facts to branch on; defaults to `RULE_CONDITION_FACTS`. For tests and stories. */
  facts?: RuleConditionFacts;
}

/** What a preflight hands its run. */
interface Payload<S extends string> {
  wasActive: boolean;
  steps: readonly S[];
  groupCount: number;
}

/** Narrow the opaque preflight payload back to a run's own. */
function isPayload<S extends string>(value: unknown): value is Payload<S> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'wasActive' in value &&
    'steps' in value &&
    'groupCount' in value
  );
}

/** The refusal code a plan's block maps to. */
function refusalCode(reason: BlockReason): VerbRefusalCode {
  switch (reason) {
    case 'unchanged':
      return 'nothing-to-do';
    case 'broken':
    case 'over-limit':
    case 'name-too-long':
      return 'not-allowed';
    default:
      return 'invalid-value';
  }
}

/** A refusal-only preflight. Nothing further will be spent. */
function refusal(code: VerbRefusalCode, message: string, lines: readonly string[] = []) {
  return {
    cost: { requests: 0, writes: 0 },
    items: 0,
    lines,
    refusal: { code, message },
  } satisfies VerbPreflight;
}

/** The described run as a {@link VerbOutcome}, its follow-ups bound to the host. */
function toOutcome(
  described: DescribedConditionRun,
  host: RuleConditionVerbHost,
  subject: RuleConditionFollowUpSubject,
): VerbOutcome {
  const followUps: VerbFollowUp[] = described.followUps.map((kind) => ({
    id: kind,
    ...CONDITION_FOLLOW_UP_COPY[kind],
    run: () => host.act(kind, subject),
  }));
  return {
    status: described.status,
    summary: described.summary,
    lines: described.lines,
    followUps,
  };
}

/**
 * Track step statuses and report them as {@link StepLine}s on every change.
 *
 * @returns The `onStep` to hand the executor, and `report` for the opening line.
 */
function stepReporter<S extends string>(
  context: VerbContext,
  steps: readonly S[],
  label: (step: S, status: StepStatus) => string,
) {
  const statuses = new Map<S, StepStatus>(steps.map((step) => [step, 'waiting']));
  const report = (message: string) =>
    context.report(
      message,
      stepLinesOf(
        [...statuses].map(([step, status]) => ({ step, status })),
        label,
      ),
    );
  const onStep = (step: S, status: Parameters<typeof toStepStatus>[0]) => {
    statuses.set(step, toStepStatus(status));
    report('');
  };
  return { report, onStep };
}

/**
 * The verb that saves an edited definition onto an existing rule.
 *
 * @param draft - See {@link RuleConditionEditDraft}.
 * @param host - See {@link RuleConditionVerbHost}.
 * @param options - See {@link RuleConditionVerbOptions}.
 *
 * @example
 * ```ts
 * if (conditionSaveAvailability().available) run.start(editRuleConditionVerb(draft, host));
 * ```
 */
export function editRuleConditionVerb(
  draft: RuleConditionEditDraft,
  host: RuleConditionVerbHost,
  { facts = RULE_CONDITION_FACTS }: RuleConditionVerbOptions = {},
): BasketVerb {
  const names = draft.names ?? {};
  const activate = draft.activate ?? false;
  const expected: RuleEditExpected = {
    groupIds: draft.loaded.groupIds,
    name: draft.loaded.name,
    expression: draft.loaded.expression,
  };
  const expressionEdited = draft.next.expression !== draft.loaded.expression;

  return {
    id: 'edit-rule-condition',
    label: 'Save rule',
    title: 'Save the edited condition, name and target groups to this rule',
    path: 'write',
    confirmTone: 'primary',
    reversal: 'You can undo this from the results, or later from the history.',
    needs: ['rule'],
    cost: () => ({ requests: 1, writes: 0 }),
    preflight: async (context) => {
      // Belt and braces: the builder omits Save while this is withheld.
      const availability = conditionSaveAvailability(facts);
      if (expressionEdited && !availability.available) {
        return refusal('not-allowed', conditionSaveNotice(facts) ?? '');
      }

      const raw = await context.api.getRawGroupRule(draft.ruleId);
      if (!raw) throw new Error('The rule could not be read, so nothing was changed.');

      const now = {
        groupIds: ruleGroupIds(raw),
        name: raw.name,
        expression: raw.conditions?.expression?.value ?? null,
      };
      if (
        !sameGroupSet(now.groupIds, expected.groupIds) ||
        now.name !== expected.name ||
        now.expression !== expected.expression
      ) {
        host.settled({ saved: false, stale: true, leftPaused: false, ruleId: draft.ruleId });
        return refusal(
          'changed-since',
          'This rule changed in Okta after this view loaded it, so nothing will be overwritten. Close this to see the rule as it is now.',
          conditionDriftLines(now, expected, names),
        );
      }

      const plan = planRuleEdit({
        raw,
        next: draft.next,
        takenNames: draft.takenNames,
        activate,
      });
      if (plan.blocked !== null) {
        return refusal(refusalCode(plan.blocked), CONDITION_BLOCK_SENTENCE[plan.blocked]);
      }
      const held = new Set(now.groupIds);
      const admin = await adminPreflight(
        draft.checkAdminTargets,
        plan.groupIds.filter((id) => !held.has(id)),
        names,
        facts,
      );
      if (admin.blocked) return refusal('not-allowed', admin.message, admin.lines);

      const turnsOn = !plan.steps.includes('pause') && plan.steps.includes('resume');
      const lines = [
        ...(plan.expressionChanged ? ['The rule’s condition is replaced with the one shown.'] : []),
        ...(plan.renamed ? [`The rule is renamed from ${raw.name} to ${plan.name}.`] : []),
        ...changeLines(now.groupIds, plan.groupIds, names),
        ...admin.lines,
        ...(plan.steps.includes('pause') ? [CONDITION_PAUSE_SENTENCE] : []),
        ...(turnsOn ? ['The rule is turned on after the save.'] : []),
        ...(plan.expression === null
          ? []
          : predictionLines(draft.prediction, {
              expression: plan.expression,
              groupIds: plan.groupIds,
              names,
            })),
        ...(plan.expressionChanged && plan.expression !== null
          ? [membershipLine(draft.prediction, plan.expression, plan.groupIds, facts)]
          : []),
      ];
      return {
        // The rule is one entity, however many writes it takes to change it.
        cost: { requests: plan.cost.requests, writes: 1 },
        items: 1,
        lines,
        payload: {
          wasActive: raw.status === 'ACTIVE',
          steps: plan.steps,
          groupCount: plan.groupIds.length,
        } satisfies Payload<RuleEditStep>,
      };
    },
    run: async (context, preflight) => {
      const payload = isPayload<RuleEditStep>(preflight?.payload)
        ? preflight.payload
        : { wasActive: false, steps: ['save'] as const, groupCount: 0 };
      const { report, onStep } = stepReporter(context, payload.steps, (step, status) =>
        editStepLabel(step, status, draft.ruleId),
      );
      report('Reading the rule again before saving…');

      const result = await host.editRule({
        ruleId: draft.ruleId,
        expected,
        next: draft.next,
        activate,
        takenNames: draft.takenNames,
        onStep,
      });

      const saved = result.kind === 'ran' && result.definition === 'saved';
      const described = describeConditionEdit(result, {
        ruleName: draft.loaded.name,
        wasActive: payload.wasActive,
        activate,
        names,
      });
      host.settled({
        saved,
        stale: result.kind === 'ran' || result.kind === 'changed-since',
        leftPaused: saved && described.status === 'partly-done',
        ruleId: draft.ruleId,
      });
      // Undo is offered only over an entry the history holds as completed.
      const entry = saved ? result.entry : null;
      return toOutcome(described, host, { entry, ruleId: draft.ruleId });
    },
  };
}

/**
 * The verb that creates a new group rule. Whether it is offered rests on no pending
 * fact — `POST` already ships; the facts override words only the admin-target line.
 *
 * @param draft - See {@link RuleCreateDraft}.
 * @param host - See {@link RuleConditionVerbHost}.
 * @param options - See {@link RuleConditionVerbOptions}.
 */
export function createRuleVerb(
  draft: RuleCreateDraft,
  host: RuleConditionVerbHost,
  { facts = RULE_CONDITION_FACTS }: RuleConditionVerbOptions = {},
): BasketVerb {
  const names = draft.names ?? {};
  const activate = draft.activate ?? false;

  return {
    id: 'create-rule',
    label: 'Create rule',
    title: 'Create a new group rule with this condition and these target groups',
    path: 'write',
    confirmTone: 'primary',
    reversal:
      'Creating a rule is recorded in the audit trail, not the history. Removing it again is a delete in Okta.',
    needs: [],
    cost: () => ({ requests: 0, writes: 0 }),
    preflight: async () => {
      const plan = planRuleCreate({
        name: draft.name,
        groupIds: draft.groupIds,
        expression: draft.expression,
        takenNames: draft.takenNames,
        activate,
      });
      if (plan.blocked !== null) {
        return refusal(refusalCode(plan.blocked), CONDITION_BLOCK_SENTENCE[plan.blocked]);
      }
      const admin = await adminPreflight(draft.checkAdminTargets, plan.groupIds, names, facts);
      if (admin.blocked) return refusal('not-allowed', admin.message, admin.lines);
      const turnsOn = plan.steps.includes('resume');
      const lines = [
        `Creates the rule ${plan.name}.`,
        ...(turnsOn
          ? ['The rule is turned on after it is created.', ...changeLines([], plan.groupIds, names)]
          : ['Okta creates the rule Inactive. It adds no one until it is activated.']),
        ...admin.lines,
        ...predictionLines(draft.prediction, {
          expression: plan.expression,
          groupIds: plan.groupIds,
          names,
        }),
      ];
      return {
        cost: { requests: plan.cost.requests, writes: 1 },
        items: 1,
        lines,
        payload: {
          wasActive: false,
          steps: plan.steps,
          groupCount: plan.groupIds.length,
        } satisfies Payload<RuleCreateStep>,
      };
    },
    run: async (context, preflight) => {
      const payload = isPayload<RuleCreateStep>(preflight?.payload)
        ? preflight.payload
        : { wasActive: false, steps: ['create'] as const, groupCount: draft.groupIds.length };
      const { report, onStep } = stepReporter(context, payload.steps, (step, status) =>
        createStepLabel(step, status, payload.groupCount),
      );
      report('Creating the rule…');

      const result = await host.createRule({
        name: draft.name,
        groupIds: draft.groupIds,
        expression: draft.expression,
        activate,
        takenNames: draft.takenNames,
        onStep,
      });

      const described = describeRuleCreate(result, { ruleName: draft.name.trim(), activate });
      const ruleId = result.kind === 'ran' ? (result.rule?.id ?? null) : null;
      const created = result.kind === 'ran' && result.created === 'created';
      host.settled({
        saved: created,
        stale: result.kind === 'ran',
        leftPaused: created && described.status === 'partly-done',
        ruleId,
      });
      return toOutcome(described, host, { entry: null, ruleId });
    },
  };
}
