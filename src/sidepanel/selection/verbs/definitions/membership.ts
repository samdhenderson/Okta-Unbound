/**
 * @module sidepanel/selection/verbs/definitions/membership
 * @description The two combination verbs — the ones that spend a basket of
 * **users** against a basket of **groups**.
 *
 * Both need `['user', 'group']`, so neither appears until both partitions hold
 * something. That is the whole gating story: there is no cross-kind section and
 * no strip that recomposes itself as rows are ticked
 * ({@link module:sidepanel/selection/verbs/types}).
 *
 * ## Why both of them read before they offer to write
 *
 * {@link addUsersToGroups} needs the ticked users themselves: a basket entry
 * carries `kind`, `id`, `name` and nothing else, and a membership write is
 * recorded against a real account. So the preflight resolves each ticked id to
 * an Okta user, and the write count it quotes is *resolved* users × groups
 * rather than ticked users × groups — an id the org no longer answers for is
 * named and left out instead of being counted into a total the run cannot reach.
 *
 * {@link removeUsersFromGroups} reads for a harder reason. Removing a member
 * Okta added **by a group rule** does not merely remove them: Okta writes that
 * user onto the rule's **exclusion list**, server-side, so that the rule does
 * not put them straight back. The removal sticks, and the rule no longer
 * describes its own membership. Which of these removals are rule-fed is not a
 * fact the basket holds, so the preflight walks each ticked group's membership
 * and splits them.
 *
 * ## The exclusion list is a one-way door from here
 *
 * `hooks/useOktaApi/ruleWrites` can create, delete, activate and deactivate a
 * rule. There is **no rule update call**, so an exclusion list this app caused
 * to be written cannot be cleared by this app. The preflight says that outright
 * whenever a rule-fed removal is in the run, and says nothing of the sort when
 * every removal is manual — the sentence is driven by the measured split, never
 * shown as boilerplate (`docs/claims.md`).
 *
 * ## Attribution comes from Okta, not from a second opinion
 *
 * A member's source is read off the membership listing this app already issues:
 * `expand=group-rules` embeds each member's feeding rules, and
 * {@link readEmbeddedGroupRules} reads it three-valued — `rules`, `no-rules`,
 * `unknown`. Attribution therefore costs **no extra requests**, and `unknown`
 * is reported as the absence it is rather than being folded into "manual".
 *
 * ## Audit entries, not undo
 *
 * Neither verb is undoable, and `hooks/useUndoAction` already declares as much
 * for both `BULK_ADD_USERS_TO_GROUP` and `BULK_REMOVE_USERS_FROM_GROUP`:
 * putting everyone back is a new run with its own cost and confirmation, not a
 * restore. The preflight lines say so before the reader agrees, and no outcome
 * here implies otherwise.
 *
 * Both still write the history: **one bulk entry per group**, listing the users
 * Okta confirmed, rather than one entry per membership. An N×M run would
 * otherwise land N×M entries against the history's 50-entry cap and evict every
 * unrelated action a reader might still want to undo. Each verb passes
 * `skipUndoLog` to the membership primitive, which keeps the cache invalidation
 * a hand-rolled write would lose.
 */
import { pluralize, type NounForms } from '@/shared/utils/plural';
import { userDisplayName } from '@/shared/utils/userDisplay';
import { readEmbeddedGroupRules } from '@/shared/membership/memberRuleAttribution';
import { logBulkAddAction, logBulkRemoveAction } from '@/shared/undoManager';
import type { BulkUserInfo } from '@/shared/undoTypes';
import type { OktaUser } from '@/shared/types';
import type { CellValue } from '../../../export/types';
import type { SelectionBasket, SelectionKind, SelectionRef } from '../../selectionStore';
import type { BasketVerb, VerbContext, VerbCost, VerbOutcome, VerbPreflight } from '../types';

/** Irregular plurals used in the facts these verbs state. */
const MEMBERSHIP: NounForms = { one: 'membership', other: 'memberships' };
const PERSON: NounForms = { one: 'person', other: 'people' };
const USER: NounForms = { one: 'user', other: 'users' };

/** The minimal per-user record a bulk history entry keeps. */
function bulkUserInfo(user: OktaUser): BulkUserInfo {
  return {
    userId: user.id,
    userEmail: user.profile.email,
    userName: `${user.profile.firstName} ${user.profile.lastName}`,
  };
}

