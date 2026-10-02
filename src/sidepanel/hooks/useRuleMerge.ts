/**
 * @module sidepanel/hooks/useRuleMerge
 * @description The Duplicates rung's merge, run through the house `VerbRunner`:
 * measure → confirm (`danger`) → run → results, with **Retry retiring** when a
 * retirement did not land.
 *
 * A merge is one rule's in-place edit plus the retirement of the others
 * (`hooks/ruleMergeRun`). It is offered from a set, not from the selection
 * basket, so this hook builds a one-off {@link BasketVerb} per merge and drives
 * it with its own `useVerbRun`, the shape `useGroupCohortVerb` set: the verb is
 * data, and `VerbRunner` renders it without knowing it is a merge.
 *
 * - **Preflight** re-reads every rule in the set and plans from that read, so
 *   the confirm quotes the groups, the rename and the cost Okta holds now.
 * - **Run** re-reads again and refuses if anything moved since the confirm.
 * - **Results** name each rule whose retirement Okta refused or did not
 *   confirm, and offer one **Retry retiring** follow-up that touches only those
 *   rules — through its own confirm.
 *
 * Every settled run calls `onSettled`, so the rung reloads the rules and the
 * merged set drops out of detection.
 */
import type React from 'react';
import { useCallback, useMemo, useState } from 'react';
import type { FormattedRule } from '../../shared/types';
import { EMPTY_BASKET, countsByKind, type SelectionBasket } from '../selection/selectionStore';
import { useSelection } from '../selection/useSelection';
import type {
  BasketVerb,
  StepLine,
  VerbApi,
  VerbContext,
  VerbFollowUp,
  VerbOutcome,
  VerbReport,
} from '../selection/verbs/types';
import { VerbRefusal } from '../selection/verbs/types';
import { useVerbRun, type VerbRun } from '../components/selection/run/useVerbRun';
import type { AlertMessageData } from '../components/shared/AlertMessage';
import type { Actor } from './useOktaApi/core';
import { useActorNotice } from './useActorNotice';
import { planRuleMerge, type RuleMergePlan } from '../../shared/rules/ruleMerge';
import {
  MERGE_REVERSAL,
  joinNames,
  mergePreflight,
  mergeRefusalCopy,
  mergeVerbLabel,
  mergeVerbTitle,
  retryFollowUpLabel,
  retryVerbLabel,
  retryVerbTitle,
  type GroupNameLookup,
} from '../components/rules/ruleMergeCopy';
import {
  executeRuleMerge,
  mergeSteps,
  readMergeSet,
  stepKey,
  stepLabel,
  type MergeStep,
  type MergeStepStatus,
  type RuleMergeRequest,
  type RuleMergeResult,
} from './ruleMergeRun';

/** What the rung asks to merge. */
export interface MergeSetRequest extends RuleMergeRequest {
  /** The set's key, so the rung can show the merged summary in its place. */
  setKey: string;
  /** The set's rules, for names before anything is read. */
  rules: readonly FormattedRule[];
}

/** What the rung shows in a merged set's place. */
export interface MergedSummary {
  setKey: string;
  keptName: string;
  groupCount: number;
  retiredNames: string[];
  unretiredNames: string[];
}

/** Options for {@link useRuleMerge}. */
export interface UseRuleMergeOptions {
  /** The rung's one Okta client — shared, never a second instance. */
  api: VerbApi;
  /** The connected org's origin, or `null` when no tab is connected. */
  oktaOrigin?: string | null;
  /** Group-name lookup for the confirm's target rows. */
  groupName: GroupNameLookup;
  /** Called after every run that reached Okta, so the rules reload. */
  onSettled: () => void;
}

/** What {@link useRuleMerge} hands the rung. */
export interface RuleMerge {
  /** The run machine, for `VerbRunner`. */
  run: VerbRun;
  /** The empty basket the one-off verb runs against. Also `VerbRunner`'s `basket`. */
  basket: SelectionBasket;
  /** Open the merge confirm for one set. */
  startMerge: (request: MergeSetRequest) => void;
  /** Sets merged in this visit, newest last. */
  merged: readonly MergedSummary[];
  /**
   * Non-blocking notice when the last run could not name the acting admin
   * (`D-013c`). The merge ran either way; the audit entry carries no actor.
   */
  actorNotice: AlertMessageData | null;
  /** Dismiss {@link RuleMerge.actorNotice}. */
  dismissActorNotice: () => void;
}

/** The status line for each step code. */
const STEP_STATUS: Record<MergeStepStatus | 'active', StepLine['status']> = {
  active: 'active',
  done: 'done',
  rejected: 'rejected',
  unknown: 'unknown',
  'not-run': 'waiting',
};

