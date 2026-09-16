/**
 * @module sidepanel/selection/verbs/definitions/reports
 * @description The three read verbs of the Reports pane: what these groups
 * share, who in them carries MFA, and what these rules hold up.
 *
 * Each one asks Okta a question the basket already names, states the answer as a
 * handful of counts, and carries the rows behind those counts as a
 * {@link VerbDetail} the pane offers as a CSV. Nothing here writes: every
 * `cost().writes` is `0`, and the registry pins that for any verb whose `path`
 * is not `write`.
 *
 * ## How the quoted cost is derived
 *
 * A {@link VerbCost} is arithmetic over the basket, never a guess
 * (`docs/claims.md`). The basket holds `{kind, id, name}` and nothing else — no
 * member counts — so what each verb can state exactly is the request it issues
 * **per ticked entity**:
 *
 * - `group-overlap` — one `/api/v1/groups/{id}/users?limit=200` page per group.
 * - `mfa-enrolment` — the same one page per group, to learn the roster.
 * - `rule-impact` — per rule, one `/api/v1/groups/rules/{id}` read (to learn the
 *   rule's target groups, which the basket does not carry) plus one rules
 *   listing, which a complete org snapshot serves for free.
 *
 * Everything past that is linear in a population **nobody has been told yet**:
 * further member pages for a group over 200, one `/factors` read per member once
 * the roster is known, one group-meta read plus one member walk per rule target.
 * Those land on the scheduler's plan ledger as they are spent, visible in the
 * activity bar, rather than as a number invented up front — the same rule
 * `useOktaApi/ruleImpact` already follows for its target-group walks. Where a
 * run learns the size of the next phase before paying for it, it says so through
 * {@link VerbContext.report} before spending it.
 *
 * ## What a partial answer is allowed to say
 *
 * A scan that came back short reports `'partly-done'` and names exactly how many
 * rows it covers; the short number is never presented as the whole. A fact that
 * did not load is an **absent** cell, never `0` — `scanGroupMfa` returning no
 * entry for a member is "not read", which is a different claim from "no
 * factors".
 */
import type { OktaUser } from '@/shared/types';
import { createLogger } from '@/shared/utils/logger';
import type { BasketVerb, VerbContext, VerbDetail, VerbOutcome } from '../types';
import type { SelectionBasket, SelectionKind } from '../../selectionStore';

const log = createLogger('BasketVerbs');

/** The smallest number of groups an overlap is a question about. */
const COMPARE_MIN = 2;

/** The largest cohort `compareGroups` accepts; it throws outside 2–5. */
const COMPARE_MAX = 5;

/** A ticked entity reduced to what every operation here needs. */
interface Ref {
  id: string;
  name: string;
}

/** The basket's entries of one kind, in pick order. */
function refsOfKind(basket: SelectionBasket, kind: SelectionKind): Ref[] {
  return basket.picked.filter((ref) => ref.kind === kind).map(({ id, name }) => ({ id, name }));
}

/** A person's display name, or `null` when the profile carried neither part. */
function fullName(user: OktaUser): string | null {
  const name = `${user.profile.firstName ?? ''} ${user.profile.lastName ?? ''}`.trim();
  return name.length > 0 ? name : null;
}

/**
 * Report which members a cohort of 2–5 groups share.
 *
 * Availability is `needs` plus one extra condition, because an overlap of a
 * single group is not a question. The upper bound is not in `isAvailable`: a
 * reader who ticked seven groups gets a stated refusal naming the range, which
 * is a better answer than a verb that silently disappears.
 */
