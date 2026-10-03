/**
 * @module shared/membership/groupSource
 * @description Pure "why does this group exist?" aggregation.
 *
 * Given a group's current members and the rules that target it, splits the
 * membership into manual (DIRECT) vs rule-managed (RULE_BASED) and tallies how
 * many members each feeding rule accounts for.
 *
 * Attribution is answered from two sources, in priority order:
 *
 * 1. **Okta itself.** When the membership listing was read with
 *    `expand=group-rules`, each member carries the rules Okta says put them
 *    there — the same data the admin console's own "assigned by rule" column
 *    shows. Free (no extra request) and authoritative, so it wins outright.
 *    See {@link module:shared/membership/memberRuleAttribution}.
 * 2. **The client-side heuristic**, for any member Okta said nothing about:
 *    `shared/utils/membershipAnalysis.analyzeMemberships`. Members it could only
 *    attribute by guessing are counted as `unattributed`, letting callers
 *    distinguish "rule-managed" from "probably rule-managed".
 *
 * The fallback is not vestigial: `expand=group-rules` is a private, undocumented
 * parameter, so an org that ignores it still gets the heuristic.
 *
 * The user view (`sidepanel/hooks/useUserMemberships`) has no source 1, so it runs
 * source 2 alone. The reconciliation contract (pinned by
 * `attributionParity.test.ts`): where {@link readEmbeddedGroupRules} answers
 * `unknown`, both views run the same heuristic over the same inputs and must
 * agree; where it answers `rules` or `no-rules`, this view is Okta-asserted and the
 * user view client-evaluated, and the difference is *provenance*, carried by
 * {@link RuleMemberCounts.oktaAttributedCount} /
 * {@link RuleMemberCounts.clientAttributedCount}. Provenance is not a fourth
 * `MembershipAttribution` value.
 *
 * A rule is counted two ways, because only one of them can be drawn as a bar:
 *
 * - {@link MemberSourceBreakdown.byRule} counts **attributions** — "how many of
 *   this group's members does this rule account for?" A member Okta credits to
 *   two rules is counted in both, so these sum to more than `ruleBased`.
 * - {@link MemberSourceBreakdown.byRuleMembers} counts **people, exclusively** —
 *   members that rule *alone* explains — with multi-rule members pulled out into
 *   {@link MemberSourceBreakdown.multiRuleMembers}. Those buckets are disjoint,
 *   so a stacked meter built from them can never over-fill its track.
 *
 * @see {@link summarizeMemberSources}
 */

import type { OktaGroup, OktaUser, MembershipRule, GroupType, GroupMembership } from '../types';
import {
  attributionNamesRules,
  createGroupMembershipClassifier,
  isDeducedAttribution,
} from '../utils/membershipAnalysis';
import { readEmbeddedGroupRules, type MemberRuleAttribution } from './memberRuleAttribution';

/** A feeding rule and how many of the group's members it accounts for. */
export interface RuleContribution {
  ruleId: string;
  ruleName: string;
  /** Members attributed to this rule for the group. */
  count: number;
}

/**
 * One feeding rule counted the way a **stacked meter** needs it: people rather than
 * attributions, plus where the attribution came from. {@link RuleContribution}
 * cannot drive a meter, because a member credited to two rules is counted under
 * both and the segments would over-fill the track.
 */
export interface RuleMemberCounts {
  ruleId: string;
  ruleName: string;
  /**
   * Members whose **only** attributed rule is this one, and whose membership was
   * not merely inferred. Mutually exclusive across rules and disjoint from
   * {@link MemberSourceBreakdown.multiRuleMembers} and
   * {@link MemberSourceBreakdown.unattributed}, which is what makes a stacked
   * meter's segments add up. A deduced member is excluded — `unattributed`
   * already carries it.
   */
  soleCount: number;
  /**
   * Attributions to this rule that **Okta itself** asserted, via the member
   * listing's `_embedded['group-rules']`. A fact, not a deduction.
   */
  oktaAttributedCount: number;
  /**
   * Attributions to this rule the **client-side heuristic** produced. Never Okta's
   * own answer, so a UI must not present these with the weight of a fact. An
   * `ambiguous` member is credited to no rule at all and appears only in
   * {@link MemberSourceBreakdown.unattributed}.
   *
   * `oktaAttributedCount + clientAttributedCount` equals this rule's entry in
   * {@link MemberSourceBreakdown.byRule}.
   */
  clientAttributedCount: number;
}

