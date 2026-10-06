/**
 * @module sidepanel/selection/verbs/ruleTargetsOutcome
 * @description The sentences a rule-target edit (and its undo) states: the
 * confirm's per-group lines, the running stage's step labels, and what the
 * results say happened.
 *
 * Pure. Every function here reads a **code** — a {@link RuleTargetWriteResult},
 * an {@link UndoOutcome}, a step status — and returns copy. Nothing reads a
 * sentence back, so the copy can be rewritten without moving a gate
 * (`docs/claims.md`).
 *
 * An unconfirmed write is said as unconfirmed, never as failed: a save Okta did
 * not confirm may have landed, and a reader told it was rejected would retry
 * something that is already there. The member-consequence lines come from
 * `shared/rules/ruleTargetFacts`, which holds both variants of every fact still
 * pending verification.
 */
import { pluralize, type NounForms } from '@/shared/utils/plural';
import { diffGroupIds, type BlockReason, type TargetEditStep } from '@/shared/rules/ruleTargets';
import { additionConsequence, removalConsequence } from '@/shared/rules/ruleTargetFacts';
import type { RuleTargetsState } from '@/shared/undoTypes';
import type {
  RuleTargetWriteResult,
  StepStatus as WriteStepStatus,
} from '../../hooks/useRuleTargetWrite';
import type { UndoOutcome } from '../../hooks/useUndoAction';
import type { StepLine, StepStatus, VerbStatus } from './types';

const TARGET_GROUP: NounForms = { one: 'target group', other: 'target groups' };
const GROUP: NounForms = { one: 'group', other: 'groups' };
const SECOND: NounForms = { one: 'second', other: 'seconds' };

/**
 * A next step the results may offer. A code; the label lives in
 * {@link FOLLOW_UP_COPY}.
 *
 * - `undo` — run the edit again with the previous list.
 * - `resume` — turn the rule back on after a resume that did not land.
 * - `review` — reload the rule and look at what it holds now.
 * - `back-to-edit` — close the results; the staged change is still in the card.
 */
export type RuleTargetFollowUpKind = 'undo' | 'resume' | 'review' | 'back-to-edit';

/** The control each follow-up renders as. */
export const FOLLOW_UP_COPY: Record<
  RuleTargetFollowUpKind,
  { label: string; tone: 'primary' | 'secondary'; icon?: 'refresh' | 'bolt' }
> = {
  undo: { label: 'Undo', tone: 'secondary', icon: 'refresh' },
  resume: { label: 'Resume rule', tone: 'primary', icon: 'bolt' },
  review: { label: 'Review groups', tone: 'secondary' },
  'back-to-edit': { label: 'Back to edit', tone: 'secondary' },
};

/** What the results say, as codes and copy. */
export interface DescribedRun {
  status: VerbStatus;
  summary: string;
  lines: string[];
  followUps: RuleTargetFollowUpKind[];
}

/** The pause sentence, shown in a confirm whose plan pauses the rule. */
export const PAUSE_SENTENCE =
  'This rule pauses while its groups are saved. Users who are new or changed in that time aren’t evaluated until it resumes.';

/** Why a fresh read leaves nothing to save, keyed by the planner's code. */
export const BLOCK_SENTENCE: Record<BlockReason, string> = {
  'over-limit': `This change would leave more target groups than a rule holds. Okta allows 100.`,
  broken:
    'This rule is Broken. Okta won’t accept edits to its target groups until its condition is fixed in Okta.',
  zero: 'A rule needs at least one target group.',
  unchanged: 'Nothing changed. These groups match what Okta has.',
  'name-empty': 'A rule needs a name.',
  'name-too-long': 'Okta allows 50 characters in a rule name.',
  'name-taken': 'Another rule already has this name.',
  'expression-empty': 'A rule needs a condition.',
  'expression-unparseable': 'Unbound can’t parse this condition, so it wasn’t sent to Okta.',
};

/**
 * A group's name, or its id when no name was loaded. The id is the honest
 * fallback: it is what Okta holds, and no name is being hidden behind it.
 */
function nameOf(id: string, names: Readonly<Record<string, string>>): string {
  return names[id] ?? id;
}

