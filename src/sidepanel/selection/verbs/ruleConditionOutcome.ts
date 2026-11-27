/**
 * @module sidepanel/selection/verbs/ruleConditionOutcome
 * @description The sentences a rule-condition save and a rule create state: the
 * confirm's predicted impact and membership consequence, the running stage's
 * step labels, and what the results say happened.
 *
 * Pure. Every function here reads a **code** — a {@link RuleEditResult}, a
 * {@link RuleCreateResult}, a preview's withheld reason, a fact's state — and
 * returns copy. Nothing reads a sentence back (`docs/claims.md`).
 *
 * The confirm's impact comes only from a preview the reader ran on the very
 * condition being saved. With no preview, or one run on different text, it says
 * so and predicts nothing. Who leaves rests on `conditionEditRemovesNonMatching`
 * in `shared/rules/ruleConditionFacts`: while that fact is pending the line
 * names the absence. An unconfirmed write is said as unconfirmed, never as
 * failed. Step labels carry ids and counts only — never a name or an expression.
 */
import { pluralize, type NounForms } from '@/shared/utils/plural';
import type { RuleRejection } from '../../hooks/useOktaApi/ruleWrites';
import { diffGroupIds, type BlockReason, type RuleCreateStep } from '@/shared/rules/ruleEdit';
import type { RuleEditStep } from '@/shared/rules/ruleEdit';
import type {
  GainLose,
  GainLoseWithheldReason,
  MemberLossUndeterminedReason,
} from '@/shared/rules/builder/preview/stepDown';
import {
  RULE_CONDITION_FACTS,
  conditionEditConsequence,
  nonMatchingConsequence,
  type RuleConditionFacts,
} from '@/shared/rules/ruleConditionFacts';
import type {
  RuleCreateResult,
  RuleEditExpected,
  RuleEditResult,
  RuleEditState,
} from '../../hooks/ruleEditRun';
import type { StepLine, StepStatus, VerbStatus } from './types';
import { BLOCK_SENTENCE, driftLines, joinNames } from './ruleTargetsOutcome';

const TARGET_GROUP: NounForms = { one: 'target group', other: 'target groups' };
const GROUP: NounForms = { one: 'group', other: 'groups' };
const USER: NounForms = { one: 'user', other: 'users' };
const PERSON: NounForms = { one: 'person', other: 'people' };
const MEMBER: NounForms = { one: 'member', other: 'members' };

/**
 * A next step the results may offer. A code; the label lives in
 * {@link CONDITION_FOLLOW_UP_COPY}.
 *
 * - `undo` — write the previous definition back (a recorded history entry).
 * - `resume` — turn the rule back on after a resume that did not land.
 * - `activate` — turn on a rule that was asked to turn on and did not.
 * - `review` — reload the rule (or the rule list) and look at what Okta holds.
 * - `back-to-edit` — close the results; the draft is still in the builder.
 * - `open-rule` — open the rule a create made.
 */
export type RuleConditionFollowUpKind =
  'undo' | 'resume' | 'activate' | 'review' | 'back-to-edit' | 'open-rule';

/** The control each follow-up renders as. */
export const CONDITION_FOLLOW_UP_COPY: Record<
  RuleConditionFollowUpKind,
  { label: string; tone: 'primary' | 'secondary'; icon?: 'refresh' | 'bolt' }
> = {
  undo: { label: 'Undo', tone: 'secondary', icon: 'refresh' },
  resume: { label: 'Activate rule', tone: 'primary', icon: 'bolt' },
  activate: { label: 'Activate rule', tone: 'primary', icon: 'bolt' },
  review: { label: 'Review rule', tone: 'secondary' },
  'back-to-edit': { label: 'Back to edit', tone: 'secondary' },
  'open-rule': { label: 'Open rule', tone: 'secondary' },
};

/** What the results say, as codes and copy. */
export interface DescribedConditionRun {
  status: VerbStatus;
  summary: string;
  lines: string[];
  followUps: RuleConditionFollowUpKind[];
}

/** Why a plan refuses, keyed by its code, worded for a whole-rule edit. */
export const CONDITION_BLOCK_SENTENCE: Record<BlockReason, string> = {
  ...BLOCK_SENTENCE,
  broken:
    'This rule is Broken. Okta accepts only a delete for a Broken rule, so this edit was not sent.',
  unchanged: 'Nothing changed. The name, target groups and condition match what Okta has.',
};

/** The pause sentence, shown in a confirm whose plan pauses the rule. */
export const CONDITION_PAUSE_SENTENCE =
  'This rule is deactivated while it is saved. Users who are new or changed in that time aren’t evaluated until it is active again.';