/** The manual-vs-rule breakdown of a group's membership. */
export interface MemberSourceBreakdown {
  /** Total members analyzed. */
  total: number;
  /** Members with no attributed rule (manual adds). */
  direct: number;
  /** Members attributed to a feeding rule. */
  ruleBased: number;
  /**
   * Members counted as rule-managed only *inferentially* (`attribution:
   * 'inferred'` or `'ambiguous'`; see
   * `shared/utils/membershipAnalysis.isDeducedAttribution`).
   *
   * **A subset of `ruleBased`, not a fourth disjoint bucket** — the invariants are
   * `direct + ruleBased === total` and `unattributed <= ruleBased`. A UI wanting
   * three exclusive buckets renders `ruleBased - unattributed` as "confirmed
   * rule-managed". A member Okta attributed itself is never counted here.
   */
  unattributed: number;
  /**
   * Per-rule contribution, sorted by count descending. A member attributed to two
   * rules is credited to both, so these can sum to more than `ruleBased`: `byRule`
   * counts attributions, not members.
   */
  byRule: RuleContribution[];
  /**
   * The same rules as {@link byRule}, counted as **people** so a meter can draw one
   * mutually-exclusive segment per rule, sorted by `soleCount` descending. The
   * invariant is `Σ soleCount + multiRuleMembers + unattributed <= ruleBased`, so
   * the remainder — rule-managed members no single named rule explains, typically
   * an `APP_GROUP`'s — stays non-negative.
   *
   * **Optional**: `undefined` means per-rule exclusivity was never computed, which
   * is *unknown*, not "no rules". Consumers fall back to one aggregate
   * rule-managed segment.
   */
  byRuleMembers?: RuleMemberCounts[];
  /**
   * Members attributed to **more than one** rule at once, counted once each — the
   * reason per-rule segments cannot be drawn from {@link byRule}. `undefined`
   * alongside an absent {@link byRuleMembers} means "not computed"; `0` means
   * "computed, and there were none".
   */
  multiRuleMembers?: number;
}

/**
 * One member's exclusive membership verdict — the decision the meter, the filter
 * and the counters all have to agree on.
 *
 * Two consumers need the same answer at different costs:
 * {@link summarizeMemberSources} wants tallies and runs the heuristic only where
 * Okta's embed said nothing, while `buildMemberSourceIndex` needs a full
 * {@link GroupMembership} per member and runs it for everyone. Sharing the branch
 * but not the heuristic call keeps the two from disagreeing about which bucket
 * someone is in.
 */
export interface MemberSourceVerdict {
  /** The coarse, exclusive split: a rule put them here, or nothing did. */
  kind: 'ruleBased' | 'direct';
  /**
   * Rules credited with this membership. Empty for a manual add, and for a
   * rule-managed member no named rule explains (an `APP_GROUP`'s members, or an
   * `ambiguous` attribution carrying candidates rather than an answer).
   */
  credited: readonly { id: string; name: string }[];
  /** Whether `credited` came from Okta's embed or from the client heuristic. */
  creditedBy: 'okta' | 'client';
  /**
   * Rule-managed by deduction rather than by evidence — the `unattributed` tally,
   * and why such a member owns no exclusive rule segment.
   */
  deduced: boolean;
  /** The single rule that exclusively explains this member, or `null`. */
  soleRuleId: string | null;
  /** Two or more distinct rules credit this member. */
  multiRule: boolean;
}

/** A manual add — the one verdict with nothing to say about rules. */
const DIRECT_VERDICT: MemberSourceVerdict = {
  kind: 'direct',
  credited: [],
  creditedBy: 'client',
  deduced: false,
  soleRuleId: null,
  multiRule: false,
};

/**
 * Decide one member's verdict from Okta's answer and, where that does not settle
 * it, the client-side classification. Pure and total, and runs no heuristic itself
 * — the caller supplies one, so {@link summarizeMemberSources} can skip computing
 * one on the paths that never consult it.
 *
 * @param answer - What Okta's `expand=group-rules` embed said about this member.
 * @param heuristic - The client-side classification, or `null` when the caller
 * has not computed one. Required only on the fallback path; passing `null`
 * there yields a `direct` verdict, matching the classifier's own treatment of a
 * membership it cannot call rule-based.
 * @param groupType - The group's type. `APP_GROUP` is the one type where an
 * empty embed says nothing, because the source is the application rather than a
 * group rule.
 * @returns The member's {@link MemberSourceVerdict}.
 */
export function memberSourceVerdict(
  answer: MemberRuleAttribution,
  heuristic: GroupMembership | null,
  groupType: GroupType | undefined,
): MemberSourceVerdict {
  // Okta named the feeding rule(s): authoritative, never `unattributed`.
  // `readEmbeddedGroupRules` already collapsed duplicate ids, so `length` is a
  // distinct-rule count and a `rules` state always carries at least one.
  if (answer.state === 'rules') {
    const sole = answer.rules.length === 1 ? answer.rules[0].id : null;
    return {
      kind: 'ruleBased',
      credited: answer.rules,
      creditedBy: 'okta',
      deduced: false,
      soleRuleId: sole,
      multiRule: sole === null,
    };
  }

  // Okta asserted "no rule feeds this member" — an exactly-known manual add. Not
  // applied to APP_GROUPs, where the source is the application, so an empty embed
  // says nothing and the heuristic's classification still stands.
  if (answer.state === 'no-rules' && groupType !== 'APP_GROUP') return DIRECT_VERDICT;

  // Okta told us nothing about this member — the heuristic decides.
  if (!heuristic || heuristic.membershipType !== 'RULE_BASED') return DIRECT_VERDICT;

  const deduced = isDeducedAttribution(heuristic.attribution);

  // An `ambiguous` attribution carries a candidate *set*, not an answer, so
  // crediting its entries would inflate every candidate rule's count by a member
  // none was shown to explain. `deduced` already carries them.
  if (!attributionNamesRules(heuristic.attribution)) {
    return { ...DIRECT_VERDICT, kind: 'ruleBased', deduced };
  }

  // Exclusive counting, mirroring the Okta path. A deduced member owns no rule
  // segment, or one person would be counted in two.
  const sole = !deduced && heuristic.rules.length === 1 ? heuristic.rules[0].id : null;
  return {
    kind: 'ruleBased',
    credited: heuristic.rules.map(({ id, name }) => ({ id, name })),
    creditedBy: 'client',
    deduced,
    soleRuleId: sole,
    multiRule: !deduced && heuristic.rules.length > 1,
  };
}

