/**
 * @module shared/membership/provenance
 * @description Turns Okta's own per-membership answer into the additive `provenance` field a
 * membership carries.
 *
 * @remarks
 * - The user-detail page classifies memberships with a client-side heuristic, because
 *   `GET /api/v1/users/{id}/groups` carries no attribution embed.
 *   `GET /api/v1/groups/{groupId}/users/{userId}/group-rules` returns the rules Okta itself says
 *   manage a membership, per row and on demand. This module joins that answer to the membership.
 * - {@link MemberRuleAttribution} has three states and only two are answers: `rules` gives
 *   provenance naming them, `no-rules` gives provenance with an **empty** list (still an
 *   answer), and `unknown` gives no provenance at all. Collapsing the last two would let a
 *   failed request render as a confident "added directly".
 * - {@link withMembershipProvenance} is additive: it never touches `membershipType`, `rules` or
 *   `attribution`. Okta's answer names rules without describing them, so overwriting the
 *   classifier's evaluable rules with bare references would cost the UI its clause-by-clause
 *   explanation.
 * - Rule names are end-user-controllable Okta data: nothing here is logged.
 */
import type { GroupMembership, MembershipProvenance } from '../types';
import type { MemberRuleAttribution } from './memberRuleAttribution';

/**
 * Convert Okta's three-state answer into a provenance, or nothing.
 *
 * @param answer - What Okta said about this membership.
 * @returns A {@link MembershipProvenance} for either of the two *answers*, and
 * `undefined` for `unknown`. The absence of an answer is never encoded as an
 * empty one.
 */
export function membershipProvenanceOf(
  answer: MemberRuleAttribution,
): MembershipProvenance | undefined {
  if (answer.state === 'unknown') return undefined;
  return {
    source: 'okta',
    // `no-rules` is an authoritative manual add: an empty list, not a missing one.
    rules: answer.state === 'rules' ? answer.rules.map(({ id, name }) => ({ id, name })) : [],
  };
}

/**
 * Attach Okta's answer to a membership.
 *
 * @param membership - The membership as the classifier produced it.
 * @param answer - What Okta said when asked about this membership.
 * @returns A copy carrying `provenance`, or **the original object** when Okta
 * said nothing, so a silent or failed read cannot leave a membership looking
 * like it was proven.
 */
export function withMembershipProvenance(
  membership: GroupMembership,
  answer: MemberRuleAttribution,
): GroupMembership {
  const provenance = membershipProvenanceOf(answer);
  return provenance ? { ...membership, provenance } : membership;
}
