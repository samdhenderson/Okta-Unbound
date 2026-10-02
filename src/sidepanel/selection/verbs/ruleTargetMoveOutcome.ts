/**
 * @module sidepanel/selection/verbs/ruleTargetMoveOutcome
 * @description The sentences a target-group move states: the confirm's order
 * and pause lines, and what the results say happened to each of the two rules.
 *
 * Pure. Every function reads a **code** — a {@link RuleTargetWriteResult} per
 * rule — and returns copy plus the follow-up codes the results offer. Nothing
 * reads a sentence back (`docs/claims.md`).
 *
 * A move is two edits in a fixed order: add to the destination, then remove
 * from the source. The order is the safety property — at every point the group
 * is on at least one of the two rules, so nobody the rules add is left out of
 * both — and the results say which half landed. An unconfirmed removal is said
 * as unconfirmed, never as failed, and is offered as **Retry removal**, which
 * re-reads the source before it writes.
 */
import { BLOCK_SENTENCE, driftLines } from './ruleTargetsOutcome';
import type { VerbStatus } from './types';
import type {
  RuleStatusOutcome,
  RuleTargetWriteResult,
  StepReport,
} from '../../hooks/useRuleTargetWrite';

/**
 * A next step a move's results may offer. A code; the label is built by the
 * verb, because it names a rule.
 *
 * - `retry-removal`      — re-read the source and remove the group if it is still there.
 * - `resume-destination` — turn the destination back on after a resume that did not land.
 * - `resume-source`      — the same, for the source.
 * - `move-back`          — move the group back, as a move of its own with its own confirm.
 */
export type MoveFollowUpKind =
  'retry-removal' | 'resume-destination' | 'resume-source' | 'move-back';

/** What a move's results say, as codes and copy. */
export interface DescribedMove {
  status: VerbStatus;
  summary: string;
  lines: string[];
  followUps: MoveFollowUpKind[];
}

/** The names a move's sentences use. */
export interface MoveNames {
  /** The group's display name, or its id when no name was loaded. */
  group: string;
  /** The destination rule's name. */
  destination: string;
  /** The source rule's name. */
  source: string;
  /** Group display names by id, for a refusal that lists what moved. */
  byId?: Readonly<Record<string, string>>;
}

/** The confirm's sentence on order — the reason the move is safe to interrupt. */
export function orderSentence(names: MoveNames): string {
  return `Adds to ${names.destination} first, then removes from ${names.source}, so nobody is left out of both.`;
}

/**
 * The confirm's pause sentence, for the rules whose plans pause them.
 *
 * @param pausing - The names of the rules that pause, in run order. Empty says nothing.
 */
export function movePauseSentence(pausing: readonly string[]): string | null {
  if (pausing.length === 0) return null;
  if (pausing.length > 1) {
    return 'Both rules pause while they are saved. Users who are new or changed in that time aren’t evaluated until each resumes.';
  }
  return `${pausing[0]} pauses while it is saved. Users who are new or changed in that time aren’t evaluated until it resumes.`;
}

/** Okta's own words, quoted, when it gave a reason. */
function reasonLine(error: string | undefined): string[] {
  return error ? [`Okta’s reason: “${error}”`] : [];
}

/** The sentence for a rule left paused or unconfirmed after its own edit. */
function resumeLine(rule: string, status: Exclude<RuleStatusOutcome, 'as-before'>): string {
  return status === 'paused'
    ? `Okta rejected resuming ${rule}, so it is paused and adds no one until it is resumed.`
    : `Okta didn’t confirm resuming ${rule}. Resuming it turns it back on whether or not that landed.`;
}

/** The status line and follow-up for one leg's rule, when it did not end as it began. */
function statusTail(
  result: RuleTargetWriteResult | null,
  rule: string,
  kind: 'resume-destination' | 'resume-source',
): { lines: string[]; followUps: MoveFollowUpKind[] } {
  if (!result || result.kind !== 'ran' || result.ruleStatus === 'as-before') {
    return { lines: [], followUps: [] };
  }
  return { lines: [resumeLine(rule, result.ruleStatus)], followUps: [kind] };
}