/** The ticked entries of one partition, in pick order. */
function pickedOfKind(basket: SelectionBasket, kind: SelectionKind): SelectionRef[] {
  return basket.picked.filter((ref) => ref.kind === kind);
}

/**
 * The sentence both verbs end on: this cannot be taken back from here.
 *
 * Kept as one constant rather than two near-identical strings, because the two
 * `NOT_UNDOABLE` entries it mirrors say the same thing and drifting copy would
 * make one of the pair read as the softer promise.
 */
const NOT_UNDOABLE_LINE =
  'This cannot be undone here: putting every membership back is a new run with its own cost and confirmation, not a restore.';

/* ------------------------------------------------------------------------- *
 * Add users to groups
 * ------------------------------------------------------------------------- */

/** One user the add run will write, resolved to the account it will write against. */
interface ResolvedUser {
  /** Okta user id, as ticked. */
  id: string;
  /** The account Okta answered with. */
  user: OktaUser;
}

/** What the add preflight measured, handed to `run` so it resolves nothing twice. */
interface AddPayload {
  /** Ticked users that still resolve to an Okta account, in basket order. */
  users: ResolvedUser[];
  /** Ticked groups, in basket order. */
  groups: { id: string; name: string }[];
}

/** Whether a payload is the add verb's own. Narrows the opaque `VerbPreflight.payload`. */
function isAddPayload(value: unknown): value is AddPayload {
  const payload = value as AddPayload | null;
  return (
    typeof payload === 'object' &&
    payload !== null &&
    Array.isArray(payload.users) &&
    Array.isArray(payload.groups)
  );
}

/**
 * Add every ticked user to every ticked group.
 *
 * One `PUT /api/v1/groups/{groupId}/users/{userId}` per pair, so the run is
 * users × groups writes and the same number of requests. A membership a user
 * already holds is written again and left as it was — Okta's PUT is idempotent —
 * which is why the quote does not claim each write creates a membership.
 */
export const addUsersToGroups: BasketVerb = {
  id: 'add-users-to-groups',
  label: 'Add to groups',
  title: 'Add these users to these groups',
  path: 'write',
  needs: ['user', 'group'],

  /**
   * What the **preflight** costs: one user read per ticked user, and nothing
   * else. The run's own cost is quoted by {@link VerbPreflight.cost} once those
   * reads have said which ticked ids the org still answers for.
   */
  cost(basket: SelectionBasket): VerbCost {
    return { requests: pickedOfKind(basket, 'user').length, writes: 0 };
  },

  async preflight(context: VerbContext): Promise<VerbPreflight> {
    const ticked = pickedOfKind(context.basket, 'user');
    const groups = pickedOfKind(context.basket, 'group').map((ref) => ({
      id: ref.id,
      name: ref.name,
    }));

    const details = await context.api.batchGetUserDetails(
      ticked.map((ref) => ref.id),
      (current, total) => context.report(`Reading users (${current}/${total})`),
    );

    // Basket order, not completion order: a list that reshuffles with network
    // timing is a different list every time the reader opens it.
    const users: ResolvedUser[] = [];
    for (const ref of ticked) {
      const user = details.get(ref.id);
      if (user) users.push({ id: ref.id, user });
    }

    const writes = users.length * groups.length;
    const unresolved = ticked.length - users.length;

    const lines: string[] = [];
    if (writes > 0) {
      lines.push(
        `${pluralize(users.length, USER)} × ${pluralize(groups.length, 'group')} — ${pluralize(writes, MEMBERSHIP)} to write`,
      );
    }
    if (unresolved > 0) {
      lines.push(
        `${pluralize(unresolved, 'ticked user')} no longer ${unresolved === 1 ? 'resolves' : 'resolve'} to an Okta account, and ${unresolved === 1 ? 'is' : 'are'} left out of this run`,
      );
    }
    if (writes > 0) lines.push(NOT_UNDOABLE_LINE);

    return {
      cost: { requests: writes, writes },
      items: writes,
      lines,
      refusal:
        writes === 0
          ? {
              code: 'nothing-to-do',
              message: 'No ticked user resolves to an Okta account, so there is nothing to add.',
            }
          : undefined,
      payload: { users, groups } satisfies AddPayload,
    };
  },

  async run(context: VerbContext, preflight?: VerbPreflight): Promise<VerbOutcome> {
    const payload = preflight?.payload;
    if (!isAddPayload(payload)) {
      // The runner always preflights a write verb, so this is a broken client
      // rather than a state a reader can reach.
      throw new Error('add-users-to-groups was run without its preflight');
    }

    const pairs = payload.groups.flatMap((group) =>
      payload.users.map((entry) => ({ group, entry })),
    );
    if (pairs.length === 0) {
      return { status: 'nothing-to-do', summary: 'There was no membership to add.' };
    }

    const rows: CellValue[][] = [];
    let added = 0;
    const addedByGroup = new Map<string, { name: string; users: BulkUserInfo[] }>();

    await context.api.runOperation(
      'Add users to groups',
      pairs,
      async ({ group, entry }) => {
        // `skipUndoLog`: the history gets one entry per group below, not one per pair.
        const result = await context.api.addUserToGroup(group.id, group.name, entry.user, true);
        if (result.success) {
          added += 1;
          const bucket = addedByGroup.get(group.id) ?? { name: group.name, users: [] };
          bucket.users.push(bulkUserInfo(entry.user));
          addedByGroup.set(group.id, bucket);
        }
        rows.push([
          group.name,
          group.id,
          userDisplayName(entry.user),
          entry.id,
          result.success ? 'added' : 'failed',
          result.error ?? '',
        ]);
      },
      {
        message: (progress) => `Adding memberships (${progress.completed}/${progress.total})`,
        // One PUT per pair. `addUserToGroup` issues it itself, so it carries no
        // planId and this leg is the budget rather than the tally.
        plan: { endpoint: '/api/v1/groups', method: 'PUT' },
      },
    );

    // Only what Okta confirmed, so a cancelled or partly failed run still records
    // the memberships that did land.
    for (const [groupId, { name, users }] of addedByGroup) {
      await logBulkAddAction(groupId, name, users);
    }

    const failed = pairs.length - added;

    return {
      status: failed === 0 ? 'done' : added === 0 ? 'refused' : 'partly-done',
      summary:
        failed === 0
          ? `Added ${pluralize(added, MEMBERSHIP)} across ${pluralize(payload.groups.length, 'group')}.`
          : `Added ${pluralize(added, MEMBERSHIP)}; ${pluralize(failed, MEMBERSHIP)} failed and were left unchanged.`,
      detail: {
        filenameStem: 'memberships-added',
        headers: ['Group', 'Group ID', 'User', 'User ID', 'Outcome', 'Error'],
        rows,
      },
    };
  },
};