/** The results for a merge that ran, without its follow-ups. */
export function mergeOutcome(result: RuleMergeResult): VerbOutcome {
  if (result.kind === 'unreadable') {
    return {
      status: 'refused',
      summary: `Could not re-read ${result.unread} of the ${result.total} rules, so nothing was changed.`,
    };
  }
  if (result.kind === 'changed-since') {
    return {
      status: 'refused',
      summary:
        'These rules changed in Okta after the review, so nothing was changed. The rules have been reloaded; review the set again.',
    };
  }
  if (result.kind === 'refused') {
    return { status: 'refused', summary: mergeRefusalCopy(result.refusal) };
  }

  const { plan, kept, keptStatus, retired, before, after } = result;
  const keptName = after.name;
  const lines: string[] = [];
  const quote = (error?: string) => (error ? [`Okta said: “${error}”`] : []);

  if (kept === 'rejected' || kept === 'unknown') {
    const summary =
      kept === 'rejected'
        ? `Nothing was merged. Okta rejected the change to ${before.name}, so it keeps its ${before.groupIds.length} target groups and no rule was retired.`
        : `Okta didn’t confirm the change to ${before.name}, so no rule was retired. Reload the rules to see where it stands.`;
    lines.push(...quote(result.keptError));
    if (keptStatus === 'paused') {
      lines.push(`${before.name} was left paused, so it adds no one until it is resumed.`);
    } else if (keptStatus === 'unknown') {
      lines.push(`Okta didn’t confirm ${before.name}’s status; reload the rules to see it.`);
    }
    return { status: 'partly-done', summary, lines };
  }

  const renamed = after.name !== before.name ? ` It was renamed from ${before.name}.` : '';
  const summary =
    kept === 'untouched'
      ? `${keptName} already had all ${plan.union.length} target groups.`
      : `${keptName} now has ${after.groupIds.length} target groups.${renamed}`;

  for (const report of retired) {
    const name = report.rule.name;
    if (report.outcome === 'retired') lines.push(`Retired ${name}.`);
    else if (report.outcome === 'unknown')
      lines.push(`${name}: retirement unknown. Okta didn’t confirm it.`);
    else if (report.outcome === 'refused')
      lines.push(`${name}: Okta refused to retire it.`, ...quote(report.error));
  }
  const unretired = retired.filter((r) => r.outcome !== 'retired').map((r) => r.rule.name);
  if (unretired.length > 0) {
    const names = joinNames(unretired);
    lines.push(
      `${keptName} and ${names} both add these users until ${names} ${unretired.length === 1 ? 'is' : 'are'} retired.`,
    );
  }
  if (keptStatus === 'paused') {
    lines.push(`${keptName} was left paused, so it adds no one until it is resumed.`);
  } else if (keptStatus === 'unknown') {
    lines.push(`Okta didn’t confirm resuming ${keptName}; reload the rules to see its status.`);
  }

  const clean = unretired.length === 0 && keptStatus === 'as-before';
  return { status: clean ? 'done' : 'partly-done', summary, lines };
}

/** The step list as it stands, from the plan and each step's latest status. */
function stepLines(
  plan: RuleMergePlan,
  statuses: ReadonlyMap<string, MergeStepStatus | 'active'>,
): StepLine[] {
  return mergeSteps(plan).map((step) => ({
    id: stepKey(step),
    label: stepLabel(step, plan),
    status: STEP_STATUS[statuses.get(stepKey(step)) ?? 'not-run'],
  }));
}

/** What {@link buildMergeVerb} needs from the hook. */
interface MergeVerbDeps {
  start: VerbRun['start'];
  groupName: GroupNameLookup;
  onSettled: () => void;
  setMerged: React.Dispatch<React.SetStateAction<MergedSummary[]>>;
  noteActor: (actor: Actor) => void;
}

/** Fold one run's result into the rung's merged summaries. */
function recordMerged(
  prev: MergedSummary[],
  request: MergeSetRequest,
  result: Extract<RuleMergeResult, { kind: 'ran' }>,
): MergedSummary[] {
  const earlier = prev.find((m) => m.setKey === request.setKey);
  return [
    ...prev.filter((m) => m.setKey !== request.setKey),
    {
      setKey: request.setKey,
      keptName: result.after.name,
      groupCount: result.after.groupIds.length,
      retiredNames: [
        ...(earlier?.retiredNames ?? []),
        ...result.retired.filter((r) => r.outcome === 'retired').map((r) => r.rule.name),
      ],
      unretiredNames: result.retired.filter((r) => r.outcome !== 'retired').map((r) => r.rule.name),
    },
  ];
}

/**
 * The one-off verb for one merge, or for its retry — the retire half alone,
 * over the rules whose retirement did not land.
 *
 * @param request - What to merge.
 * @param retry - Whether this is the retry of an earlier partial merge.
 * @param deps - The hook's run starter, name lookup and callbacks.
 */