/** A step's report, by name. */
function stepOf(result: { steps: StepReport[] }, step: StepReport['step']): StepReport | undefined {
  return result.steps.find((s) => s.step === step);
}

/**
 * What the results say when the addition to the destination did not land, so
 * nothing was removed from the source.
 */
function additionMissed(result: RuleTargetWriteResult, names: MoveNames): DescribedMove {
  const { group, destination, source } = names;
  switch (result.kind) {
    case 'unreadable':
      return {
        status: 'refused',
        summary: `Nothing was moved. ${destination} could not be read before saving, so nothing was sent.`,
        lines: [],
        followUps: [],
      };
    case 'changed-since':
      return {
        status: 'refused',
        summary: `Nothing was moved. The target groups of ${destination} changed in Okta after this view loaded them, so nothing was overwritten.`,
        lines: driftLines(result.current, result.expected, 'This view loaded', names.byId ?? {}),
        followUps: [],
      };
    case 'blocked':
      return {
        status: 'refused',
        summary: `Nothing was moved. ${destination}: ${BLOCK_SENTENCE[result.reason]}`,
        lines: [],
        followUps: [],
      };
    case 'ran':
      break;
  }

  const tail = statusTail(result, destination, 'resume-destination');
  if (result.groups === 'unknown') {
    return {
      status: 'partly-done',
      summary: `Okta didn’t confirm adding ${group} to ${destination}, so it was not removed from ${source}.`,
      lines: [`${group} is still on ${source}, so nobody is left out.`, ...tail.lines],
      followUps: tail.followUps,
    };
  }

  const pause = stepOf(result, 'pause');
  if (pause && pause.status === 'unknown') {
    return {
      status: 'partly-done',
      summary: `Nothing was moved. Okta didn’t confirm pausing ${destination}, so ${group} was not sent.`,
      lines: [
        `Resuming ${destination} turns it back on whether or not the pause landed.`,
        `${group} is still on ${source}, so nobody is left out.`,
      ],
      followUps: ['resume-destination'],
    };
  }
  if (pause && pause.status !== 'done') {
    return {
      status: 'partly-done',
      summary: `Nothing was moved. Okta didn’t pause ${destination}, so ${group} was not added.`,
      lines: reasonLine(pause.error),
      followUps: [],
    };
  }
  return {
    status: 'partly-done',
    summary: `Nothing was moved. Okta rejected adding ${group} to ${destination}, so it was not removed from ${source}.`,
    lines: [...reasonLine(stepOf(result, 'save')?.error), ...tail.lines],
    followUps: tail.followUps,
  };
}

/**
 * What the results say about the removal from the source, once the group is on
 * the destination. Shared by the move and by **Retry removal**.
 *
 * @param result - The source leg's result.
 * @param names - See {@link MoveNames}.
 * @returns Lines and follow-ups, and whether the removal is confirmed.
 */
