/**
 * @module sidepanel/selection/verbs/ruleTargetMove
 * @description The basket verbs behind a target group's **Move to another
 * rule…**: move the group (add to the destination, then remove from the
 * source), and retry a removal Okta did not confirm.
 *
 * Built per run, like the edit verbs beside them (`./ruleTargets`): what moves
 * where is the reader's choice in the rule card, not something a basket holds.
 * The rule rung builds the verb, hands it its one-rule basket, and runs it
 * through the same `useVerbRun` / `VerbRunner`.
 *
 * ## Two edits, in order
 *
 * The move is two in-place edits, each planned by
 * `shared/rules/ruleTargets.planTargetEdit` and run by `hooks/useRuleTargetWrite`
 * — which owns the re-read, the pause → save → resume and their
 * `coreApi.runOperation` — one after the other. The second depends on the
 * first: the source loses the group only once Okta has confirmed the
 * destination holds it, so at every point the group is on at least one rule
 * and nobody those rules add is left out of both.
 *
 * ## Measure, then write
 *
 * The preflight re-reads both rules (through `runOperation`) and plans both
 * edits, so the confirm quotes the real cost and both diffs stacked —
 * destination first, because it is written first. A rule whose groups moved
 * since the view loaded them refuses as `changed-since`.
 */
import { planTargetEdit, ruleGroupIds, sameGroupSet } from '@/shared/rules/ruleTargets';
import type { TargetEditStep } from '@/shared/rules/ruleTargets';
import { additionConsequence, removalConsequence } from '@/shared/rules/ruleTargetFacts';
import type { OktaGroupRule } from '@/shared/types';
import type { RuleTargetWriteInput, RuleTargetWriteResult } from '../../hooks/useRuleTargetWrite';
import type {
  BasketVerb,
  PreflightSection,
  StepLine,
  StepStatus,
  VerbContext,
  VerbFollowUp,
  VerbOutcome,
  VerbPreflight,
} from './types';
import { BLOCK_SENTENCE, driftLines, stepLabel, toStepStatus } from './ruleTargetsOutcome';
import {
  describeMove,
  describeRetryRemoval,
  movePauseSentence,
  orderSentence,
  type DescribedMove,
  type MoveFollowUpKind,
  type MoveNames,
} from './ruleTargetMoveOutcome';

/** One rule in a move, as the view loaded it. */
export interface MoveRule {
  /** The rule's id. */
  id: string;
  /** The rule's name. */
  name: string;
  /** Its target groups as loaded — the run refuses if Okta no longer has them. */
  groupIds: readonly string[];
}

/** What a move verb moves, and between which rules. */
export interface TargetMoveDraft {
  /** The group being moved. `name` is absent when none was loaded. */
  group: { id: string; name?: string };
  /** The rule it moves off. */
  source: MoveRule;
  /** The rule it moves to. */
  destination: MoveRule;
}

/** The side the rung supplies: the write, and what happens after. */
export interface RuleMoveHost {
  /** Run one edit. `hooks/useRuleTargetWrite`'s `writeTargets`. */
  writeTargets: (input: RuleTargetWriteInput) => Promise<RuleTargetWriteResult>;
  /**
   * Called once a run, or a preflight that found a rule changed, settles.
   * `stale` — a write was sent or a rule was found changed, so the loaded rules
   * are out of date. `pausedRuleIds` — the rules a run left paused or
   * unconfirmed, so the host can raise its banner for the one on screen.
   */
  settled: (settlement: { stale: boolean; pausedRuleIds: readonly string[] }) => void;
  /** Do a follow-up the reader chose from the results. */
  act: (kind: MoveFollowUpKind, draft: TargetMoveDraft) => void;
}

/** What one leg's preflight hands its run. */
interface LegPayload {
  steps: readonly TargetEditStep[];
  groupCount: number;
  /** The groups the preflight read — what the run expects to find. */
  groupIds: readonly string[];
  nextGroupIds: readonly string[];
}

/** What a move preflight hands its run. */
interface MovePayload {
  destination?: LegPayload;
  source: LegPayload;
}

/** Narrow the opaque preflight payload back to the move's own. */
function isMovePayload(value: unknown): value is MovePayload {
  return typeof value === 'object' && value !== null && 'source' in value;
}