/* ------------------------------------------------------------------------- *
 * Remove users from groups
 * ------------------------------------------------------------------------- */

/** What Okta said about the source of one membership this run would remove. */
type RemovalSource =
  /** Okta named the rule(s) feeding this membership. Removing it writes an exclusion. */
  | { kind: 'rule-fed'; rules: { id: string; name: string }[] }
  /** Okta positively asserted that no rule feeds it — a manual add. */
  | { kind: 'manual' }
  /** Okta said nothing about it. Not "manual"; the absence of an answer. */
  | { kind: 'not-stated' };

/** One membership the remove run will delete. */
interface Removal {
  /** The group it is held in. */
  groupId: string;
  /** The group's display name, as it read when ticked. */
  groupName: string;
  /** The member, as the membership listing returned them. */
  user: OktaUser;
  /** What Okta said about where the membership came from. */
  source: RemovalSource;
}

/** What the remove preflight measured, handed to `run` so it re-walks nothing. */
interface RemovePayload {
  /** Every membership to delete, in basket order by group then by member. */
  removals: Removal[];
}

/** Whether a payload is the remove verb's own. */
function isRemovePayload(value: unknown): value is RemovePayload {
  const payload = value as RemovePayload | null;
  return typeof payload === 'object' && payload !== null && Array.isArray(payload.removals);
}

/** How many exclusions this run would add to one rule's list. */
interface RuleExclusion {
  /** Okta rule id. */
  id: string;
  /** Rule name, exactly as Okta returned it. */
  name: string;
  /** Members this run would write onto that rule's exclusion list. */
  count: number;
}

/**
 * Tally the exclusions per rule, in first-seen order.
 *
 * A member two rules feed lands on **both** exclusion lists, so they are counted
 * once per rule rather than once overall: the per-rule line states what happens
 * to that rule, and halving it across rules would understate every one of them.
 *
 * @param removals - The measured removals.
 * @returns One entry per rule this run would touch, largest first.
 */