function buildMergeVerb(request: MergeSetRequest, retry: boolean, deps: MergeVerbDeps): BasketVerb {
  const keptRow = request.rules.find((rule) => rule.id === request.keptRuleId);
  const keptName = keptRow?.name ?? request.keptRuleId;
  const retireCount = request.ruleIds.length - 1;

  const followUpsFor = (result: RuleMergeResult): VerbFollowUp[] => {
    if (result.kind !== 'ran' || (result.kept !== 'saved' && result.kept !== 'untouched')) {
      return [];
    }
    const failed = result.retired.filter((r) => r.outcome !== 'retired');
    if (failed.length === 0) return [];
    // Only the rules that did not retire. The kept rule already holds the
    // groups, under the name it has now.
    const retryRequest: MergeSetRequest = {
      ...request,
      ruleIds: [request.keptRuleId, ...failed.map((r) => r.rule.id)],
      nextName: undefined,
      rules: request.rules.map((rule) =>
        rule.id === request.keptRuleId ? { ...rule, name: result.after.name } : rule,
      ),
    };
    return [
      {
        id: 'retry-retire',
        label: retryFollowUpLabel(failed.map((r) => r.rule.name)),
        tone: 'primary',
        icon: 'refresh',
        run: () => deps.start(buildMergeVerb(retryRequest, true, deps)),
      },
    ];
  };

  return {
    id: retry ? 'rule-merge-retry' : 'rule-merge',
    label: retry ? retryVerbLabel(retireCount) : mergeVerbLabel(retireCount),
    title: retry ? retryVerbTitle(keptName) : mergeVerbTitle(keptName, request.ruleIds.length),
    path: 'write',
    confirmTone: 'danger',
    reversal: MERGE_REVERSAL,
    needs: [],
    cost: () => ({ requests: request.ruleIds.length, writes: 0 }),
    preflight: async (context) => {
      const read = await readMergeSet(context.api, request.ruleIds);
      if ('unread' in read) {
        throw new Error(
          `Could not re-read ${read.unread} of the ${request.ruleIds.length} rules, so nothing has been changed.`,
        );
      }
      const planned = planRuleMerge({
        raws: read.raws,
        keptRuleId: request.keptRuleId,
        nextName: request.nextName,
        takenNames: request.takenNames,
      });
      if (planned.refusal !== null) {
        const code = planned.refusal.kind === 'blocked' ? 'not-allowed' : 'changed-since';
        throw new VerbRefusal(code, mergeRefusalCopy(planned.refusal));
      }
      return mergePreflight(planned.plan, deps.groupName);
    },
    run: async (context, preflight) => {
      const confirmed = preflight?.payload as RuleMergePlan | undefined;
      if (!confirmed) throw new Error('The merge was not measured, so nothing was changed.');
      const statuses = new Map<string, MergeStepStatus | 'active'>();
      context.report('', stepLines(confirmed, statuses));
      const result = await executeRuleMerge(
        context.api,
        request,
        confirmed,
        (step: MergeStep, status) => {
          statuses.set(stepKey(step), status);
          context.report('', stepLines(confirmed, statuses));
        },
      );
      if (result.kind === 'ran') deps.noteActor(result.actor);
      if (result.kind === 'ran' && (result.kept === 'saved' || result.kept === 'untouched')) {
        deps.setMerged((prev) => recordMerged(prev, request, result));
      }
      if (result.kind !== 'unreadable') deps.onSettled();
      return { ...mergeOutcome(result), followUps: followUpsFor(result) };
    },
  };
}

/**
 * Drive merges of duplicate rules through one `VerbRunner`.
 *
 * @param options - See {@link UseRuleMergeOptions}.
 * @returns The run machine, its basket, the opener, and the merged sets.
 */
export function useRuleMerge({
  api,
  oktaOrigin,
  groupName,
  onSettled,
}: UseRuleMergeOptions): RuleMerge {
  const { addMany } = useSelection();
  const basket = EMPTY_BASKET;
  const counts = useMemo(() => countsByKind(basket), [basket]);
  const [merged, setMerged] = useState<MergedSummary[]>([]);
  const { actorNotice, noteActor, dismissActorNotice } = useActorNotice();

  const makeContext = useCallback(
    (
      report: VerbReport,
      values: Record<string, string>,
      memo: Map<string, unknown>,
    ): VerbContext => ({
      basket,
      counts,
      addMany,
      report,
      api,
      oktaOrigin: oktaOrigin ?? null,
      values,
      memo,
    }),
    [basket, counts, addMany, api, oktaOrigin],
  );

  const run = useVerbRun({ makeContext });
  const { start } = run;

  const startMerge = useCallback(
    (request: MergeSetRequest) =>
      start(buildMergeVerb(request, false, { start, groupName, onSettled, setMerged, noteActor })),
    [start, groupName, onSettled, noteActor],
  );

  return { run, basket, startMerge, merged, actorNotice, dismissActorNotice };
}