/** The names the move's sentences use. */
function namesOf(draft: TargetMoveDraft): MoveNames {
  const group = draft.group.name ?? draft.group.id;
  return {
    group,
    destination: draft.destination.name,
    source: draft.source.name,
    byId: { [draft.group.id]: group },
  };
}

/** A refusal-only preflight. Nothing further will be spent. */
function refusal(
  code: NonNullable<VerbPreflight['refusal']>['code'],
  message: string,
  lines: readonly string[] = [],
): VerbPreflight {
  return { cost: { requests: 0, writes: 0 }, items: 0, lines, refusal: { code, message } };
}

/** The follow-up controls, labelled with the rule each one acts on. */
function followUpCopy(
  kind: MoveFollowUpKind,
  names: MoveNames,
): Pick<VerbFollowUp, 'label' | 'tone' | 'icon'> {
  switch (kind) {
    case 'retry-removal':
      return { label: 'Retry removal', tone: 'primary', icon: 'refresh' };
    case 'resume-destination':
      return { label: `Resume ${names.destination}`, tone: 'primary', icon: 'bolt' };
    case 'resume-source':
      return { label: `Resume ${names.source}`, tone: 'primary', icon: 'bolt' };
    case 'move-back':
      return { label: 'Move it back', tone: 'secondary' };
  }
}

/** The described run as a {@link VerbOutcome}, its follow-ups bound to the host. */
function toOutcome(
  described: DescribedMove,
  names: MoveNames,
  host: RuleMoveHost,
  draft: TargetMoveDraft,
): VerbOutcome {
  // One primary per strip: the first primary follow-up leads, the rest step down.
  let led = false;
  const followUps: VerbFollowUp[] = described.followUps.map((kind) => {
    const copy = followUpCopy(kind, names);
    const tone = copy.tone === 'primary' && !led ? 'primary' : 'secondary';
    if (tone === 'primary') led = true;
    return { id: kind, ...copy, tone, run: () => host.act(kind, draft) };
  });
  return {
    status: described.status,
    summary: described.summary,
    lines: described.lines,
    followUps,
  };
}

/**
 * Read the given rules in one tracked operation.
 *
 * @returns Each rule as Okta holds it now, in the order asked; `null` for one
 *   that could not be read.
 */
async function readRules(
  context: VerbContext,
  ruleIds: readonly string[],
): Promise<(OktaGroupRule | null)[]> {
  const outcome = await context.api.runOperation(
    'Read rules for a target-group move',
    [...ruleIds],
    (ruleId) => context.api.getRawGroupRule(ruleId),
    { concurrency: 1 },
  );
  return outcome.results.map((result) =>
    result.status === 'fulfilled' ? (result.value ?? null) : null,
  );
}

/** One confirm section: a rule, the one row that changes on it, and what that does. */
function sectionFor(
  id: 'destination' | 'source',
  rule: MoveRule,
  draft: TargetMoveDraft,
): PreflightSection {
  const name = draft.group.name;
  const spoken = name ?? draft.group.id;
  return {
    id,
    heading: rule.name,
    rows: [
      id === 'destination'
        ? { id: draft.group.id, label: name, tone: 'added', badge: 'Added' }
        : { id: draft.group.id, label: name, tone: 'removed', badge: 'Removed' },
    ],
    note: id === 'destination' ? additionConsequence(spoken) : removalConsequence(spoken),
  };
}

/** Plan one leg from a fresh read, or say why it cannot run. */
function planLeg(
  raw: OktaGroupRule,
  rule: MoveRule,
  nextGroupIds: readonly string[],
): { payload: LegPayload; requests: number; pauses: boolean } | { blocked: string } {
  const plan = planTargetEdit({ raw, nextGroupIds });
  if (plan.blocked !== null) return { blocked: `${rule.name}: ${BLOCK_SENTENCE[plan.blocked]}` };
  return {
    payload: {
      steps: plan.steps,
      groupCount: plan.groupIds.length,
      groupIds: ruleGroupIds(raw),
      nextGroupIds: plan.groupIds,
    },
    requests: plan.cost.requests,
    pauses: plan.steps.includes('pause'),
  };
}

