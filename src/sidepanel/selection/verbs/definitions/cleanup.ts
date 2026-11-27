/**
 * @module sidepanel/selection/verbs/definitions/cleanup
 * @description The membership-hygiene verb: remove every member of the ticked
 * groups whose Okta account is no longer usable.
 *
 * "No longer usable" is three statuses, not one — `DEPROVISIONED`, `SUSPENDED`
 * and `LOCKED_OUT` — and the verb names all three rather than the shorter,
 * commoner, wrong word. A reader who confirms "remove deactivated members" and
 * finds suspended colleagues gone has been misled by a label
 * (`docs/claims.md`).
 *
 * ## Why this verb reads before it offers to write
 *
 * How many of a group's members are unusable is not a fact the basket holds, so
 * there is no honest way to quote the write's cost from the selection alone.
 * The preflight walks the memberships, counts what it finds, and only then does
 * the confirm get a number — one that was measured rather than projected. Its
 * `lines` are per group, so a reader can see the one group carrying all the
 * removals before agreeing to any of them.
 *
 * ## The run removes exactly what was counted
 *
 * The preflight keeps the members it counted, and the run deletes those —
 * through the same `membershipRuns.performRemovals` the combination verb uses —
 * so every removal is itemised: each one Okta confirmed, each one it refused
 * with its typed reason, and each one a stop left unsent, with a row in the CSV
 * for all of them and one History entry per group for what landed.
 */
import type { OktaUser } from '../../../../shared/types';
import type { SelectionBasket } from '../../selectionStore';
import type { BasketVerb, VerbContext, VerbCost, VerbOutcome, VerbPreflight } from '../types';
import { pluralize, pluralNoun, type NounForms } from '../../../../shared/utils/plural';
import { readEmbeddedGroupRules } from '../../../../shared/membership/memberRuleAttribution';
import { performRemovals, type Removal } from '../membershipRuns';

/** The statuses this verb treats as no longer usable. */
const INACTIVE_STATUSES = ['DEPROVISIONED', 'SUSPENDED', 'LOCKED_OUT'] as const;

/** Irregular plurals used in the verb's stated facts. */
const MEMBER: NounForms = { one: 'member', other: 'members' };
const INACTIVE: NounForms = { one: 'inactive member', other: 'inactive members' };

/** What the preflight measured for one group, carried through to the run. */
interface GroupFinding {
  /** Okta group id. */
  id: string;
  /** Display name, as it read when ticked. */
  name: string;
  /** How many of its members hold an unusable status. */
  inactive: number;
  /** How many members it has in total. */
  total: number;
  /** The members holding an unusable status — exactly what the run removes. */
  members: OktaUser[];
}

/** The preflight's own findings, handed back to `run` so it re-measures nothing. */
interface CleanupPayload {
  /** One entry per ticked group, in basket order. */
  findings: GroupFinding[];
}

/** The groups ticked in a basket, in pick order. */
const pickedGroups = (basket: SelectionBasket) =>
  basket.picked.filter((ref) => ref.kind === 'group');

/** Whether a payload is this verb's own. Narrows the opaque `VerbPreflight.payload`. */
function isCleanupPayload(value: unknown): value is CleanupPayload {
  return (
    typeof value === 'object' && value !== null && Array.isArray((value as CleanupPayload).findings)
  );
}

/**
 * Remove deactivated, suspended and locked-out members from every ticked group.
 *
 * Audit entries, not undo: putting every member back is a new bulk operation
 * with its own cost and confirmation, not a restore, which is why
 * `BULK_REMOVE_USERS_FROM_GROUP` is declared un-undoable in
 * `hooks/useUndoAction`.
 */