function exclusionsByRule(removals: readonly Removal[]): RuleExclusion[] {
  const byRule = new Map<string, RuleExclusion>();
  for (const removal of removals) {
    if (removal.source.kind !== 'rule-fed') continue;
    for (const rule of removal.source.rules) {
      const existing = byRule.get(rule.id);
      if (existing) existing.count += 1;
      else byRule.set(rule.id, { id: rule.id, name: rule.name, count: 1 });
    }
  }
  return [...byRule.values()].sort((a, b) => b.count - a.count);
}

/** The per-group line: how many memberships go, and where each of them came from. */
function groupLine(name: string, group: readonly Removal[]): string {
  const count = (kind: RemovalSource['kind']) =>
    group.filter((removal) => removal.source.kind === kind).length;

  const parts: string[] = [];
  const ruleFed = count('rule-fed');
  const manual = count('manual');
  const notStated = count('not-stated');
  if (ruleFed > 0) parts.push(`${ruleFed.toLocaleString()} fed by a rule`);
  if (manual > 0) parts.push(`${manual.toLocaleString()} added manually`);
  if (notStated > 0) parts.push(`${notStated.toLocaleString()} with no source stated by Okta`);

  return `${name} — ${pluralize(group.length, MEMBERSHIP)} to remove: ${parts.join(', ')}`;
}

/**
 * Remove every ticked user from every ticked group they are a member of.
 *
 * The removals Okta attributes to a group rule are **not** symmetrical with the
 * manual ones: each writes its user onto that rule's exclusion list, which this
 * app has no call to clear. See the module header.
 */