/** The step list across both legs, in run order. */
function moveStepLines(
  legs: readonly { prefix: string; ruleId: string; leg: LegPayload }[],
  statuses: ReadonlyMap<string, StepStatus>,
): StepLine[] {
  return legs.flatMap(({ prefix, ruleId, leg }) =>
    leg.steps.map((step) => {
      const status = statuses.get(`${prefix}-${step}`) ?? 'waiting';
      return {
        id: `${prefix}-${step}`,
        label: stepLabel(step, status, ruleId, leg.groupCount),
        status,
      };
    }),
  );
}

/** Run one leg through the host, reporting each step under `prefix`. */
function runLeg(
  host: RuleMoveHost,
  rule: MoveRule,
  leg: LegPayload,
  prefix: string,
  statuses: Map<string, StepStatus>,
  report: () => void,
): Promise<RuleTargetWriteResult> {
  return host.writeTargets({
    ruleId: rule.id,
    expectedGroupIds: leg.groupIds,
    nextGroupIds: leg.nextGroupIds,
    onStep: (step, status) => {
      statuses.set(`${prefix}-${step}`, toStepStatus(status));
      report();
    },
  });
}

/** Whether a leg changed what Okta holds, or found it changed, so the loaded copy is stale. */
function wrote(result: RuleTargetWriteResult | null): boolean {
  return result !== null && (result.kind === 'ran' || result.kind === 'changed-since');
}

/** Whether a leg left its rule paused or unconfirmed. */
function leftPaused(result: RuleTargetWriteResult | null): boolean {
  return result !== null && result.kind === 'ran' && result.ruleStatus !== 'as-before';
}

/**
 * The verb that moves one target group from one rule to another.
 *
 * @param draft - See {@link TargetMoveDraft}.
 * @param host - See {@link RuleMoveHost}.
 *
 * @example
 * ```ts
 * run.start(moveRuleTargetVerb({ group, source, destination }, host));
 * ```
 */
export function moveRuleTargetVerb(draft: TargetMoveDraft, host: RuleMoveHost): BasketVerb {
  const names = namesOf(draft);
  const { group, source, destination } = draft;
  return {
    id: 'move-rule-target',
    label: 'Move group',
    title: `Move ${names.group}`,
    path: 'write',
    confirmTone: 'primary',
    reversal:
      'You can move it back from the results. That is a move of its own, with its own confirm.',
    needs: ['rule'],
    // The preflight's two reads.
    cost: () => ({ requests: 2, writes: 0 }),
    preflight: async (context) => {
      const [destRaw, sourceRaw] = await readRules(context, [destination.id, source.id]);
      if (!destRaw || !sourceRaw) {
        throw new Error('A rule could not be read, so nothing was changed.');
      }

      for (const [raw, rule] of [
        [destRaw, destination],
        [sourceRaw, source],
      ] as const) {
        const now = { groupIds: ruleGroupIds(raw), name: raw.name };
        if (!sameGroupSet(now.groupIds, rule.groupIds)) {
          host.settled({ stale: true, pausedRuleIds: [] });
          return refusal(
            'changed-since',
            `The target groups of ${rule.name} changed in Okta after this view loaded them, so nothing will be moved. Close this to see what it has now.`,
            driftLines(now, { groupIds: rule.groupIds }, 'This view loaded', names.byId ?? {}),
          );
        }
      }

      const add = planLeg(destRaw, destination, [...ruleGroupIds(destRaw), group.id]);
      const remove = planLeg(
        sourceRaw,
        source,
        ruleGroupIds(sourceRaw).filter((id) => id !== group.id),
      );
      if ('blocked' in add) return refusal('not-allowed', add.blocked);
      if ('blocked' in remove) return refusal('not-allowed', remove.blocked);

      const pause = movePauseSentence(
        [add.pauses ? destination.name : null, remove.pauses ? source.name : null].filter(
          (name): name is string => name !== null,
        ),
      );
      return {
        cost: { requests: add.requests + remove.requests, writes: 2 },
        items: 2,
        lines: [orderSentence(names), ...(pause ? [pause] : [])],
        sections: [
          sectionFor('destination', destination, draft),
          sectionFor('source', source, draft),
        ],
        payload: { destination: add.payload, source: remove.payload } satisfies MovePayload,
      };
    },
    run: async (context, preflight) => {
      const payload = preflight?.payload;
      if (!isMovePayload(payload) || !payload.destination) {
        throw new Error('The move was not measured, so nothing was changed.');
      }
      const legs = [
        { prefix: 'destination', ruleId: destination.id, leg: payload.destination },
        { prefix: 'source', ruleId: source.id, leg: payload.source },
      ];
      const statuses = new Map<string, StepStatus>();
      const report = () => context.report('', moveStepLines(legs, statuses));
      context.report(
        `Adding ${names.group} to ${destination.name} first…`,
        moveStepLines(legs, statuses),
      );

      const addition = await runLeg(
        host,
        destination,
        payload.destination,
        'destination',
        statuses,
        report,
      );
      // The source gives the group up only once the destination is confirmed
      // to hold it — the order that leaves nobody out of both.
      const removal =
        addition.kind === 'ran' && addition.groups === 'saved'
          ? await runLeg(host, source, payload.source, 'source', statuses, report)
          : null;

      host.settled({
        stale: wrote(addition) || wrote(removal),
        pausedRuleIds: [
          ...(leftPaused(addition) ? [destination.id] : []),
          ...(leftPaused(removal) ? [source.id] : []),
        ],
      });

      const after = (result: RuleTargetWriteResult | null, fallback: readonly string[]) =>
        result?.kind === 'ran' ? result.after.groupIds : fallback;
      // A move back starts from what each rule holds now.
      const reverse: TargetMoveDraft = {
        group,
        source: { ...destination, groupIds: after(addition, payload.destination.nextGroupIds) },
        destination: { ...source, groupIds: after(removal, payload.source.nextGroupIds) },
      };
      const described = describeMove(addition, removal, names);
      return toOutcome(
        described,
        names,
        host,
        described.followUps.includes('move-back') ? reverse : draft,
      );
    },
  };
}

