/**
 * @module sidepanel/selection/verbs/membershipRuns
 * @description The write half of the two combination verbs — add and remove
 * memberships — shared by the verbs themselves and by the **Retry N not sent**
 * verbs built from their outcomes.
 *
 * Every item the run set out to change ends in exactly one place: done, or a
 * typed {@link VerbMiss}. The CSV holds one row per item, so the count on screen
 * and the file always agree — an item the reader's stop left unsent has a row
 * saying so, rather than being counted as failed and missing from the file.
 *
 * A retry is a new write with its own confirm. Its preflight re-quotes exactly
 * the unsent pairs — no fresh read, since nothing was sent for them — and its
 * run is this same function over that subset.
 */
import { pluralize, type NounForms } from '@/shared/utils/plural';
import { userDisplayName } from '@/shared/utils/userDisplay';
import {
  logBulkAddAction,
  logBulkRemoveAction,
  logFailedMembershipRun,
  newRunId,
} from '@/shared/undoManager';
import type { BulkRemoveUsersMetadata, BulkUserInfo } from '@/shared/undoTypes';
import type { OktaUser } from '@/shared/types';
import type { RequestResult } from '@/shared/scheduler/types';
import type { CellValue } from '../../export/types';
import { MISS_CSV, MISS_RETRYABLE, missReasonOfItem, retryableMisses } from './misses';
import type {
  BasketVerb,
  VerbContext,
  VerbMiss,
  VerbOutcome,
  VerbPreflight,
  VerbStatus,
} from './types';

const MEMBERSHIP: NounForms = { one: 'membership', other: 'memberships' };

/** The minimal per-user record a bulk history entry keeps. */
function bulkUserInfo(user: OktaUser): BulkUserInfo {
  return {
    userId: user.id,
    userEmail: user.profile.email,
    userName: `${user.profile.firstName} ${user.profile.lastName}`,
  };
}

/** A group as a run names it. */
export interface GroupRef {
  id: string;
  name: string;
}

/** One membership the add run will write. */
export interface AddPair {
  group: GroupRef;
  user: OktaUser;
}

/** What Okta said about the source of one membership a removal would delete. */
export type RemovalSource =
  /** Okta named the rule(s) feeding this membership. Removing it writes an exclusion. */
  | { kind: 'rule-fed'; rules: { id: string; name: string }[] }
  /** Okta positively asserted that no rule feeds it — a manual add. */
  | { kind: 'manual' }
  /** Okta said nothing about it. Not "manual"; the absence of an answer. */
  | { kind: 'not-stated' };

/** One membership the remove run will delete. */
export interface Removal {
  groupId: string;
  groupName: string;
  user: OktaUser;
  source: RemovalSource;
}

/** Which kind of removal a History entry records — the ticked cohort, or a status sweep. */
export type RemovalKind = Extract<
  BulkRemoveUsersMetadata['operationType'],
  'selection' | 'inactive'
>;

/** How a run ended, from its two counts. Never `refused` for a run that tried. */
export function statusOf(done: number, missed: number): VerbStatus {
  if (missed === 0) return 'done';
  return done === 0 ? 'failed' : 'partly-done';
}

/** A miss naming a user in a group. */
function membershipMiss(user: OktaUser, group: GroupRef, reason: VerbMiss['reason']): VerbMiss {
  return {
    subject: { id: user.id, label: userDisplayName(user) },
    target: { id: group.id, label: group.name },
    reason,
  };
}

/** Per-group count lines for a retry's confirm: `Engineering — 2 memberships`. */
function perGroupLines(entries: readonly { groupId: string; groupName: string }[], verb: string) {
  const byGroup = new Map<string, { name: string; count: number }>();
  for (const entry of entries) {
    const bucket = byGroup.get(entry.groupId) ?? { name: entry.groupName, count: 0 };
    bucket.count += 1;
    byGroup.set(entry.groupId, bucket);
  }
  return [...byGroup.values()].map(
    ({ name, count }) => `${name}: ${pluralize(count, MEMBERSHIP)} to ${verb}.`,
  );
}

/* ------------------------------------------------------------------------- *
 * Add
 * ------------------------------------------------------------------------- */

/**
 * Write every pair, through one `runOperation`, and report each one.
 *
 * @param context - The run's context.
 * @param pairs - The memberships to write, in reading order.
 * @param groupCount - How many groups the run spans, for the summary.
 */