export const removeUsersFromGroups: BasketVerb = {
  id: 'remove-users-from-groups',
  label: 'Remove from groups',
  title: 'Remove these users from these groups',
  path: 'write',
  needs: ['user', 'group'],

  /**
   * What the **preflight** costs: one membership walk per ticked group, and
   * nothing else. Which ticked users are actually members — and which of those
   * memberships a rule feeds — is what that walk is for.
   */
  cost(basket: SelectionBasket): VerbCost {
    return {
      requests: 0,
      walks: [{ count: pickedOfKind(basket, 'group').length, kind: 'membership' }],
      writes: 0,
    };
  },

  async preflight(context: VerbContext): Promise<VerbPreflight> {
    const groups = pickedOfKind(context.basket, 'group');
    const tickedUserIds = new Set(pickedOfKind(context.basket, 'user').map((ref) => ref.id));
    const byGroup = new Map<string, Removal[]>();

    const outcome = await context.api.runOperation(
      'Check group memberships',
      groups,
      async (group, _index, planId) => {
        const members = await context.api.getAllGroupMembers(group.id, { planId });
        const removals: Removal[] = [];
        for (const member of members) {
          if (!tickedUserIds.has(member.id)) continue;
          // Okta's own attribution, riding the listing already issued — never a
          // second, client-side opinion about where a membership came from.
          const attribution = readEmbeddedGroupRules(member);
          const source: RemovalSource =
            attribution.state === 'rules'
              ? { kind: 'rule-fed', rules: attribution.rules }
              : attribution.state === 'no-rules'
                ? { kind: 'manual' }
                : { kind: 'not-stated' };
          removals.push({ groupId: group.id, groupName: group.name, user: member, source });
        }
        byGroup.set(group.id, removals);
      },
      {
        message: (progress) => `Checking memberships (${progress.completed}/${progress.total})`,
        // One membership walk per group. The walk declares its own per-page
        // estimate, so the ledger stays honest as the pages arrive.
        plan: { endpoint: '/api/v1/groups', method: 'GET' },
      },
    );

    if (outcome.cancelled) {
      return {
        cost: { requests: 0, writes: 0 },
        items: 0,
        lines: [],
        refusal: {
          code: 'nothing-to-do',
          message: 'The membership check was cancelled, so nothing was measured.',
        },
      };
    }

    // Basket order, not completion order.
    const ordered = groups.map((group) => ({ group, removals: byGroup.get(group.id) ?? [] }));
    const removals = ordered.flatMap((entry) => entry.removals);

    if (removals.length === 0) {
      return {
        cost: { requests: 0, writes: 0 },
        items: 0,
        lines: [],
        refusal: {
          code: 'nothing-to-do',
          message: 'None of the ticked users is a member of any ticked group.',
        },
        payload: { removals } satisfies RemovePayload,
      };
    }

    const lines: string[] = [];
    for (const entry of ordered) {
      // A group contributing nothing is not a finding, and listing it as `0`
      // would pad the confirm with rows to read past (`docs/claims.md`).
      if (entry.removals.length > 0) lines.push(groupLine(entry.group.name, entry.removals));
    }

    const exclusions = exclusionsByRule(removals);
    for (const rule of exclusions) {
      lines.push(
        `Rule “${rule.name}” — this run adds ${pluralize(rule.count, PERSON)} to its exclusion list`,
      );
    }

    // Driven by the measured split: a run of purely manual removals never sees
    // this sentence, so its presence is itself a fact about the run.
    if (exclusions.length > 0) {
      lines.push(
        'An exclusion list cannot be cleared from here — this app can create, delete, activate and deactivate a rule, and nothing else. A rule-fed removal is reversible only in the Okta admin console.',
      );
    }

    const notStated = removals.filter((removal) => removal.source.kind === 'not-stated').length;
    if (notStated > 0) {
      lines.push(
        `Okta stated no source for ${pluralize(notStated, MEMBERSHIP)}, so this run cannot name the exclusion lists those removals would touch.`,
      );
    }

    lines.push(NOT_UNDOABLE_LINE);

    return {
      // One DELETE per membership. The run re-walks nothing: the preflight
      // already holds every member it will act on.
      cost: { requests: removals.length, writes: removals.length },
      items: removals.length,
      lines,
      payload: { removals } satisfies RemovePayload,
    };
  },

  async run(context: VerbContext, preflight?: VerbPreflight): Promise<VerbOutcome> {
    const payload = preflight?.payload;
    if (!isRemovePayload(payload)) {
      throw new Error('remove-users-from-groups was run without its preflight');
    }

    const { removals } = payload;
    if (removals.length === 0) {
      return { status: 'nothing-to-do', summary: 'There was no membership to remove.' };
    }

    const rows: CellValue[][] = [];
    let removed = 0;
    const removedByGroup = new Map<string, { name: string; users: BulkUserInfo[] }>();

    await context.api.runOperation(
      'Remove users from groups',
      removals,
      async (removal, _index, planId) => {
        // `skipUndoLog`: the history gets one entry per group below, not one per member.
        const result = await context.api.removeUserFromGroup(
          removal.groupId,
          removal.groupName,
          removal.user,
          true,
          planId,
        );
        if (result.success) {
          removed += 1;
          const bucket = removedByGroup.get(removal.groupId) ?? {
            name: removal.groupName,
            users: [],
          };
          bucket.users.push(bulkUserInfo(removal.user));
          removedByGroup.set(removal.groupId, bucket);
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
          result.success ? 'removed' : 'failed',
          result.success ? '' : (result.error ?? ''),
        ]);
      },
      {
        message: (progress) => `Removing memberships (${progress.completed}/${progress.total})`,
        // One DELETE per membership, budgeted here and spent by the primitive
        // under this operation's planId.
        plan: { endpoint: '/api/v1/groups', method: 'DELETE' },
      },
    );

    // Only what Okta confirmed, so a cancelled or partly failed run still records
    // the memberships that did go.
    for (const [groupId, { name, users }] of removedByGroup) {
      await logBulkRemoveAction(groupId, name, users, 'selection');
    }

    const failed = removals.length - removed;
    const ruleFed = removals.filter((removal) => removal.source.kind === 'rule-fed').length;
    const excluded =
      ruleFed === 0
        ? ''
        : ` ${pluralize(ruleFed, MEMBERSHIP)} ${ruleFed === 1 ? 'was' : 'were'} fed by a rule, so those users are now on a rule's exclusion list.`;

    return {
      status: failed === 0 ? 'done' : removed === 0 ? 'refused' : 'partly-done',
      summary:
        failed === 0
          ? `Removed ${pluralize(removed, MEMBERSHIP)}.${excluded}`
          : `Removed ${pluralize(removed, MEMBERSHIP)}; ${pluralize(failed, MEMBERSHIP)} failed and were left in place.${excluded}`,
      detail: {
        filenameStem: 'memberships-removed',
        headers: [
          'Group',
          'Group ID',
          'User',
          'User ID',
          'Source',
          'Feeding rules',
          'Outcome',
          'Error',
        ],
        rows,
      },
    };
  },
};

/** Both combination verbs, in the order they read. */
export default [addUsersToGroups, removeUsersFromGroups];
