/**
 * @module shared/rules/ruleMerge
 * @description Pure planning for a merge of duplicate rules: keep one rule, save the set's
 * target groups (and optionally a new name) onto it in place, then retire every other rule.
 *
 * @remarks
 * - It plans from freshly read raw rules, never from the list the set was found in: the list
 *   does not carry `people.groups.include` and may be stale.
 * - {@link planRuleMerge} refuses unless every rule still matches the same people
 *   ({@link haveIdenticalConditions}).
 * - It builds the kept rule's edit with `planTargetEdit`, so the rename checks and Okta's
 *   limits are the same ones the edit flow runs.
 * - Pure: no request is made here. The executor is `hooks/useRuleMerge`.
 */

import type { GroupRuleStatus, OktaGroupRule } from '../types';
import type { RetiredRuleSnapshot } from '../undoTypes';
import { haveIdenticalConditions } from './consolidation';
import {
  planTargetEdit,
  ruleGroupIds,
  sameGroupSet,
  type BlockedTargetEdit,
  type RunnableTargetEdit,
} from './ruleTargets';

/** A rule the merge retires: deactivated if it is active, then deleted. */
export interface RetireTarget {
  id: string;
  name: string;
  status: GroupRuleStatus;
  /** What the rule was, for the history record. */
  snapshot: RetiredRuleSnapshot;
}

/** The kept rule as it was read. */
export interface KeptRuleState {
  id: string;
  name: string;
  status: GroupRuleStatus;
  groupIds: string[];
}

/** A merge that may run, from one fresh read of every rule in the set. */
export interface RuleMergePlan {
  kept: KeptRuleState;
  /**
   * The kept rule's edit, or `null` when it already holds every target group
   * and keeps its name: a retry after a partial merge, or a set whose other
   * rules feed nothing new.
   */
  edit: RunnableTargetEdit | null;
  /** The rules to retire, in set order. */
  retire: RetireTarget[];
  /** The kept rule's target groups afterwards. */
  union: string[];
  /** The target groups the kept rule gains, in union order. */
  added: string[];
  /**
   * What the run spends: one re-read per rule (the run reads the set again
   * before it writes), the kept rule's writes, and a deactivate and a delete per
   * active retired rule (a delete alone otherwise). `writes` counts rules changed.
   */
  cost: { requests: number; writes: number };
}

/**
 * Why a merge cannot run, read from the fresh rules.
 *
 * - `not-identical`: the rules no longer share one condition and one set of exclusions, so
 *   merging them would change who is matched.
 * - `missing-kept`: the kept rule is not among the rules read.
 * - `blocked`: the kept rule's edit is blocked (`planTargetEdit`): it is Broken, the union
 *   is over the limit, or the new name is not allowed.
 */
export type MergeRefusal =
  | { kind: 'not-identical' }
  | { kind: 'missing-kept' }
  | { kind: 'blocked'; reason: Exclude<BlockedTargetEdit['blocked'], 'unchanged'> };

/** Input to {@link planRuleMerge}. */
export interface PlanRuleMergeInput {
  /** Every rule in the set, as just read from Okta. */
  raws: readonly OktaGroupRule[];
  /** The rule to keep. */
  keptRuleId: string;
  /** The kept rule's new name, or omitted to leave it. */
  nextName?: string;
  /** Names of every other loaded rule, for the `name-taken` check. */
  takenNames?: readonly string[];
}

/** The result of {@link planRuleMerge}. */
export type RuleMergePlanResult =
  { refusal: MergeRefusal } | { refusal: null; plan: RuleMergePlan };

/** What a retired rule was, for the record. */
function snapshotOf(rule: OktaGroupRule): RetiredRuleSnapshot {
  return {
    id: rule.id,
    name: rule.name,
    expression: rule.conditions?.expression?.value ?? '',
    groupIds: ruleGroupIds(rule),
  };
}

/** Requests to retire one rule: Okta deletes only an inactive rule, so an active one is paused first. */
export function retireRequests(status: GroupRuleStatus): number {
  return status === 'ACTIVE' ? 2 : 1;
}

/**
 * Plan a merge from a fresh read of every rule in the set.
 *
 * @param input - See {@link PlanRuleMergeInput}.
 * @returns The plan, or the refusal that stops it.
 */
export function planRuleMerge({
  raws,
  keptRuleId,
  nextName,
  takenNames,
}: PlanRuleMergeInput): RuleMergePlanResult {
  const keptRaw = raws.find((raw) => raw.id === keptRuleId);
  if (!keptRaw) return { refusal: { kind: 'missing-kept' } };
  if (!haveIdenticalConditions([...raws])) return { refusal: { kind: 'not-identical' } };

  const keptGroups = ruleGroupIds(keptRaw);
  const union = [...new Set([...keptGroups, ...raws.flatMap(ruleGroupIds)])];
  const edit = planTargetEdit({ raw: keptRaw, nextGroupIds: union, nextName, takenNames });
  if (edit.blocked !== null && edit.blocked !== 'unchanged') {
    return { refusal: { kind: 'blocked', reason: edit.blocked } };
  }
  const runnable = edit.blocked === null ? edit : null;

  const retire: RetireTarget[] = raws
    .filter((raw) => raw.id !== keptRuleId)
    .map((raw) => ({ id: raw.id, name: raw.name, status: raw.status, snapshot: snapshotOf(raw) }));
  const held = new Set(keptGroups);

  return {
    refusal: null,
    plan: {
      kept: { id: keptRaw.id, name: keptRaw.name, status: keptRaw.status, groupIds: keptGroups },
      edit: runnable,
      retire,
      union,
      added: union.filter((id) => !held.has(id)),
      cost: {
        requests:
          raws.length +
          (runnable?.steps.length ?? 0) +
          retire.reduce((sum, rule) => sum + retireRequests(rule.status), 0),
        writes: (runnable ? 1 : 0) + retire.length,
      },
    },
  };
}

/**
 * Whether a fresh plan is the one the reader confirmed: the same kept rule
 * with the same groups and name, the same union, and the same rules to retire.
 * Anything else means Okta changed under the confirm, and the run refuses
 * rather than write a merge nobody reviewed.
 *
 * @param confirmed - The plan the confirm showed.
 * @param fresh - The plan from the run's own re-read.
 */
export function isSameMerge(confirmed: RuleMergePlan, fresh: RuleMergePlan): boolean {
  return (
    confirmed.kept.id === fresh.kept.id &&
    confirmed.kept.name === fresh.kept.name &&
    sameGroupSet(confirmed.kept.groupIds, fresh.kept.groupIds) &&
    sameGroupSet(confirmed.union, fresh.union) &&
    confirmed.retire.length === fresh.retire.length &&
    confirmed.retire.every((rule, i) => rule.id === fresh.retire[i].id)
  );
}