export async function performAdds(
  context: VerbContext,
  pairs: readonly AddPair[],
  groupCount: number,
): Promise<VerbOutcome> {
  if (pairs.length === 0) {
    return { status: 'nothing-to-do', summary: 'There was no membership to add.' };
  }

  const batch = await context.api.runOperation(
    'Add users to groups',
    [...pairs],
    // `skipUndoLog`: the history gets one entry per group below, not one per pair.
    async ({ group, user }): Promise<RequestResult> =>
      context.api.addUserToGroup(group.id, group.name, user, true),
    {
      message: (progress) => `Adding memberships (${progress.completed}/${progress.total})`,
      // One PUT per pair. `addUserToGroup` issues it itself, so it carries no
      // planId and this leg is the budget rather than the tally.
      plan: { endpoint: '/api/v1/groups', method: 'PUT' },
    },
  );

  const rows: CellValue[][] = [];
  const misses: VerbMiss[] = [];
  const unsent: AddPair[] = [];
  const addedByGroup = new Map<string, { name: string; users: BulkUserInfo[] }>();
  let added = 0;

  for (const item of batch.results) {
    const { group, user } = item.item;
    const reason = missReasonOfItem(item, batch.cancelled);
    if (reason === null) {
      added += 1;
      const bucket = addedByGroup.get(group.id) ?? { name: group.name, users: [] };
      bucket.users.push(bulkUserInfo(user));
      addedByGroup.set(group.id, bucket);
    } else {
      misses.push(membershipMiss(user, group, reason));
      if (MISS_RETRYABLE[reason]) unsent.push(item.item);
    }
    rows.push([
      group.name,
      group.id,
      userDisplayName(user),
      user.id,
      // The typed reason, never Okta's free-form error text.
      reason === null ? 'added' : MISS_CSV[reason],
    ]);
  }

  // Only what Okta confirmed, so a stopped or partly failed run still records
  // the memberships that did land.
  // One run, one History row: every group's entry shares this run's id.
  const runId = newRunId();
  for (const [groupId, { name, users }] of addedByGroup) {
    await logBulkAddAction(groupId, name, users, { runId });
  }
  // A run in which nothing landed still gets its row, marked failed, so its
  // outcome is kept and reopenable; it is never offered an Undo.
  if (added === 0) {
    await logFailedMembershipRun(
      'add',
      pairs.map(({ group }) => ({ id: group.id, name: group.name })),
      runId,
    );
  }

  return {
    status: statusOf(added, misses.length),
    summary:
      misses.length === 0
        ? `Added ${pluralize(added, MEMBERSHIP)} across ${pluralize(groupCount, 'group')}.`
        : `Added ${added.toLocaleString()} of ${pluralize(pairs.length, MEMBERSHIP)}.`,
    misses,
    tally: { total: pairs.length, done: added },
    runId,
    retryNotSent: retryableMisses(misses).length > 0 ? retryAddsVerb(unsent) : undefined,
    detail: {
      filenameStem: 'memberships-added',
      headers: ['Group', 'Group ID', 'User', 'User ID', 'Outcome'],
      rows,
    },
  };
}

/** Whether a payload is a retry's own. */
function isPairs(value: unknown): value is { pairs: AddPair[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { pairs?: unknown }).pairs)
  );
}

/**
 * The add run over exactly the pairs a stop left unsent.
 *
 * @param pairs - The unsent pairs, in reading order.
 */
export function retryAddsVerb(pairs: readonly AddPair[]): BasketVerb {
  const groups = new Set(pairs.map((pair) => pair.group.id)).size;
  return {
    id: 'add-users-to-groups-retry',
    label: 'Add to groups',
    title: 'Add the memberships that were not sent',
    path: 'write',
    write: { effect: 'adds', records: 'BULK_ADD_USERS_TO_GROUP' },
    needs: [],
    cost: () => ({ requests: 0, writes: 0 }),
    preflight: async (): Promise<VerbPreflight> => ({
      cost: { requests: pairs.length, writes: pairs.length },
      items: pairs.length,
      lines: perGroupLines(
        pairs.map((pair) => ({ groupId: pair.group.id, groupName: pair.group.name })),
        'add',
      ),
      payload: { pairs: [...pairs] },
    }),
    run: (context, preflight) => {
      const payload = preflight?.payload;
      if (!isPairs(payload))
        throw new Error('add-users-to-groups-retry was run without its preflight');
      return performAdds(context, payload.pairs, groups);
    },
  };
}

/* ------------------------------------------------------------------------- *
 * Remove
 * ------------------------------------------------------------------------- */

/**
 * Delete every membership, through one `runOperation`, and report each one.
 *
 * @param context - The run's context.
 * @param removals - The memberships to delete, in reading order.
 * @param kind - What History records the removal as.
 */