/** The impact the builder's preview found for one target group. */
export interface PreviewTargetImpact {
  /** The target group's id. */
  groupId: string;
  /** Joiners and leavers, from `shared/rules/builder/preview/stepDown.gainLose`. */
  gainLose: GainLose;
}

/**
 * A preview the reader ran, as the confirm quotes it. Built by the builder from
 * its step-down and per-target `gainLose`; cleared there on every edit.
 */
export interface PreviewSummary {
  /** The exact condition text the preview evaluated. Compared byte for byte. */
  expression: string;
  /** Users the preview evaluated. */
  checked: number;
  /** One entry per target group the preview compared. */
  targets: readonly PreviewTargetImpact[];
}

/** Why a joiner or leaver count is withheld, as the clause after the dash. */
export const WITHHELD_REASON: Record<GainLoseWithheldReason, string> = {
  'population-incomplete': 'the preview did not read every candidate user',
  'unevaluable-rows': 'some users could not be evaluated against this condition here',
  'status-scope-unverified': 'which user statuses Okta rules reach has not been verified',
  'members-incomplete': 'the group’s members were not read in full',
  'removal-unverified':
    'what Okta does with existing members after a condition change has not been verified',
  'removal-deferred-to-user-update':
    'Okta removes them at each user’s next profile update, not at reactivation',
  'okta-keeps-members': 'Okta keeps them in the group',
};

/** Why one member's departure is not predicted, as the clause after the dash. */
export const UNDETERMINED_REASON: Record<MemberLossUndeterminedReason, string> = {
  'membership-attribution-unknown': 'Okta did not say which rule added them',
  'rule-unevaluable-after': 'another rule on the group could not be evaluated for them',
};

/** The leaver reasons the membership consequence line already states. */
const REMOVAL_REASONS: ReadonlySet<GainLoseWithheldReason> = new Set([
  'removal-unverified',
  'removal-deferred-to-user-update',
  'okta-keeps-members',
]);

/** A group's name, or its id when no name was loaded. */
function nameOf(id: string, names: Readonly<Record<string, string>>): string {
  return names[id] ?? id;
}

/** The preview, when it applies to `expression`; `null` otherwise. */
function applicable(
  prediction: PreviewSummary | null | undefined,
  expression: string,
): PreviewSummary | null {
  return prediction && prediction.expression === expression ? prediction : null;
}

/** Input to {@link predictionLines}. */
export interface PredictionInput {
  /** The condition being saved. */
  expression: string;
  /** The target groups the save leaves, in plan order. */
  groupIds: readonly string[];
  /** Display names by id. */
  names: Readonly<Record<string, string>>;
}

/**
 * The confirm's predicted-impact lines: who joins and who leaves each target
 * group, each count asserted or withheld with its reason. With no preview, or
 * one run on different text, a single line says nothing is predicted and why.
 *
 * @param prediction - The preview, if one was run.
 * @param input - See {@link PredictionInput}.
 */
export function predictionLines(
  prediction: PreviewSummary | null | undefined,
  { expression, groupIds, names }: PredictionInput,
): string[] {
  if (!prediction) {
    return ['No preview was run, so who this change adds or removes is not predicted.'];
  }
  if (prediction.expression !== expression) {
    return [
      'The preview was run on a different condition, so who this change adds or removes is not predicted.',
    ];
  }
  const byGroup = new Map(prediction.targets.map((t) => [t.groupId, t.gainLose]));
  const lines = [`The preview checked ${pluralize(prediction.checked, USER)}.`];
  for (const id of groupIds) {
    const name = nameOf(id, names);
    const impact = byGroup.get(id);
    if (!impact) {
      lines.push(`${name}: not previewed, so who joins or leaves is not predicted.`);
      continue;
    }
    const { gain, lose } = impact;
    if (gain.state === 'withheld' && lose.state === 'withheld' && gain.reason === lose.reason) {
      lines.push(
        `${name}: who joins or leaves is not predicted — ${WITHHELD_REASON[gain.reason]}.`,
      );
      continue;
    }
    lines.push(
      gain.state === 'known'
        ? `${name}: ${gain.userIds.length === 0 ? 'no one joins' : `${pluralize(gain.userIds.length, PERSON)} ${gain.userIds.length === 1 ? 'joins' : 'join'}`}.`
        : `${name}: who joins is not predicted — ${WITHHELD_REASON[gain.reason]}.`,
    );
    if (lose.state === 'withheld') {
      if (!REMOVAL_REASONS.has(lose.reason)) {
        lines.push(`${name}: who leaves is not predicted — ${WITHHELD_REASON[lose.reason]}.`);
      }
      continue;
    }
    lines.push(
      `${name}: ${lose.leaving.length === 0 ? 'no one leaves' : `${pluralize(lose.leaving.length, PERSON)} ${lose.leaving.length === 1 ? 'leaves' : 'leave'}`}.`,
    );
    const tally = new Map<MemberLossUndeterminedReason, number>();
    for (const u of lose.undetermined) tally.set(u.reason, (tally.get(u.reason) ?? 0) + 1);
    for (const [reason, n] of tally) {
      lines.push(
        `${name}: whether ${pluralize(n, MEMBER)} ${n === 1 ? 'leaves' : 'leave'} is not predicted — ${UNDETERMINED_REASON[reason]}.`,
      );
    }
  }
  return lines;
}

