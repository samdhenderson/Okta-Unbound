/**
 * @module sidepanel/selection/verbs/groupCleanupVerb
 * @description The group page's **Remove deprovisioned members**, as a verb on
 * the shared write flow — measure, confirm, running, outcome — rather than a
 * self-closing modal of its own.
 *
 * A factory, not a registry entry: its object is the one group on screen, which
 * no basket holds, so the rung builds it per group and runs it against
 * `EMPTY_BASKET` (the same shape as the rule rung's verbs).
 *
 * What it keeps from the operation it replaces, every one of them a guard:
 *
 * - an `APP_GROUP` is refused (`not-allowed`) — the app masters its membership;
 * - the confirm quotes what the **measurement** counted, never the roster's
 *   count from earlier;
 * - every DELETE goes through `runOperation`, and the run **stops at the first
 *   403**: the members after it are listed as not sent, and are not offered
 *   again, because they would hit the same permissions wall;
 * - one aggregate History entry and one audit entry per run.
 *
 * The rung's roster refresh is the host's `settled` callback, called once the
 * run has an outcome whatever it is — a run that stopped at a 403 leaves only
 * Okta knowing who is still a member, so the page re-reads rather than filtering.
 */
import { pluralize, type NounForms } from '@/shared/utils/plural';
import { userDisplayName } from '@/shared/utils/userDisplay';
import { RemovalRefused } from '../../hooks/useOktaApi/groupCleanup';
import type { Actor } from '../../hooks/useOktaApi/core';
import type { OktaUser } from '@/shared/types';
import type { CellValue } from '../../export/types';
import { MISS_CSV, MISS_RETRYABLE, missReasonOfResult, retryableMisses } from './misses';
import { statusOf } from './membershipRuns';
import type {
  BasketVerb,
  MissReason,
  VerbContext,
  VerbMiss,
  VerbOutcome,
  VerbPreflight,
} from './types';

const MEMBER: NounForms = { one: 'member', other: 'members' };

/** The group the verb acts on. */
export interface CleanupGroup {
  /** Okta group id. */
  id: string;
  /** Its name, as the page shows it. */
  name: string;
}

/** What the rung hears back. */
export interface GroupCleanupHost {
  /** Called once a run has an outcome. Wire it to the roster refresh. */
  settled: () => void;
}

/** What the measurement hands the run. */
interface CleanupPayload {
  groupName: string;
  users: OktaUser[];
  actor: Actor;
}

function isCleanupPayload(value: unknown): value is CleanupPayload {
  const payload = value as CleanupPayload | null;
  return typeof payload === 'object' && payload !== null && Array.isArray(payload.users);
}

/** A miss naming one member of the group. */
function memberMiss(user: OktaUser, reason: MissReason): VerbMiss {
  return { subject: { id: user.id, label: userDisplayName(user) }, reason };
}

/**
 * Remove the measured members and report each one.
 *
 * @param context - The run's context.
 * @param group - The group.
 * @param payload - What the measurement found.
 * @param host - The rung's callback.
 */
async function performCleanup(
  context: VerbContext,
  group: CleanupGroup,
  payload: CleanupPayload,
  host: GroupCleanupHost,
): Promise<VerbOutcome> {
  try {
    const removal = await context.api.removeDeprovisionedMembers(
      group.id,
      payload.groupName,
      payload.users,
      payload.actor,
    );

    const rows: CellValue[][] = [];
    const misses: VerbMiss[] = [];
    const unsent: OktaUser[] = [];
    let removed = 0;
    for (const item of removal.results) {
      const user = item.item;
      let reason: MissReason | null = null;
      if (item.status === 'skipped') reason = removal.cancelled ? 'stopped' : 'halted';
      else if (item.status === 'rejected') {
        reason =
          item.error instanceof RemovalRefused
            ? missReasonOfResult(item.error.result)
            : // Any other throw — a cancellation included, which can follow a
              // sent attempt — leaves the removal's fate unknown (`misses`).
              'no-answer';
      }
      if (reason === null) removed += 1;
      else {
        misses.push(memberMiss(user, reason));
        if (MISS_RETRYABLE[reason]) unsent.push(user);
      }
      rows.push([userDisplayName(user), user.id, reason === null ? 'removed' : MISS_CSV[reason]]);
    }

    const halted = misses.filter((miss) => miss.reason === 'halted').length;
    const total = payload.users.length;
    const summary =
      misses.length === 0
        ? `Removed ${pluralize(removed, MEMBER)} from ${payload.groupName}.`
        : `Removed ${removed.toLocaleString()} of ${total.toLocaleString()}.` +
          (halted > 0
            ? ` Stopped at a 403, so ${halted.toLocaleString()} ${halted === 1 ? 'was' : 'were'} not sent.`
            : '');

    return {
      status: statusOf(removed, misses.length),
      summary,
      misses,
      tally: { total, done: removed },
      runId: removal.runId,
      retryNotSent:
        retryableMisses(misses).length > 0
          ? removeDeprovisionedRetryVerb(group, { ...payload, users: unsent }, host)
          : undefined,
      detail: {
        filenameStem: 'deprovisioned-members-removed',
        headers: ['User', 'User ID', 'Outcome'],
        rows,
      },
    };
  } finally {
    host.settled();
  }
}

