/**
 * @module shared/membership/memberSourceIndex
 * @description Per-member "why is this person in this group?", for surfaces
 * that show people rather than tallies.
 *
 * {@link module:shared/membership/groupSource.summarizeMemberSources} answers the
 * same question in aggregate and keeps only the counters — the right shape for a
 * meter, the wrong one for a list. This module keeps the verdicts, sharing
 * `memberSourceVerdict` with the summary so the meter's segment counts and a
 * filtered list's contents cannot disagree about who is in which bucket.
 *
 * No request is issued here and none is needed: the roster is already fetched with
 * `?expand=group-rules`, and `_embedded` survives validation and the entity cache,
 * so {@link readEmbeddedGroupRules} reads Okta's attribution straight back out.
 * A Group Detail row therefore gets Okta's answer for free where the User Detail
 * row must spend a request — `GET /api/v1/users/{id}/groups` carries no embed.
 *
 * The output is a `GroupMembership` because the whole explanation stack already
 * consumes one, so a group-side row explains a membership with the same words, and
 * the same hedging, as a user-side one. Unlike the summary, this runs the
 * client-side heuristic for every member even where Okta answered: Okta names
 * rules without describing them, and a clause-by-clause row needs the evaluable
 * rule. Provenance is attached additively by {@link withMembershipProvenance}.
 *
 * `otherRules` — the meter's aggregated tail — is presentation, not a fact about a
 * member, so a member's bucket here is always their natural one: their sole rule's
 * `rule:<id>`, or `multiRule`, `unattributed`, `ruleBased`, `direct`. A surface
 * that aggregates a tail unions the `rule:<id>` sets it folded together.
 */
import type { GroupMembership, GroupType, MembershipRule, OktaGroup, OktaUser } from '../types';
import type { MemberSourceBucketKey } from '../../sidepanel/components/groups/memberSourceBuckets';
import { analyzeMemberships } from '../utils/membershipAnalysis';
import { readEmbeddedGroupRules } from './memberRuleAttribution';
import { withMembershipProvenance } from './provenance';
import { memberSourceVerdict, type GroupIdentity, type MemberSourceVerdict } from './groupSource';

/** One member's classification, keyed back to the person it describes. */
export interface MemberSourceClassification {
  /** The member's Okta id. */
  userId: string;
  /**
   * The membership as the classifier produced it, with Okta's answer attached
   * as `provenance` when the embed carried one. Additive: `membershipType`,
   * `rules` and `attribution` still describe what the *classifier* concluded.
   */
  membership: GroupMembership;
  /** The exclusive verdict the meter and the filter share. */
  verdict: MemberSourceVerdict;
  /** The member's natural bucket — see the module note on `otherRules`. */
  bucket: MemberSourceBucketKey;
}

/** Per-member source facts for one group's roster. */
export interface MemberSourceIndex {
  /** Every member's classification, keyed by user id. */
  byUserId: ReadonlyMap<string, MemberSourceClassification>;
  /**
   * The members in each natural bucket, keyed by bucket. Sets rather than a
   * predicate: `otherRules` folds an arbitrary set of rules together.
   */
  userIdsByBucket: ReadonlyMap<MemberSourceBucketKey, ReadonlySet<string>>;
}

/**
 * Which bucket a verdict puts a member in, before any presentation-level
 * aggregation of the tail. Order mirrors the meter's: a sole rule owns the member;
 * else multi-rule; else deduced/indeterminate; else rule-managed with no single
 * rule to name.
 */
function bucketOf(verdict: MemberSourceVerdict): MemberSourceBucketKey {
  if (verdict.kind === 'direct') return 'direct';
  if (verdict.soleRuleId !== null) return `rule:${verdict.soleRuleId}`;
  if (verdict.multiRule) return 'multiRule';
  if (verdict.deduced) return 'unattributed';
  return 'ruleBased';
}

/**
 * Classify one member's membership of one group. Pure — no API calls. Runs the
 * client-side heuristic unconditionally, then attaches Okta's answer as provenance
 * where there was one.
 *
 * @param group - The group being explained (id/name/type).
 * @param member - The member row, ideally as fetched with `expand=group-rules`
 * so Okta's own attribution is available.
 * @param rules - Candidate rules, ideally those targeting the group.
 * @returns This member's {@link MemberSourceClassification}.
 */
export function classifyMemberSource(
  group: GroupIdentity,
  member: OktaUser,
  rules: MembershipRule[],
): MemberSourceClassification {
  // `analyzeMemberships` classifies one user's groups; feed it a single-group
  // list shaped as the `OktaGroup` it expects (only id/type/profile.name read).
  const oktaGroup: OktaGroup = {
    id: group.id,
    type: group.type,
    profile: { name: group.name },
  };

  const answer = readEmbeddedGroupRules(member);
  const heuristic = analyzeMemberships([oktaGroup], rules, member)[0];
  const verdict = memberSourceVerdict(answer, heuristic, group.type as GroupType | undefined);

  return {
    userId: member.id,
    // Additive, and `unknown` attaches nothing, so a silent or absent embed
    // cannot leave a membership looking proven.
    membership: withMembershipProvenance(heuristic, answer),
    verdict,
    bucket: bucketOf(verdict),
  };
}

/**
 * Classify every member of a group, and index them by user and by bucket. Pure —
 * every input is already in the entity cache, at one heuristic classification per
 * member.
 *
 * @param group - The group being explained (id/name/type).
 * @param members - The group's current members.
 * @param rules - Candidate rules, ideally those targeting the group.
 * @returns A {@link MemberSourceIndex} over exactly those members.
 *
 * @example
 * ```ts
 * const index = buildMemberSourceIndex(group, members, rules);
 * const manual = index.userIdsByBucket.get('direct') ?? new Set();
 * const why = index.byUserId.get(user.id)?.membership;
 * ```
 */
export function buildMemberSourceIndex(
  group: GroupIdentity,
  members: OktaUser[],
  rules: MembershipRule[],
): MemberSourceIndex {
  const byUserId = new Map<string, MemberSourceClassification>();
  const userIdsByBucket = new Map<MemberSourceBucketKey, Set<string>>();

  for (const member of members) {
    const classification = classifyMemberSource(group, member, rules);
    byUserId.set(member.id, classification);

    let bucket = userIdsByBucket.get(classification.bucket);
    if (!bucket) {
      bucket = new Set<string>();
      userIdsByBucket.set(classification.bucket, bucket);
    }
    bucket.add(member.id);
  }

  return { byUserId, userIdsByBucket };
}