export const groupOverlapVerb: BasketVerb = {
  id: 'group-overlap',
  label: 'Members these groups share',
  title: 'Report which members these groups share',
  path: 'read',
  needs: ['group'],
  isAvailable: (basket) => refsOfKind(basket, 'group').length >= COMPARE_MIN,
  unavailableReason: `Needs at least ${COMPARE_MIN} groups — an overlap of one group is not a question.`,

  /**
   * One member-listing request per group; a group over 200 members adds further
   * pages, which the walk's plan carries as it spends them.
   *
   * Outside 2–5 groups the run refuses before it reads anything, so the quote is
   * `0` — a refusal spends nothing.
   */
  cost(basket) {
    const groups = refsOfKind(basket, 'group').length;
    if (groups < COMPARE_MIN || groups > COMPARE_MAX) return { requests: 0, writes: 0 };
    return { requests: groups, writes: 0 };
  },

  async run({ basket, api, report }: VerbContext): Promise<VerbOutcome> {
    const groups = refsOfKind(basket, 'group');
    if (groups.length < COMPARE_MIN || groups.length > COMPARE_MAX) {
      return {
        status: 'refused',
        summary: `Comparing members takes ${COMPARE_MIN} to ${COMPARE_MAX} groups, and ${groups.length} are selected. Nothing was read.`,
      };
    }

    // `compareGroups` populates this cache as it walks, so the rows below carry
    // names and logins without a second request: the comparison returns ids.
    const memberCache = new Map<string, OktaUser[]>();
    const result = await api.compareGroups(
      groups,
      (current, total) => report(`Loaded members for ${current} of ${total} groups`),
      memberCache,
    );

    if (result.totalUniqueUsers === 0) {
      return {
        status: 'nothing-to-do',
        summary: `The ${groups.length} selected groups hold no members between them, so there is nothing to compare.`,
      };
    }

    // userId → the member row plus the selected groups they appear in.
    const seen = new Map<string, { user: OktaUser; groupNames: string[] }>();
    for (const group of groups) {
      for (const user of memberCache.get(group.id) ?? []) {
        const entry = seen.get(user.id);
        if (entry) entry.groupNames.push(group.name);
        else seen.set(user.id, { user, groupNames: [group.name] });
      }
    }

    const shared = [...seen.values()].filter((entry) => entry.groupNames.length > 1);
    const inEvery = result.intersection.length;

    const detail: VerbDetail = {
      filenameStem: 'group-overlap',
      headers: [
        'User ID',
        'Login',
        'Name',
        'Shared groups',
        'Shared group count',
        'In every selected group',
      ],
      rows: shared.map(({ user, groupNames }) => [
        user.id,
        user.profile.login || null,
        fullName(user),
        groupNames.join('; '),
        groupNames.length,
        groupNames.length === groups.length,
      ]),
    };

    return {
      status: 'done',
      summary: `Compared ${groups.length} groups holding ${result.totalUniqueUsers} distinct members: ${shared.length} are in more than one, and ${inEvery} are in every one.`,
      detail,
    };
  },
};

/**
 * Report MFA enrolment across the members of the selected groups.
 *
 * Two phases: walk each group's roster, then read one `/factors` per distinct
 * member. The second phase's size is not knowable until the first finishes, so
 * the run states it through `report` before spending it.
 */