export async function performRemovals(
  context: VerbContext,
  removals: readonly Removal[],
  kind: RemovalKind = 'selection',
): Promise<VerbOutcome> {
  if (removals.length === 0) {
    return { status: 'nothing-to-do', summary: 'There was no membership to remove.' };
  }

  const batch = await context.api.runOperation(
    'Remove users from groups',
    [...removals],
    // `skipUndoLog`: the history gets one entry per group below, not one per member.
    async (removal, _index, planId) =>
      context.api.removeUserFromGroup(
        removal.groupId,
        removal.groupName,
        removal.user,
        true,
        planId,
      ),
    {
      message: (progress) => `Removing memberships (${progress.completed}/${progress.total})`,
      // One DELETE per membership, budgeted here and spent by the primitive
      // under this operation's planId.
      plan: { endpoint: '/api/v1/groups', method: 'DELETE' },
    },
  );

  const rows: CellValue[][] = [];
  const misses: VerbMiss[] = [];
  const unsent: Removal[] = [];
  const removedByGroup = new Map<string, { name: string; users: BulkUserInfo[] }>();
  let removed = 0;
  let ruleFedRemoved = 0;

  for (const item of batch.results) {
    const removal = item.item;
    const group = { id: removal.groupId, name: removal.groupName };
    const reason = missReasonOfItem(item, batch.cancelled);
    if (reason === null) {
      removed += 1;
      if (removal.source.kind === 'rule-fed') ruleFedRemoved += 1;
      const bucket = removedByGroup.get(group.id) ?? { name: group.name, users: [] };
      bucket.users.push(bulkUserInfo(removal.user));
      removedByGroup.set(group.id, bucket);
    } else {
      misses.push(membershipMiss(removal.user, group, reason));
      if (MISS_RETRYABLE[reason]) unsent.push(removal);
    }
    rows.push([
      removal.groupName,
      removal.groupId,
      userDisplayName(removal.user),
      removal.user.id,
      removal.source.kind,
      removal.source.kind === 'rule-fed'
        ? removal.source.rules.map((rule) => rule.name).join('; ')
        : '',
      // The typed reason, never Okta's free-form error text.
      reason === null ? 'removed' : MISS_CSV[reason],
    ]);
  }

  // Only what Okta confirmed, so a stopped or partly failed run still records
  // the memberships that did go.
  // One run, one History row: every group's entry shares this run's id.
  const runId = newRunId();
  for (const [groupId, { name, users }] of removedByGroup) {
    await logBulkRemoveAction(groupId, name, users, kind, undefined, { runId });
  }
  // A run in which nothing landed still gets its row, marked failed, so its
  // outcome is kept and reopenable; it is never offered an Undo.
  if (removed === 0) {
    await logFailedMembershipRun(
      'remove',
      removals.map(({ groupId, groupName }) => ({ id: groupId, name: groupName })),
      runId,
      kind,
    );
  }

  // Counted over what was actually removed: a rule-fed removal Okta refused
  // wrote no exclusion.
  const excluded =
    ruleFedRemoved === 0
      ? ''
      : ` ${pluralize(ruleFedRemoved, { one: 'removal was', other: 'removals were' })} fed by a rule, so those users are now on a rule’s exclusion list.`;

  return {
    status: statusOf(removed, misses.length),
    summary:
      misses.length === 0
        ? `Removed ${pluralize(removed, MEMBERSHIP)}.${excluded}`
        : `Removed ${removed.toLocaleString()} of ${pluralize(removals.length, MEMBERSHIP)}.${excluded}`,
    misses,
    tally: { total: removals.length, done: removed },
    runId,
    retryNotSent: retryableMisses(misses).length > 0 ? retryRemovalsVerb(unsent, kind) : undefined,
    detail: {
      filenameStem: 'memberships-removed',
      headers: ['Group', 'Group ID', 'User', 'User ID', 'Source', 'Feeding rules', 'Outcome'],
      rows,
    },
  };
}

/** Whether a payload is a removal retry's own. */
function isRemovals(value: unknown): value is { removals: Removal[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { removals?: unknown }).removals)
  );
}

/**
 * The remove run over exactly the memberships a stop left unsent.
 *
 * @param removals - The unsent removals, in reading order.
 * @param kind - What History records the removal as, as the first run did.
 */
export function retryRemovalsVerb(
  removals: readonly Removal[],
  kind: RemovalKind = 'selection',
): BasketVerb {
  return {
    id: 'remove-users-from-groups-retry',
    label: 'Remove from groups',
    title: 'Remove the memberships that were not sent',
    path: 'write',
    write: { effect: 'removes', records: 'BULK_REMOVE_USERS_FROM_GROUP' },
    needs: [],
    cost: () => ({ requests: 0, writes: 0 }),
    preflight: async (): Promise<VerbPreflight> => ({
      cost: { requests: removals.length, writes: removals.length },
      items: removals.length,
      lines: perGroupLines(removals, 'remove'),
      payload: { removals: [...removals] },
    }),
    run: (context, preflight) => {
      const payload = preflight?.payload;
      if (!isRemovals(payload)) {
        throw new Error('remove-users-from-groups-retry was run without its preflight');
      }
      return performRemovals(context, payload.removals, kind);
    },
  };
}