/** `A`, `A and B`, `A, B and C`. */
export function joinNames(ids: readonly string[], names: Readonly<Record<string, string>>): string {
  const all = ids.map((id) => nameOf(id, names));
  if (all.length <= 1) return all[0] ?? '';
  return `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;
}

/**
 * One line per group the change adds or removes, each with what it does to
 * people — additions first, the order the reader staged them in the card.
 *
 * @param fromIds - The groups the rule has.
 * @param toIds - The groups it will have.
 * @param names - Display names by id.
 */
export function changeLines(
  fromIds: readonly string[],
  toIds: readonly string[],
  names: Readonly<Record<string, string>>,
): string[] {
  const { added, removed } = diffGroupIds(fromIds, toIds);
  return [
    ...added.map((id) => `${nameOf(id, names)} — ${additionConsequence(nameOf(id, names))}`),
    ...removed.map((id) => `${nameOf(id, names)} — ${removalConsequence(nameOf(id, names))}`),
  ];
}

/**
 * What a rule holds now against what a reader was working from, for a refusal.
 *
 * @param now - The rule as just read.
 * @param expected - The groups (and name) the reader was working from.
 * @param leftPhrase - How the expected count is introduced — *Your edit left* for
 *   an undo, *This view loaded* for an edit.
 * @param names - Display names by id.
 */
export function driftLines(
  now: RuleTargetsState,
  expected: { groupIds: readonly string[]; name?: string },
  leftPhrase: string,
  names: Readonly<Record<string, string>>,
): string[] {
  const { added, removed } = diffGroupIds(expected.groupIds, now.groupIds);
  const lines = [
    `Now: ${pluralize(now.groupIds.length, TARGET_GROUP)}. ${leftPhrase} ${expected.groupIds.length.toLocaleString()}.`,
  ];
  if (added.length > 0) {
    lines.push(`${joinNames(added, names)} ${added.length === 1 ? 'was' : 'were'} added since.`);
  }
  if (removed.length > 0) {
    lines.push(
      `${joinNames(removed, names)} ${removed.length === 1 ? 'was' : 'were'} removed since.`,
    );
  }
  if (expected.name !== undefined && now.name !== expected.name) {
    lines.push(`The rule was renamed to ${now.name} since.`);
  }
  return lines;
}

/**
 * The running stage's label for one step, by where it stands.
 *
 * @param step - Which write.
 * @param status - Where it stands.
 * @param ruleId - The rule's id — identifiers and counts only.
 * @param groupCount - How many target groups the save sends.
 */
export function stepLabel(
  step: TargetEditStep,
  status: StepStatus,
  ruleId: string,
  groupCount: number,
): string {
  const groups = pluralize(groupCount, TARGET_GROUP);
  switch (step) {
    case 'pause':
      return {
        waiting: `Pause ${ruleId}`,
        active: `Pausing ${ruleId}…`,
        done: `Paused ${ruleId}`,
        unknown: `Pausing ${ruleId} — Okta didn’t confirm it`,
        rejected: `Okta didn’t pause ${ruleId}`,
      }[status];
    case 'save':
      return {
        waiting: `Save ${groups}`,
        active: `Saving ${groups}…`,
        done: `Saved ${groups}`,
        unknown: `Saving ${groups} — Okta didn’t confirm it`,
        rejected: `Okta rejected the ${groups}`,
      }[status];
    case 'resume':
      return {
        waiting: 'Resume — starts after the save',
        active: `Resuming ${ruleId}…`,
        done: `Resumed ${ruleId}`,
        unknown: `Resuming ${ruleId} — Okta didn’t confirm it`,
        rejected: `Okta didn’t resume ${ruleId}`,
      }[status];
  }
}

/** The executor's step status, as the run surface's. A step never sent is still waiting. */
export function toStepStatus(status: WriteStepStatus | 'active'): StepStatus {
  return status === 'not-run' ? 'waiting' : status;
}

/**
 * The step list as it stands.
 *
 * @param steps - Each planned step and where it stands, in run order.
 * @param ruleId - The rule's id.
 * @param groupCount - How many target groups the save sends.
 */
export function stepLines(
  steps: readonly { step: TargetEditStep; status: StepStatus }[],
  ruleId: string,
  groupCount: number,
): StepLine[] {
  return steps.map(({ step, status }) => ({
    id: step,
    label: stepLabel(step, status, ruleId, groupCount),
    status,
  }));
}

/** The sentence for a rule left paused or unconfirmed after its groups were saved. */
function resumeLine(ruleStatus: 'paused' | 'unknown'): string {
  return ruleStatus === 'paused'
    ? 'Okta rejected resuming the rule, so it is paused and adds no one until it is resumed.'
    : 'Okta didn’t confirm resuming the rule. Resume rule turns it back on whether or not that landed.';
}

/** Okta's own words, quoted, when it gave a reason. */
function reasonLine(error: string | undefined): string[] {
  return error ? [`Okta’s reason: “${error}”`] : [];
}

/** Input to {@link describeTargetWrite}. */
export interface DescribeTargetWriteInput {
  /** The rule's name. */
  ruleName: string;
  /** Whether the rule was active when the run read it. */
  wasActive: boolean;
  /** Display names by id. */
  names: Readonly<Record<string, string>>;
  /** Milliseconds between the pause and the resume landing, when both did. */
  pausedMs?: number;
}

/**
 * What an edit's results say.
 *
 * @param result - What the executor reported.
 * @param input - See {@link DescribeTargetWriteInput}.
 */
export function describeTargetWrite(
  result: RuleTargetWriteResult,
  { ruleName, wasActive, names, pausedMs }: DescribeTargetWriteInput,
): DescribedRun {
  switch (result.kind) {
    case 'unreadable':
      return {
        status: 'refused',
        summary: 'Nothing changed. The rule could not be read before saving, so nothing was sent.',
        lines: [],
        followUps: [],
      };
    case 'changed-since':
      return {
        status: 'refused',
        summary:
          'Nothing changed. This rule’s target groups changed in Okta after this view loaded them, so nothing was overwritten.',
        lines: driftLines(result.current, result.expected, 'This view loaded', names),
        followUps: ['review'],
      };
    case 'blocked':
      return {
        status: 'refused',
        summary: BLOCK_SENTENCE[result.reason],
        lines: [],
        followUps: [],
      };
    case 'ran':
      break;
  }

  const { before, after, ruleStatus, steps } = result;
  const pause = steps.find((s) => s.step === 'pause');
  const save = steps.find((s) => s.step === 'save');

  if (result.groups === 'saved') {
    const { added, removed } = diffGroupIds(before.groupIds, after.groupIds);
    const lines: string[] = [];
    if (added.length > 0) {
      lines.push(`${pluralize(added.length, GROUP)} added: ${joinNames(added, names)}.`);
    }
    if (removed.length > 0) {
      lines.push(`${pluralize(removed.length, GROUP)} removed: ${joinNames(removed, names)}.`);
    }
    if (ruleStatus === 'as-before') {
      if (pause && pausedMs !== undefined) {
        const seconds = Math.max(1, Math.round(pausedMs / 1000));
        lines.push(`Paused for ${pluralize(seconds, SECOND)}; the rule is Active again.`);
      }
      return {
        status: 'done',
        summary: `Saved ${pluralize(after.groupIds.length, TARGET_GROUP)} on ${ruleName}.`,
        lines,
        followUps: result.entry ? ['undo'] : [],
      };
    }
    return {
      status: 'partly-done',
      summary: `Saved ${pluralize(after.groupIds.length, TARGET_GROUP)} on ${ruleName}. ${resumeLine(ruleStatus)}`,
      lines,
      followUps: ['resume'],
    };
  }

  const resume: RuleTargetFollowUpKind[] = ruleStatus === 'as-before' ? [] : ['resume'];

  if (result.groups === 'unknown') {
    return {
      status: 'partly-done',
      summary: `Okta didn’t confirm saving the target groups on ${ruleName}, so whether they changed is not known. Review groups reloads the rule and shows what Okta holds.`,
      lines: ruleStatus === 'as-before' ? [] : [resumeLine(ruleStatus)],
      followUps: [...resume, 'review'],
    };
  }

  // Nothing was saved. Say which write stopped it.
  if (pause && pause.status !== 'done') {
    return pause.status === 'unknown'
      ? {
          status: 'partly-done',
          summary:
            'Nothing was saved. Okta didn’t confirm pausing the rule, so its target groups were not sent. Resume rule turns it back on whether or not the pause landed.',
          lines: [],
          followUps: ['resume', 'back-to-edit'],
        }
      : {
          status: 'partly-done',
          summary:
            'Nothing changed. Okta didn’t pause the rule, so its target groups were not sent.',
          lines: reasonLine(pause.error),
          followUps: ['back-to-edit'],
        };
  }

  const previous = pluralize(before.groupIds.length, {
    one: 'previous group',
    other: 'previous groups',
  });
  const tail =
    ruleStatus === 'as-before'
      ? ` and is ${wasActive ? 'Active' : 'Inactive'}.`
      : `. ${resumeLine(ruleStatus)}`;
  return {
    status: 'partly-done',
    summary: `Nothing changed. Okta rejected the edit, and the rule still has its ${previous}${tail}`,
    lines: reasonLine(save?.error),
    followUps: ['back-to-edit', ...resume],
  };
}

/**
 * What an undo's results say.
 *
 * @param outcome - What `useUndoAction.undo` reported.
 * @param ruleName - The rule's name.
 * @param expected - The groups (and name) the edit left — what the undo expected to find.
 * @param names - Display names by id.
 */
export function describeTargetUndo(
  outcome: UndoOutcome,
  ruleName: string,
  expected: RuleTargetsState,
  names: Readonly<Record<string, string>>,
): DescribedRun {
  switch (outcome.kind) {
    case 'undone': {
      const restored = `Restored the previous ${pluralize(outcome.restored, TARGET_GROUP)} on ${ruleName}.`;
      if (!outcome.ruleStatus) {
        return { status: 'done', summary: restored, lines: [], followUps: [] };
      }
      return {
        status: 'partly-done',
        summary: `${restored} ${resumeLine(outcome.ruleStatus)}`,
        lines: [],
        followUps: ['resume'],
      };
    }
    case 'drifted':
      return {
        status: 'refused',
        summary: 'This rule changed after your edit, so nothing was overwritten.',
        lines: outcome.rule ? driftLines(outcome.rule.now, expected, 'Your edit left', names) : [],
        followUps: ['review'],
      };
    case 'already-undone':
      return {
        status: 'refused',
        summary: 'This edit has already been undone. Nothing was sent.',
        lines: [],
        followUps: [],
      };
    case 'not-undoable':
      return { status: 'refused', summary: outcome.reason, lines: [], followUps: [] };
    case 'failed':
      return { status: 'partly-done', summary: outcome.error, lines: [], followUps: ['review'] };
  }
}