export const mfaEnrolmentVerb: BasketVerb = {
  id: 'mfa-enrolment',
  label: 'MFA enrolment in these groups',
  title: "Report MFA enrolment for these groups' members",
  path: 'read',
  needs: ['group'],

  /**
   * One member-listing request per group. The factor reads are one request per
   * distinct member and are quoted to the reader the moment the roster is known
   * — the basket carries no member counts, so they cannot be quoted before it.
   */
  cost(basket) {
    return { requests: refsOfKind(basket, 'group').length, writes: 0 };
  },

  async run({ basket, api, report }: VerbContext): Promise<VerbOutcome> {
    const groups = refsOfKind(basket, 'group');

    const rosters = await api.runOperation(
      'MFA enrolment roster',
      groups,
      async (group, _index, planId) => ({
        group,
        members: await api.getAllGroupMembers(group.id, { planId }),
      }),
      {
        message: (progress) => `Loaded ${progress.completed}/${progress.total} group rosters`,
        // The exact part: one member-listing request per group. Pages past the
        // first raise the walk's own plan rather than this quote.
        plan: { endpoint: '/api/v1/groups', method: 'GET' },
      },
    );

    const unreadGroups = groups.length - rosters.completed;
    if (unreadGroups > 0) {
      log.warn('Some group rosters did not load for the MFA report', {
        groups: groups.length,
        unread: unreadGroups,
      });
    }

    // userId → the member row plus which selected groups placed them here.
    const members = new Map<string, { user: OktaUser; groupNames: string[] }>();
    for (const outcome of rosters.results) {
      if (outcome.status !== 'fulfilled' || !outcome.value) continue;
      for (const user of outcome.value.members) {
        const entry = members.get(user.id);
        if (entry) entry.groupNames.push(outcome.value.group.name);
        else members.set(user.id, { user, groupNames: [outcome.value.group.name] });
      }
    }

    if (members.size === 0) {
      return {
        status: unreadGroups > 0 ? 'partly-done' : 'nothing-to-do',
        summary:
          unreadGroups > 0
            ? `No members were read: ${unreadGroups} of ${groups.length} group rosters failed to load.`
            : `The ${groups.length} selected groups hold no members, so there are no factors to read.`,
      };
    }

    const userIds = [...members.keys()];
    report(`Reading factors for ${userIds.length} members: one request each.`);
    const factors = await api.scanGroupMfa(userIds, (current, total) =>
      report(`Read factors for ${current} of ${total} members`),
    );

    let enrolled = 0;
    let withoutFactor = 0;
    let unread = 0;
    const rows = [...members.values()].map(({ user, groupNames }) => {
      const result = factors.get(user.id);
      if (!result) unread += 1;
      else if (result.enrolled) enrolled += 1;
      else withoutFactor += 1;

      return [
        user.id,
        user.profile.login || null,
        fullName(user),
        groupNames.join('; '),
        // A member the scan never reached renders absent, not as a false `0`.
        result ? result.enrolled : null,
        result ? result.factorCount : null,
        result && result.factorLabels.length > 0 ? result.factorLabels.join('; ') : null,
      ];
    });

    const detail: VerbDetail = {
      filenameStem: 'mfa-enrolment',
      headers: [
        'User ID',
        'Login',
        'Name',
        'Groups',
        'MFA enrolled',
        'Active factor count',
        'Active factors',
      ],
      rows,
    };

    const read = userIds.length - unread;
    if (unread > 0 || unreadGroups > 0) {
      return {
        status: 'partly-done',
        summary: `Read factors for ${read} of ${userIds.length} members across ${rosters.completed} of ${groups.length} groups: ${enrolled} carry an active MFA factor and ${withoutFactor} carry none. The table lists ${rows.length} members; ${unread} carry no factor reading.`,
        detail,
      };
    }

    return {
      status: 'done',
      summary: `Read factors for ${read} members across ${groups.length} groups: ${enrolled} carry an active MFA factor and ${withoutFactor} carry none.`,
      detail,
    };
  },
};

/** One rule's capture, reduced to the rows and counts the report needs. */
interface RuleRows {
  ruleId: string;
  ruleName: string;
  targets: { groupId: string; groupName: string; memberCount: number; heldSolelyCount: number }[];
}

/**
 * Report what each selected rule currently holds up in its target groups.
 *
 * The basket carries a rule's id and name but not its target groups, so the run
 * reads each rule first and captures its impact second.
 */