export function describeRemoval(
  result: RuleTargetWriteResult,
  names: MoveNames,
): { removed: boolean; lines: string[]; followUps: MoveFollowUpKind[] } {
  const { group, destination, source } = names;
  // Every retry re-reads the source and removes the group only if it is there.
  const retry = `Retry removal reads ${source} again and removes ${group} if it is still there.`;
  switch (result.kind) {
    case 'unreadable':
      return {
        removed: false,
        lines: [
          `${source} could not be read, so ${group} was not removed from it.`,
          `${group} is on both rules, so nobody is left out.`,
          retry,
        ],
        followUps: ['retry-removal'],
      };
    case 'changed-since':
      return {
        removed: false,
        lines: [
          `${source} changed in Okta after this view loaded it, so ${group} was not removed from it.`,
          ...driftLines(result.current, result.expected, 'This view loaded', names.byId ?? {}),
          retry,
        ],
        followUps: ['retry-removal'],
      };
    case 'blocked':
      return {
        removed: false,
        lines: [`${group} was not removed from ${source}. ${BLOCK_SENTENCE[result.reason]}`],
        followUps: [],
      };
    case 'ran':
      break;
  }

  const tail = statusTail(result, source, 'resume-source');
  if (result.groups === 'saved') {
    return {
      removed: true,
      lines: [`Removed ${group} from ${source}.`, ...tail.lines],
      followUps: tail.followUps,
    };
  }
  if (result.groups === 'unknown') {
    return {
      removed: false,
      lines: [
        `${source}: the removal is unknown. Okta didn’t confirm it.`,
        `${group} is on ${destination} either way, so nobody is left out. ${retry}`,
        ...tail.lines,
      ],
      followUps: ['retry-removal', ...tail.followUps],
    };
  }
  const pause = stepOf(result, 'pause');
  if (pause && pause.status === 'unknown') {
    // The pause was not confirmed, so nothing after it was sent: the status
    // line is the pause's, not a resume's.
    return {
      removed: false,
      lines: [
        `${source}: Okta didn’t confirm pausing it, so ${group} was not removed. Resuming it turns it back on whether or not the pause landed.`,
        `${group} is on both rules, so nobody is left out.`,
      ],
      followUps: ['retry-removal', 'resume-source'],
    };
  }
  const paused = !pause || pause.status === 'done';
  return {
    removed: false,
    lines: [
      paused
        ? `${source}: Okta rejected the removal.`
        : `${source}: Okta didn’t pause it, so ${group} was not removed.`,
      ...reasonLine(paused ? stepOf(result, 'save')?.error : pause?.error),
      `${group} is on both rules, so nobody is left out.`,
      ...tail.lines,
    ],
    followUps: ['retry-removal', ...tail.followUps],
  };
}

/**
 * What a move's results say.
 *
 * @param addition - The destination leg's result.
 * @param removal - The source leg's result; `null` when it was never run
 *   because the addition did not land.
 * @param names - See {@link MoveNames}.
 */
export function describeMove(
  addition: RuleTargetWriteResult,
  removal: RuleTargetWriteResult | null,
  names: MoveNames,
): DescribedMove {
  if (addition.kind !== 'ran' || addition.groups !== 'saved' || removal === null) {
    return additionMissed(addition, names);
  }

  const added = statusTail(addition, names.destination, 'resume-destination');
  const leg = describeRemoval(removal, names);
  const followUps = [...leg.followUps, ...added.followUps];

  if (leg.removed && followUps.length === 0) {
    return {
      status: 'done',
      summary: `Moved ${names.group} from ${names.source} to ${names.destination}.`,
      lines: [],
      followUps: ['move-back'],
    };
  }
  if (leg.removed) {
    return {
      status: 'partly-done',
      summary: `Moved ${names.group} from ${names.source} to ${names.destination}.`,
      lines: [...added.lines, ...leg.lines.slice(1)],
      followUps,
    };
  }
  return {
    status: 'partly-done',
    summary: `Added ${names.group} to ${names.destination}.`,
    lines: [...added.lines, ...leg.lines],
    followUps,
  };
}

/**
 * What **Retry removal**'s results say.
 *
 * @param result - The source leg's result.
 * @param names - See {@link MoveNames}.
 */
export function describeRetryRemoval(
  result: RuleTargetWriteResult,
  names: MoveNames,
): DescribedMove {
  const leg = describeRemoval(result, names);
  if (leg.removed) {
    return {
      status: leg.followUps.length === 0 ? 'done' : 'partly-done',
      summary: `Removed ${names.group} from ${names.source}. The move to ${names.destination} is complete.`,
      lines: leg.lines.slice(1),
      followUps: leg.followUps,
    };
  }
  // The first line names what happened to the removal; it leads.
  const [lead = '', ...rest] = leg.lines;
  return {
    status: result.kind === 'ran' ? 'partly-done' : 'refused',
    summary: lead,
    lines: rest,
    followUps: leg.followUps,
  };
}
