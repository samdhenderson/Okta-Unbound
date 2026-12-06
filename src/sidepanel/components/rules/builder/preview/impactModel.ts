/**
 * @module sidepanel/components/rules/builder/preview/impactModel
 * @description What rides on each target group, one hop out, from the org snapshot: the
 * Group Push apps assigned the group, and the other rules that also assign into it.
 *
 * @remarks
 * - Pure: no I/O, no logging, no copy. It costs no request.
 * - The snapshot walks app-group assignments only for apps Okta flags `GROUP_PUSH`
 *   (`cache/appGroupSnapshot`), so the app list is exactly "Group Push apps assigned this
 *   group". Assignments to any other app are not in it and are never implied absent.
 * - A collection whose last walk did not finish answers nothing: a miss in a partial walk is
 *   not an absence.
 * - Once the reader has asked (`usePreviewAppsRead`), a group's {@link GroupImpact.assignedApps}
 *   is every app assigned to it, read from `GET /api/v1/groups/{id}/apps`, and
 *   {@link withAssignedApps} folds that in. Until then the Group Push list is the free
 *   answer, and it is never presented as the whole list.
 *
 * @see docs/rule-builder.md
 */
import type { GroupRuleStatus, OktaGroupRule } from '../../../../../shared/types';
import { splitShardedId } from '../../../../../shared/snapshot/types';
import { targetGroupIdsOf } from '../../../../../shared/membership/ruleExpression';

/** Why an impact row is not stated. */
export type ImpactWithheldReason = 'snapshot-unavailable' | 'apps-incomplete' | 'rules-incomplete';

/** An app, by id, with its label when the snapshot holds one. */
export interface ImpactApp {
  readonly id: string;
  readonly name?: string;
}

/** Another rule assigning into the group. */
export interface ImpactRule {
  readonly id: string;
  /** Untrusted tenant text. */
  readonly name: string;
  readonly status: GroupRuleStatus;
}

/** A list, or the reason it is not stated. */
export type ImpactList<T> =
  | { readonly state: 'known'; readonly items: readonly T[] }
  | { readonly state: 'withheld'; readonly reason: ImpactWithheldReason };

/** One target group's one-hop facts. */
export interface GroupImpact {
  readonly groupId: string;
  readonly pushApps: ImpactList<ImpactApp>;
  /**
   * Every app assigned the group, once `GET /api/v1/groups/{id}/apps` has been read
   * for it. Absent means not read, never "none": an empty array is a read that
   * found no assignment.
   */
  readonly assignedApps?: readonly ImpactApp[];
  readonly otherRules: ImpactList<ImpactRule>;
}

/** The impact block. */
export interface PreviewImpact {
  readonly groups: readonly GroupImpact[];
  /** The older of the two collections' last full walks, epoch millis; `null` when either never finished. */
  readonly snapshotAt: number | null;
}

/** The snapshot collections the impact reads, or `null` when no snapshot is mounted. */
export interface ImpactSnapshot {
  /** `appGroups` record ids, keyed `${appId}::${groupId}`. */
  readonly appGroupRecordIds: readonly string[];
  readonly appGroupsComplete: boolean;
  readonly appGroupsWalkedAt: number | null;
  /** App id → label. */
  readonly appNames: ReadonlyMap<string, string>;
  readonly rules: readonly OktaGroupRule[];
  readonly rulesComplete: boolean;
  readonly rulesWalkedAt: number | null;
}

const withheld = (reason: ImpactWithheldReason) => ({ state: 'withheld', reason }) as const;

/**
 * Build the one-hop impact for the target groups.
 *
 * @param targetGroupIds - The groups the rule assigns into.
 * @param editedRuleId - The rule being edited, left out of "other rules"; `null` for a new rule.
 * @param snapshot - The snapshot collections, or `null` when none is mounted.
 */
export function buildImpact(
  targetGroupIds: readonly string[],
  editedRuleId: string | null,
  snapshot: ImpactSnapshot | null,
): PreviewImpact {
  if (snapshot === null) {
    return {
      groups: targetGroupIds.map((groupId) => ({
        groupId,
        pushApps: withheld('snapshot-unavailable'),
        otherRules: withheld('snapshot-unavailable'),
      })),
      snapshotAt: null,
    };
  }

  const appsByGroup = new Map<string, ImpactApp[]>();
  for (const recordId of snapshot.appGroupRecordIds) {
    const split = splitShardedId(recordId);
    // A key that does not split names no app, so it is dropped rather than guessed.
    if (!split) continue;
    const name = snapshot.appNames.get(split.shardKey);
    const app: ImpactApp = name ? { id: split.shardKey, name } : { id: split.shardKey };
    const apps = appsByGroup.get(split.entityId);
    if (apps) apps.push(app);
    else appsByGroup.set(split.entityId, [app]);
  }

  const groups = targetGroupIds.map((groupId): GroupImpact => {
    const rules = snapshot.rules
      .filter((rule) => rule.id !== editedRuleId && targetGroupIdsOf(rule).includes(groupId))
      .map((rule) => ({ id: rule.id, name: rule.name, status: rule.status }));
    return {
      groupId,
      pushApps: snapshot.appGroupsComplete
        ? { state: 'known', items: appsByGroup.get(groupId) ?? [] }
        : withheld('apps-incomplete'),
      otherRules: snapshot.rulesComplete
        ? { state: 'known', items: rules }
        : withheld('rules-incomplete'),
    };
  });

  const { appGroupsWalkedAt: apps, rulesWalkedAt: rules } = snapshot;
  return { groups, snapshotAt: apps === null || rules === null ? null : Math.min(apps, rules) };
}

/**
 * Fold the apps read per group into the impact. A group with no entry in `read`
 * is left as it was (its Group Push list stays the answer for it).
 *
 * @param impact - The snapshot-built impact.
 * @param read - Group id → every app assigned that group, for groups whose read finished.
 */
export function withAssignedApps(
  impact: PreviewImpact,
  read: ReadonlyMap<string, readonly ImpactApp[]>,
): PreviewImpact {
  if (read.size === 0) return impact;
  return {
    ...impact,
    groups: impact.groups.map((group) => {
      const apps = read.get(group.groupId);
      return apps === undefined ? group : { ...group, assignedApps: apps };
    }),
  };
}