/**
 * What a condition change does to people the rule already added. Counted only
 * when the preview predicted every target's leavers; otherwise the fact's
 * count-free sentence — which, while the fact is pending, names the absence.
 *
 * @param prediction - The preview, if one was run.
 * @param expression - The condition being saved.
 * @param groupIds - The target groups the save leaves.
 * @param facts - Defaults to `RULE_CONDITION_FACTS`.
 */
export function membershipLine(
  prediction: PreviewSummary | null | undefined,
  expression: string,
  groupIds: readonly string[],
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): string {
  const preview = applicable(prediction, expression);
  if (preview) {
    const leaving = new Set<string>();
    let complete = true;
    for (const id of groupIds) {
      const lose = preview.targets.find((t) => t.groupId === id)?.gainLose.lose;
      if (lose?.state !== 'predicted' || lose.undetermined.length > 0) {
        complete = false;
        break;
      }
      for (const userId of lose.leaving) leaving.add(userId);
    }
    if (complete) return nonMatchingConsequence(leaving.size, facts);
  }
  return conditionEditConsequence(facts);
}

/**
 * The running stage's label for one edit step.
 *
 * @param step - Which write.
 * @param status - Where it stands.
 * @param ruleId - The rule's id — identifiers only.
 */
export function editStepLabel(step: RuleEditStep, status: StepStatus, ruleId: string): string {
  switch (step) {
    case 'pause':
      return {
        waiting: `Deactivate ${ruleId}`,
        active: `Deactivating ${ruleId}…`,
        done: `Deactivated ${ruleId}`,
        unknown: `Deactivating ${ruleId} — Okta didn’t confirm it`,
        rejected: `Okta didn’t deactivate ${ruleId}`,
      }[status];
    case 'save':
      return {
        waiting: `Save ${ruleId}`,
        active: `Saving ${ruleId}…`,
        done: `Saved ${ruleId}`,
        unknown: `Saving ${ruleId} — Okta didn’t confirm it`,
        rejected: `Okta rejected the save of ${ruleId}`,
      }[status];
    case 'resume':
      return {
        waiting: 'Activate — starts after the save',
        active: `Activating ${ruleId}…`,
        done: `Activated ${ruleId}`,
        unknown: `Activating ${ruleId} — Okta didn’t confirm it`,
        rejected: `Okta didn’t activate ${ruleId}`,
      }[status];
  }
}

/**
 * The running stage's label for one create step. The rule has no id until
 * Okta returns one, so the labels name the step alone.
 *
 * @param step - Which write.
 * @param status - Where it stands.
 * @param groupCount - How many target groups the create sends.
 */
export function createStepLabel(
  step: RuleCreateStep,
  status: StepStatus,
  groupCount: number,
): string {
  const groups = pluralize(groupCount, TARGET_GROUP);
  if (step === 'create') {
    return {
      waiting: `Create the rule with ${groups}`,
      active: `Creating the rule with ${groups}…`,
      done: `Created the rule with ${groups}`,
      unknown: 'Creating the rule — Okta didn’t confirm it',
      rejected: 'Okta rejected the rule',
    }[status];
  }
  return {
    waiting: 'Activate — starts after the create',
    active: 'Turning the rule on…',
    done: 'Turned the rule on',
    unknown: 'Turning the rule on — Okta didn’t confirm it',
    rejected: 'Okta didn’t turn the rule on',
  }[status];
}

/**
 * A step list as it stands.
 *
 * @param steps - Each planned step and where it stands, in run order.
 * @param label - The label for one step at one status.
 */
export function stepLinesOf<S extends string>(
  steps: readonly { step: S; status: StepStatus }[],
  label: (step: S, status: StepStatus) => string,
): StepLine[] {
  return steps.map(({ step, status }) => ({ id: step, label: label(step, status), status }));
}