export const ruleImpactVerb: BasketVerb = {
  id: 'rule-impact',
  label: 'What these rules hold up',
  // Not "what they would change if they ran now": `captureRuleImpact` answers
  // which members a rule is the *sole* source of, not who would lose access.
  // Naming it the second way would be a claim the data does not support
  // (`docs/claims.md`, and `shared/membership/ruleImpact`'s own header).
  title: 'Report what these rules currently hold up',
  path: 'read',
  needs: ['rule'],

  /**
   * Two requests per rule: one `/api/v1/groups/rules/{id}` read to learn the
   * rule's target groups, and one rules listing for the inventory the
   * attribution is computed against — served free from a complete org snapshot,
   * and one request per 200 rules otherwise.
   *
   * Each target group then costs one group-meta read plus a member walk, and the
   * target list does not exist until the rule has been read, so that spend lands
   * on the capture's own plan instead of in this quote.
   */
  cost(basket) {
    return { requests: refsOfKind(basket, 'rule').length * 2, writes: 0 };
  },

  async run({ basket, api, report }: VerbContext): Promise<VerbOutcome> {
    const rules = refsOfKind(basket, 'rule');

    const fetched = await api.runOperation(
      'Reading rule definitions',
      rules,
      async (rule) => ({ rule, raw: await api.getRawGroupRule(rule.id) }),
      {
        message: (progress) => `Read ${progress.completed}/${progress.total} rule definitions`,
        plan: { endpoint: '/api/v1/groups/rules', method: 'GET' },
      },
    );

    const inputs: { id: string; name: string; groupIds: string[] }[] = [];
    let unreadable = 0;
    let withoutTarget = 0;
    for (const outcome of fetched.results) {
      const raw = outcome.status === 'fulfilled' ? outcome.value?.raw : null;
      if (!raw || outcome.status !== 'fulfilled' || !outcome.value) {
        unreadable += 1;
        continue;
      }
      const groupIds = raw.actions?.assignUserToGroups?.groupIds ?? [];
      if (groupIds.length === 0) {
        withoutTarget += 1;
        continue;
      }
      inputs.push({
        id: outcome.value.rule.id,
        name: raw.name || outcome.value.rule.name,
        groupIds,
      });
    }
    if (unreadable > 0) {
      log.warn('Some rule definitions did not load for the impact report', {
        rules: rules.length,
        unreadable,
      });
    }

    if (inputs.length === 0) {
      return {
        status: unreadable > 0 ? 'partly-done' : 'nothing-to-do',
        summary:
          unreadable > 0
            ? `${unreadable} of the ${rules.length} selected rules could not be read, and the remaining ${withoutTarget} assign nobody to a group.`
            : `None of the ${rules.length} selected rules assign anyone to a group, so there is nothing to report.`,
      };
    }

    report(`Capturing impact for ${inputs.length} rules.`);
    // Each capture fans out over its own target groups, so this outer pass runs
    // one rule at a time rather than stacking two fan-outs on the scheduler.
    const captured = await api.runOperation(
      'Rule impact report',
      inputs,
      async (input): Promise<RuleRows | null> => {
        const summary = await api.captureRuleImpact(input);
        if (summary.emptyRuleInventory) {
          // No inventory means nothing to compare this rule against, which is a
          // different answer from "checked, nothing else holds these members" —
          // and it would read as a confident `0`. Withhold it instead.
          log.warn('Rule inventory was empty; withholding the impact row', { ruleId: input.id });
          return null;
        }
        return {
          ruleId: summary.ruleId,
          ruleName: summary.ruleName,
          targets: summary.targetGroups.map((target) => ({
            groupId: target.groupId,
            groupName: target.groupName,
            memberCount: target.memberCount,
            heldSolelyCount: target.heldSolelyCount,
          })),
        };
      },
      {
        concurrency: 1,
        message: (progress) => `Captured ${progress.completed}/${progress.total} rules`,
      },
    );

    const answered: RuleRows[] = [];
    for (const outcome of captured.results) {
      if (outcome.status === 'fulfilled' && outcome.value) answered.push(outcome.value);
    }

    const rows = answered.flatMap((rule) =>
      rule.targets.map((target) => [
        rule.ruleId,
        rule.ruleName,
        target.groupId,
        target.groupName,
        target.memberCount,
        target.heldSolelyCount,
      ]),
    );

    const targets = answered.flatMap((rule) => rule.targets);
    const memberships = targets.reduce((total, target) => total + target.memberCount, 0);
    const heldSolely = targets.reduce((total, target) => total + target.heldSolelyCount, 0);

    const detail: VerbDetail = {
      filenameStem: 'rule-impact',
      headers: [
        'Rule ID',
        'Rule name',
        'Target group ID',
        'Target group name',
        'Members',
        'Held by this rule alone',
      ],
      rows,
    };

    const summary = `Read ${answered.length} rules across ${rows.length} target groups: of ${memberships} memberships, ${heldSolely} are held by their rule alone.`;
    // A rule that assigns nobody to a group is answered — it holds nothing up —
    // even though it contributes no row.
    const unanswered = rules.length - answered.length - withoutTarget;

    if (unanswered > 0) {
      return {
        status: 'partly-done',
        summary: `${summary} The table covers ${answered.length} of the ${rules.length} selected rules; ${unanswered} could not be answered.`,
        detail,
      };
    }

    return { status: 'done', summary, detail };
  },
};

/** The Reports pane's read verbs. */
export default [groupOverlapVerb, mfaEnrolmentVerb, ruleImpactVerb];