/** Minimal group identity the aggregation needs. */
export interface GroupIdentity {
  id: string;
  name: string;
  type: GroupType;
}

/**
 * Split a group's members into manual vs rule-managed and tally each feeding rule's
 * contribution. Per member, Okta's own attribution wins where the row carries it;
 * otherwise the client-side heuristic decides.
 *
 * @param group - The group being explained (id/name/type).
 * @param members - The group's current members. Rows fetched with
 * `expand=group-rules` carry Okta's attribution and are read authoritatively;
 * rows without it fall back to the heuristic, member by member.
 * @param rules - Candidate rules (ideally those targeting the group). Only the
 * fallback path consults them — Okta's embed already names its rules.
 * @returns A {@link MemberSourceBreakdown}. Pure — no API calls.
 */
export function summarizeMemberSources(
  group: GroupIdentity,
  members: OktaUser[],
  rules: MembershipRule[],
): MemberSourceBreakdown {
  // The heuristic classifies against an OktaGroup; shape one from the identity
  // (only id/type/profile.name are read). One classifier serves every member, so
  // the scan for this group's targeting rules runs once, not once per member.
  const oktaGroup: OktaGroup = {
    id: group.id,
    type: group.type,
    profile: { name: group.name },
  };
  const classifyMember = createGroupMembershipClassifier(oktaGroup, rules);

  let direct = 0;
  let ruleBased = 0;
  let unattributed = 0;
  let multiRuleMembers = 0;
  const ruleCounts = new Map<string, RuleContribution>();
  const ruleMembers = new Map<string, RuleMemberCounts>();

  const credit = (ruleId: string, ruleName: string) => {
    const existing = ruleCounts.get(ruleId);
    if (existing) existing.count++;
    else ruleCounts.set(ruleId, { ruleId, ruleName, count: 1 });
  };

  const memberCounts = (ruleId: string, ruleName: string): RuleMemberCounts => {
    const existing = ruleMembers.get(ruleId);
    if (existing) return existing;
    const created: RuleMemberCounts = {
      ruleId,
      ruleName,
      soleCount: 0,
      oktaAttributedCount: 0,
      clientAttributedCount: 0,
    };
    ruleMembers.set(ruleId, created);
    return created;
  };

  for (const member of members) {
    const answer = readEmbeddedGroupRules(member);

    // Computed only where the verdict consults it: Okta's `rules` answer and its
    // non-APP_GROUP `no-rules` answer each settle the question on their own.
    const needsHeuristic =
      answer.state === 'unknown' || (answer.state === 'no-rules' && group.type === 'APP_GROUP');
    const heuristic = needsHeuristic ? classifyMember(member) : null;

    const verdict = memberSourceVerdict(answer, heuristic, group.type);

    if (verdict.kind === 'direct') {
      direct++;
      continue;
    }

    ruleBased++;
    if (verdict.deduced) unattributed++;

    for (const rule of verdict.credited) {
      credit(rule.id, rule.name);
      const counts = memberCounts(rule.id, rule.name);
      if (verdict.creditedBy === 'okta') counts.oktaAttributedCount++;
      else counts.clientAttributedCount++;
    }

    // Exclusive counting: one rule owns the member, or the multi-rule bucket does.
    if (verdict.soleRuleId !== null) {
      const sole = verdict.credited.find((rule) => rule.id === verdict.soleRuleId);
      if (sole) memberCounts(sole.id, sole.name).soleCount++;
    } else if (verdict.multiRule) {
      multiRuleMembers++;
    }
  }

  const byRule = Array.from(ruleCounts.values()).sort((a, b) => b.count - a.count);
  const byRuleMembers = Array.from(ruleMembers.values()).sort(
    (a, b) =>
      b.soleCount - a.soleCount ||
      b.oktaAttributedCount +
        b.clientAttributedCount -
        (a.oktaAttributedCount + a.clientAttributedCount) ||
      a.ruleName.localeCompare(b.ruleName),
  );

  return {
    total: members.length,
    direct,
    ruleBased,
    unattributed,
    byRule,
    byRuleMembers,
    multiRuleMembers,
  };
}