/**
 * The run again over only the members a stop left unsent.
 *
 * @param group - The group.
 * @param payload - The first run's measurement, narrowed to the unsent members.
 * @param host - The rung's callback.
 */
function removeDeprovisionedRetryVerb(
  group: CleanupGroup,
  payload: CleanupPayload,
  host: GroupCleanupHost,
): BasketVerb {
  const count = payload.users.length;
  return {
    id: 'remove-deprovisioned-retry',
    label: `Remove ${pluralize(count, MEMBER)}`,
    title: `Remove the deprovisioned members of ${group.name} that were not sent`,
    path: 'write',
    write: { effect: 'removes', records: 'BULK_REMOVE_USERS_FROM_GROUP' },
    needs: [],
    cost: () => ({ requests: 0, writes: 0 }),
    preflight: async (): Promise<VerbPreflight> => ({
      cost: { requests: count, writes: count },
      items: count,
      lines: [
        `Removes the ${pluralize(count, { one: 'deprovisioned member', other: 'deprovisioned members' })} of ${payload.groupName} that were never sent. If Okta refuses one (403), nothing after it is sent.`,
      ],
      payload,
    }),
    run: (context, preflight) => {
      const measured = preflight?.payload;
      if (!isCleanupPayload(measured))
        throw new Error('remove-deprovisioned-retry was run without its preflight');
      return performCleanup(context, group, measured, host);
    },
  };
}

/**
 * Remove every deprovisioned member of one group, on the shared write flow.
 *
 * @param group - The group on screen.
 * @param host - The rung's callback, for the roster refresh.
 */
export function removeDeprovisionedVerb(group: CleanupGroup, host: GroupCleanupHost): BasketVerb {
  return {
    id: 'remove-deprovisioned',
    label: 'Remove deprovisioned',
    title: 'Remove deprovisioned members',
    path: 'write',
    write: { effect: 'removes', records: 'BULK_REMOVE_USERS_FROM_GROUP' },
    needs: [],
    // The measurement: who is running it, the group's type, and its roster.
    cost: () => ({ requests: 2, walks: [{ count: 1, kind: 'membership' }], writes: 0 }),

    async preflight(context: VerbContext): Promise<VerbPreflight> {
      const measured = await context.api.measureDeprovisioned(group.id);
      if (measured.kind === 'app-group') {
        return {
          cost: { requests: 0, writes: 0 },
          items: 0,
          lines: [],
          refusal: {
            code: 'not-allowed',
            message: `${measured.groupName} is an app group: the app manages its membership, so no member is removed from here.`,
          },
        };
      }
      const count = measured.users.length;
      if (count === 0) {
        return {
          cost: { requests: 0, writes: 0 },
          items: 0,
          lines: [],
          refusal: {
            code: 'nothing-to-do',
            message: `${measured.groupName} has no deprovisioned member now.`,
          },
        };
      }
      return {
        // One DELETE per member; a 403 can end the run sooner, never later.
        cost: { requests: count, writes: count },
        items: count,
        lines: [
          `Removes ${pluralize(count, { one: 'deprovisioned member', other: 'deprovisioned members' })} from ${measured.groupName}. If Okta refuses one (403), nothing after it is sent.`,
        ],
        confirm: {
          title: `Remove ${pluralize(count, { one: 'deprovisioned member', other: 'deprovisioned members' })} from ${measured.groupName}`,
          label: `Remove ${pluralize(count, MEMBER)}`,
        },
        payload: {
          groupName: measured.groupName,
          users: measured.users,
          actor: measured.actor,
        } satisfies CleanupPayload,
      };
    },

    run(context: VerbContext, preflight?: VerbPreflight): Promise<VerbOutcome> {
      const payload = preflight?.payload;
      if (!isCleanupPayload(payload)) {
        throw new Error('remove-deprovisioned was run without its preflight');
      }
      return performCleanup(context, group, payload, host);
    },
  };
}