export const removeInactiveMembers: BasketVerb = {
  id: 'remove-inactive-members',
  label: 'Remove inactive members',
  title: 'Remove deactivated, suspended and locked-out members from these groups',
  path: 'write',
  write: { effect: 'removes', records: 'BULK_REMOVE_USERS_FROM_GROUP' },
  needs: ['group'],

  /**
   * What the **preflight** costs: one membership walk per ticked group, and
   * nothing else. The run's own cost is not knowable until that walk has
   * counted, and is quoted by {@link VerbPreflight.cost} instead.
   */
  cost(basket: SelectionBasket): VerbCost {
    return {
      requests: 0,
      walks: [{ count: pickedGroups(basket).length, kind: 'membership' }],
      writes: 0,
    };
  },

  async preflight(context: VerbContext): Promise<VerbPreflight> {
    const groups = pickedGroups(context.basket);
    const findings: GroupFinding[] = [];

    const outcome = await context.api.runOperation(
      'Count inactive members',
      groups,
      async (group, _index, planId) => {
        const members = await context.api.getAllGroupMembers(group.id, { planId });
        const unusable = members.filter((member) =>
          (INACTIVE_STATUSES as readonly string[]).includes(member.status),
        );
        findings.push({
          id: group.id,
          name: group.name,
          inactive: unusable.length,
          total: members.length,
          members: unusable,
        });
      },
      {
        message: (progress) =>
          `Counting inactive members (${progress.completed}/${progress.total})`,
        // One membership walk per group. The walk itself declares its own
        // per-page estimate, so the ledger stays honest as the pages arrive.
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
          message: 'The count was cancelled, so nothing was measured.',
        },
      };
    }

    // Basket order, not completion order: a findings list that reshuffles with
    // network timing is a different list every time the reader opens it.
    const byId = new Map(findings.map((finding) => [finding.id, finding]));
    const ordered = groups.map((group) => byId.get(group.id)).filter((f): f is GroupFinding => !!f);

    const removals = ordered.reduce((sum, finding) => sum + finding.inactive, 0);
    const withRemovals = ordered.filter((finding) => finding.inactive > 0);

    // Only groups with something to remove are listed. A group contributing
    // nothing to the run is not a finding, and listing it as `0` would pad the
    // confirm with rows the reader has to read past (`docs/claims.md`).
    const lines = ordered
      .filter((finding) => finding.inactive > 0)
      .map(
        (finding) =>
          `${finding.name}: ${finding.inactive.toLocaleString()} of ${finding.total.toLocaleString()} ${pluralNoun(finding.total, MEMBER)} ${finding.inactive === 1 ? 'is' : 'are'} deactivated, suspended or locked out.`,
      );

    return {
      // One DELETE per counted member, and nothing else: the run removes the
      // members this walk found rather than walking again.
      cost: { requests: removals, writes: removals },
      items: removals,
      lines,
      confirm:
        removals === 0
          ? undefined
          : withRemovals.length === 1
            ? {
                title: `Remove ${pluralize(removals, INACTIVE)} from ${withRemovals[0].name}`,
                label: `Remove ${pluralize(removals, MEMBER)}`,
              }
            : {
                title: `Remove ${pluralize(removals, INACTIVE)} from ${pluralize(withRemovals.length, 'group')}`,
                label: `Remove ${pluralize(removals, MEMBER)}`,
              },
      payload: { findings: ordered } satisfies CleanupPayload,
    };
  },

  async run(context: VerbContext, preflight?: VerbPreflight): Promise<VerbOutcome> {
    const payload = preflight?.payload;
    if (!isCleanupPayload(payload)) {
      // The runner always preflights a write verb, so this is a broken client
      // rather than a state a reader can reach.
      throw new Error('remove-inactive-members was run without its preflight');
    }

    // The members the confirm counted, in basket order — with Okta's own
    // attribution, which rides the listing the preflight already read.
    const removals: Removal[] = payload.findings.flatMap((finding) =>
      finding.members.map((user) => {
        const attribution = readEmbeddedGroupRules(user);
        return {
          groupId: finding.id,
          groupName: finding.name,
          user,
          source:
            attribution.state === 'rules'
              ? { kind: 'rule-fed' as const, rules: attribution.rules }
              : attribution.state === 'no-rules'
                ? { kind: 'manual' as const }
                : { kind: 'not-stated' as const },
        };
      }),
    );
    if (removals.length === 0) {
      return { status: 'nothing-to-do', summary: 'No group held a member to remove.' };
    }
    return performRemovals(context, removals, 'inactive');
  },
};

export default removeInactiveMembers;