/**
 * The verb behind **Retry removal**: read the source again and remove the group
 * if it is still there. Touches only the source rule.
 *
 * @param draft - The move whose removal did not land.
 * @param host - See {@link RuleMoveHost}.
 */
export function retryMoveRemovalVerb(draft: TargetMoveDraft, host: RuleMoveHost): BasketVerb {
  const names = namesOf(draft);
  const { group, source } = draft;
  return {
    id: 'retry-move-removal',
    label: 'Remove group',
    title: `Remove ${names.group} from ${source.name}`,
    path: 'write',
    confirmTone: 'primary',
    reversal: `You can add it back by editing ${source.name}’s groups.`,
    needs: ['rule'],
    cost: () => ({ requests: 1, writes: 0 }),
    preflight: async (context) => {
      const [raw] = await readRules(context, [source.id]);
      if (!raw) throw new Error('The rule could not be read, so nothing was changed.');
      const now = ruleGroupIds(raw);
      if (!now.includes(group.id)) {
        host.settled({ stale: true, pausedRuleIds: [] });
        return refusal(
          'nothing-to-do',
          `${names.group} is no longer on ${source.name}, so the removal landed. Nothing is left to do.`,
        );
      }
      const remove = planLeg(
        raw,
        source,
        now.filter((id) => id !== group.id),
      );
      if ('blocked' in remove) return refusal('not-allowed', remove.blocked);
      const pause = movePauseSentence(remove.pauses ? [source.name] : []);
      return {
        cost: { requests: remove.requests, writes: 1 },
        items: 1,
        lines: pause ? [pause] : [],
        sections: [sectionFor('source', source, draft)],
        payload: { source: remove.payload } satisfies MovePayload,
      };
    },
    run: async (context, preflight) => {
      const payload = preflight?.payload;
      if (!isMovePayload(payload)) {
        throw new Error('The removal was not measured, so nothing was changed.');
      }
      const legs = [{ prefix: 'source', ruleId: source.id, leg: payload.source }];
      const statuses = new Map<string, StepStatus>();
      const report = () => context.report('', moveStepLines(legs, statuses));
      context.report(`Removing ${names.group} from ${source.name}…`, moveStepLines(legs, statuses));
      const removal = await runLeg(host, source, payload.source, 'source', statuses, report);
      host.settled({
        stale: wrote(removal),
        pausedRuleIds: leftPaused(removal) ? [source.id] : [],
      });
      // A retry that is itself unconfirmed retries from the same reading.
      const retryDraft: TargetMoveDraft = {
        ...draft,
        source: { ...source, groupIds: payload.source.groupIds },
      };
      return toOutcome(describeRetryRemoval(removal, names), names, host, retryDraft);
    },
  };
}