/**
 * What a rule holds now against what the builder loaded, for a refusal.
 *
 * @param now - The rule as just read.
 * @param expected - What the builder loaded.
 * @param names - Display names by id.
 */
export function conditionDriftLines(
  now: RuleEditState,
  expected: RuleEditExpected,
  names: Readonly<Record<string, string>>,
): string[] {
  const lines = driftLines(now, expected, 'This view loaded', names);
  if (expected.expression !== undefined && now.expression !== expected.expression) {
    lines.push('The condition was edited in Okta since.');
  }
  return lines;
}

/**
 * The line a structured rejection earns, in our words. Never Okta's text: its
 * `errorCauses` are prose, and a 400 does not say which field failed.
 */
function rejectionLines(rejection: RuleRejection | undefined): string[] {
  return rejection === 'validation'
    ? [
        'Okta’s validation refused it (400). Check the rule’s name, its expression and its target groups.',
      ]
    : [];
}

/** The sentence for a rule whose definition was saved and that is not on as asked. */
function notOnLine(
  state: 'paused' | 'unknown' | 'activation-rejected' | 'activation-unknown',
): string {
  switch (state) {
    case 'paused':
      return 'Okta rejected activating the rule again, so it is inactive and adds no one until it is activated.';
    case 'unknown':
      return 'Okta didn’t confirm activating the rule again. Activate rule turns it on whether or not that landed.';
    case 'activation-rejected':
      return 'Okta rejected turning the rule on, so it is Inactive and adds no one until it is activated.';
    case 'activation-unknown':
      return 'Okta didn’t confirm turning the rule on. Activate rule turns it on whether or not that landed.';
  }
}

/** Input to {@link describeConditionEdit}. */
export interface DescribeConditionEditInput {
  /** The rule's name as loaded. */
  ruleName: string;
  /** Whether the rule was active when the preflight read it. */
  wasActive: boolean;
  /** Whether the run asked an inactive rule to turn on. */
  activate: boolean;
  /** Display names by id. */
  names: Readonly<Record<string, string>>;
}

/** The past-tense lines for what a saved edit changed. */
function changedLines(
  before: RuleEditState,
  after: RuleEditState,
  expressionChanged: boolean,
  names: Readonly<Record<string, string>>,
): string[] {
  const lines: string[] = [];
  if (expressionChanged) lines.push('The condition was replaced.');
  if (after.name !== before.name) lines.push(`Renamed from ${before.name} to ${after.name}.`);
  const { added, removed } = diffGroupIds(before.groupIds, after.groupIds);
  if (added.length > 0) {
    lines.push(`${pluralize(added.length, GROUP)} added: ${joinNames(added, names)}.`);
  }
  if (removed.length > 0) {
    lines.push(`${pluralize(removed.length, GROUP)} removed: ${joinNames(removed, names)}.`);
  }
  return lines;
}

/**
 * What an edit's results say.
 *
 * @param result - What `executeRuleEdit` reported.
 * @param input - See {@link DescribeConditionEditInput}.
 */
