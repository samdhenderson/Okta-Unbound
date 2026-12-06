/**
 * @module guide/chapters/rules/rulesMergeConfirm
 * @description Builds the merge confirm the Duplicates scene opens for what the reader set up.
 * @see docs/guide.md
 */
import {
  mergePreflight,
  mergeVerbLabel,
  mergeVerbTitle,
} from '../../../sidepanel/components/rules/ruleMergeCopy';
import { planRuleMerge } from '../../../shared/rules/ruleMerge';
import type { MergeSetRequest } from '../../../sidepanel/hooks/useRuleMerge';
import type { VerbRun } from '../../../sidepanel/components/selection/run/useVerbRun';
import type { BasketVerb } from '../../../sidepanel/selection/verbs/types';
import { demoRules } from '../../../sidepanel/demo/snapshot';
import { demoGroupName, noop } from './rulesFixtures';

/**
 * The merge confirm for what the reader set up on the rung: the kept rule they
 * chose and any name they typed, planned by the same planner the run uses, over
 * the demo org's raw rules. `null` when the planner refuses, so no confirm opens.
 */
export function mergeConfirm(request: MergeSetRequest, close: () => void): VerbRun | null {
  const raws = request.ruleIds.flatMap((id) => demoRules.find((rule) => rule.id === id) ?? []);
  const planned = planRuleMerge({
    raws,
    keptRuleId: request.keptRuleId,
    nextName: request.nextName,
    takenNames: request.takenNames,
  });
  if (planned.refusal !== null) return null;
  const { plan } = planned;
  const verb: BasketVerb = {
    id: 'rule-merge',
    label: mergeVerbLabel(plan.retire.length),
    title: mergeVerbTitle(plan.kept.name, raws.length),
    path: 'write',
    needs: [],
    write: { effect: 'changes', records: 'CONSOLIDATE_RULE' },
    cost: () => plan.cost,
    run: async () => ({ status: 'done', summary: '' }),
  };
  return {
    verb,
    stage: 'confirm',
    preflight: mergePreflight(plan, demoGroupName),
    progress: '',
    steps: [],
    outcome: null,
    error: null,
    failedAt: null,
    minimised: false,
    fields: [],
    values: {},
    setValue: noop,
    isComposed: true,
    isRefreshing: false,
    submitFields: noop,
    start: noop,
    confirm: close,
    retry: noop,
    minimise: noop,
    reopen: noop,
    close,
  };
}