export function describeConditionEdit(
  result: RuleEditResult,
  { ruleName, wasActive, activate, names }: DescribeConditionEditInput,
): DescribedConditionRun {
  switch (result.kind) {
    case 'unreadable':
      return {
        status: 'refused',
        summary: 'Nothing changed. The rule could not be read before saving, so nothing was sent.',
        lines: [],
        followUps: ['back-to-edit'],
      };
    case 'changed-since':
      return {
        status: 'refused',
        summary:
          'Nothing changed. This rule changed in Okta after this view loaded it, so nothing was overwritten.',
        lines: conditionDriftLines(result.current, result.expected, names),
        followUps: ['review', 'back-to-edit'],
      };
    case 'blocked':
      return {
        status: 'refused',
        summary: CONDITION_BLOCK_SENTENCE[result.reason],
        lines: [],
        followUps: ['back-to-edit'],
      };
    case 'ran':
      break;
  }

  const { before, after, ruleStatus, steps, definition, entry, expressionChanged } = result;
  const pause = steps.find((s) => s.step === 'pause');
  const save = steps.find((s) => s.step === 'save');
  const resume = steps.find((s) => s.step === 'resume');
  // An inactive rule asked to turn on whose activation did not land.
  const activationMissed =
    !pause &&
    activate &&
    resume !== undefined &&
    resume.status !== 'done' &&
    definition !== 'unchanged';
  const what = expressionChanged ? `the condition on ${ruleName}` : ruleName;

  if (definition === 'saved') {
    const lines = changedLines(before, after, expressionChanged, names);
    const undo: RuleConditionFollowUpKind[] = entry ? ['undo'] : [];
    if (activationMissed) {
      return {
        status: 'partly-done',
        summary: `Saved ${what}. ${notOnLine(resume.status === 'unknown' ? 'activation-unknown' : 'activation-rejected')}`,
        lines,
        followUps: ['activate', ...undo],
      };
    }
    if (ruleStatus === 'paused' || ruleStatus === 'unknown') {
      return {
        status: 'partly-done',
        summary: `Saved ${what}. ${notOnLine(ruleStatus)}`,
        lines,
        followUps: ['resume', ...undo],
      };
    }
    return {
      status: 'done',
      summary:
        ruleStatus === 'activated' ? `Saved ${what} and turned the rule on.` : `Saved ${what}.`,
      lines,
      followUps: undo,
    };
  }

  const resumeFollowUp: RuleConditionFollowUpKind[] =
    ruleStatus === 'paused' || ruleStatus === 'unknown' ? ['resume'] : [];

  if (definition === 'unknown') {
    return {
      status: 'partly-done',
      summary: `Okta didn’t confirm saving ${ruleName}, so whether it changed is not known. Review rule reloads it and shows what Okta holds.`,
      lines: ruleStatus === 'paused' || ruleStatus === 'unknown' ? [notOnLine(ruleStatus)] : [],
      followUps: [...resumeFollowUp, 'review'],
    };
  }

  // Nothing was saved. Say which write stopped it.
  if (pause && pause.status !== 'done') {
    return pause.status === 'unknown'
      ? {
          status: 'partly-done',
          summary:
            'Nothing was saved. Okta didn’t confirm deactivating the rule, so the edit was not sent. Activate rule turns it back on whether or not the deactivation landed.',
          lines: [],
          followUps: ['resume', 'back-to-edit'],
        }
      : {
          status: 'partly-done',
          summary: 'Nothing changed. Okta didn’t deactivate the rule, so the edit was not sent.',
          lines: [],
          followUps: ['back-to-edit'],
        };
  }

  const tail =
    ruleStatus === 'paused' || ruleStatus === 'unknown'
      ? `. ${notOnLine(ruleStatus)}`
      : ` and is ${wasActive ? 'Active' : 'Inactive'}.`;
  return {
    status: 'partly-done',
    summary: `Nothing changed. Okta rejected the edit, and the rule keeps its previous definition${tail}`,
    lines: rejectionLines(save?.rejection),
    followUps: ['back-to-edit', ...resumeFollowUp],
  };
}

/** Input to {@link describeRuleCreate}. */
export interface DescribeRuleCreateInput {
  /** The new rule's name. */
  ruleName: string;
  /** Whether the run asked for the rule to be turned on. */
  activate: boolean;
}

/**
 * What a create's results say.
 *
 * @param result - What `executeRuleCreate` reported.
 * @param input - See {@link DescribeRuleCreateInput}.
 */
export function describeRuleCreate(
  result: RuleCreateResult,
  { ruleName, activate }: DescribeRuleCreateInput,
): DescribedConditionRun {
  if (result.kind === 'blocked') {
    return {
      status: 'refused',
      summary: CONDITION_BLOCK_SENTENCE[result.reason],
      lines: [],
      followUps: ['back-to-edit'],
    };
  }
  switch (result.created) {
    case 'not-created':
      return {
        status: 'partly-done',
        summary: `Nothing was created. Okta rejected the rule ${ruleName}.`,
        lines: rejectionLines(result.steps.find((s) => s.step === 'create')?.rejection),
        followUps: ['back-to-edit'],
      };
    case 'unknown':
      return {
        status: 'partly-done',
        summary: `Okta didn’t confirm creating ${ruleName}, so whether it exists is not known. Review rule reloads the rules and shows what Okta holds.`,
        lines: [],
        followUps: ['review'],
      };
    case 'created':
      break;
  }
  if (result.ruleStatus === 'active') {
    return {
      status: 'done',
      summary: `Created ${ruleName} and turned it on.`,
      lines: [],
      followUps: ['open-rule'],
    };
  }
  if (!activate) {
    return {
      status: 'done',
      summary: `Created ${ruleName}. It is Inactive and adds no one until it is activated.`,
      lines: [],
      followUps: ['open-rule'],
    };
  }
  return {
    status: 'partly-done',
    summary: `Created ${ruleName}. ${notOnLine(result.ruleStatus === 'unknown' ? 'activation-unknown' : 'activation-rejected')}`,
    lines: [],
    followUps: ['activate', 'open-rule'],
  };
}
