/**
 * @module sidepanel/components/users/membershipVerdict
 * @description One membership, one verdict: the short badge a Groups-pane row wears, the bucket it
 * is counted in, and the explanation it carries on hover.
 *
 * @remarks
 * - It never forms a second opinion. Every branch mirrors `shared/membership/sourceLine`'s branch
 *   order, and {@link MembershipVerdict.title} is that module's `description` verbatim.
 * - `primary` and `success` are for answers, `warning` for anything the classifier deduced. That
 *   difference is also published structurally as {@link isMembershipAttributionDeduced}: a caller
 *   deciding whether it may assert a consequence asks the predicate, never the badge.
 * - Labels stay short. At the 360px side-panel floor a long pill eats the group name beside it,
 *   and the disclosure spells the detail out in full.
 */
import type { BadgeVariant } from '../shared';
import { membershipSourceLine, sourceLineLabel } from '../../../shared/membership/sourceLine';
import { isDeducedAttribution } from '../../../shared/utils/membershipAnalysis';
import type { GroupMembership } from '../../../shared/types';

/**
 * Which of the pane's four accounting categories a membership falls in: also the
 * summary line's terms and the filter pills' values. A membership is in exactly
 * one, including a deduced one, which stays in the bucket its source line names.
 */
export type MembershipBucket = 'rule' | 'direct' | 'app' | 'unresolved';

/** The pane's bucket filter: one bucket, or no filter at all. */
export type MembershipBucketFilter = 'all' | MembershipBucket;

/** The badge one membership wears. */
export interface MembershipVerdict {
  /** Two words at most: `Rule`, `Rule · 3`, `Direct`, `App`, `Unresolved`. */
  label: string;
  /** Badge treatment: an answer is `primary`/`success`, a deduction is `warning`. */
  variant: BadgeVariant;
  /**
   * The full explanation, `membershipSourceLine(membership).description`
   * **verbatim**: never a rewrite. What the reader gets on hover.
   */
  title: string;
}

/** A verdict plus the bucket it is counted in: the one classification, internally. */
interface ClassifiedMembership extends MembershipVerdict {
  bucket: MembershipBucket;
  /**
   * Whether the source this verdict states was deduced rather than established:
   * the structural fact behind the `warning` treatment, kept as its own field so
   * no caller re-derives it from `variant` or `label`.
   */
  deduced: boolean;
}

/**
 * The single classification pass. Its branch order mirrors `membershipSourceLine`
 * exactly: provenance first (Okta's own answer outranks anything deduced), then
 * `UNKNOWN`, then the rest.
 */
function classify(membership: GroupMembership): ClassifiedMembership {
  const { membershipType, rules, attribution, group, provenance } = membership;
  const title = membershipSourceLine(membership).description;

  // Okta was asked about this exact membership and answered. An empty rule list
  // is Okta asserting a manual add, not saying nothing.
  if (provenance) {
    return provenance.rules.length > 0
      ? { label: 'Rule', variant: 'primary', bucket: 'rule', title, deduced: false }
      : { label: 'Direct', variant: 'success', bucket: 'direct', title, deduced: false };
  }

  if (membershipType === 'UNKNOWN') {
    return { label: 'Unresolved', variant: 'warning', bucket: 'unresolved', title, deduced: true };
  }

  if (membershipType === 'DIRECT') {
    // Both say `Direct`; the deduced one is `warning`, so a deduction and a
    // proven manual add differ by treatment rather than by wording.
    return isDeducedAttribution(attribution)
      ? { label: 'Direct', variant: 'warning', bucket: 'direct', title, deduced: true }
      : { label: 'Direct', variant: 'success', bucket: 'direct', title, deduced: false };
  }

  // RULE_BASED from here down.
  if (rules.length === 0) {
    if (group.type === 'APP_GROUP') {
      // Not a deduction: the group's own `type` says the application masters the
      // roster, so `deduced` is false even though this verdict names no rule.
      return { label: 'App', variant: 'neutral', bucket: 'app', title, deduced: false };
    }
    return { label: 'Unresolved', variant: 'warning', bucket: 'unresolved', title, deduced: true };
  }

  switch (attribution) {
    case 'exact':
      return { label: 'Rule', variant: 'primary', bucket: 'rule', title, deduced: false };
    case 'inferred':
      return { label: 'Rule', variant: 'warning', bucket: 'rule', title, deduced: true };
    case 'ambiguous':
      // The count is the candidate set; the disclosure spells it out.
      return {
        label: `Rule · ${rules.length}`,
        variant: 'warning',
        bucket: 'rule',
        title,
        deduced: true,
      };
  }
}

/**
 * Whether this membership's stated source was **deduced by the classifier** rather
 * than established: the structural question behind the `warning` badge, asked
 * without reading a badge.
 *
 * `false` only when something answered: a membership carrying `provenance`, an
 * `exact` attribution, a non-deduced direct add, or an `APP_GROUP`. `true` for
 * `inferred`, `ambiguous`, a deduced direct add, and `UNKNOWN`.
 *
 * A caller that must withhold a claim when the cause is only a deduction asks
 * this, never `label` or `variant`.
 */
export function isMembershipAttributionDeduced(membership: GroupMembership): boolean {
  return classify(membership).deduced;
}

/** The badge one membership wears: label, variant, and `title` explanation. */
export function membershipVerdict(membership: GroupMembership): MembershipVerdict {
  return classify(membership);
}

/**
 * Which accounting bucket one membership is counted in: the same pass as
 * {@link membershipVerdict}, so a badge and the summary cannot disagree.
 */
export function membershipBucket(membership: GroupMembership): MembershipBucket {
  return classify(membership).bucket;
}

/** Bucket → its term in the summary line, in the order the line reads. */
const BUCKET_TERMS: readonly (readonly [MembershipBucket, string])[] = [
  ['rule', 'by rule'],
  ['direct', 'direct'],
  ['app', 'app-mastered'],
  ['unresolved', 'unresolved'],
];

/** Bucket → the filter pill's label. */
export const BUCKET_PILL_LABELS: Record<MembershipBucket, string> = {
  rule: 'Rule',
  direct: 'Direct',
  app: 'App',
  unresolved: 'Unresolved',
};

/**
 * How many memberships fall in each bucket.
 *
 * @returns A count per bucket; every bucket is present, including at zero.
 */
export function membershipBucketCounts(
  memberships: readonly GroupMembership[],
): Record<MembershipBucket, number> {
  const counts: Record<MembershipBucket, number> = {
    rule: 0,
    direct: 0,
    app: 0,
    unresolved: 0,
  };
  for (const membership of memberships) counts[membershipBucket(membership)] += 1;
  return counts;
}

/**
 * The pane's accounting line: `"3 by rule · 1 direct · 2 unresolved"`. A zero
 * term is omitted; every non-zero bucket appears.
 *
 * @returns The line, or an empty string when there is nothing to count.
 */
export function membershipSummaryLine(memberships: readonly GroupMembership[]): string {
  const counts = membershipBucketCounts(memberships);
  return BUCKET_TERMS.filter(([bucket]) => counts[bucket] > 0)
    .map(([bucket, term]) => `${counts[bucket]} ${term}`)
    .join(' · ');
}

/**
 * The text one membership is searched by: its group name and the rendered source
 * sentence, so the reader filters what they can see.
 */
function searchableText(membership: GroupMembership): string {
  const line = membershipSourceLine(membership);
  return `${membership.group.profile.name} ${sourceLineLabel(line)}`.toLowerCase();
}

/**
 * Narrow a membership list to what the pane's filter and bucket pill select.
 *
 * @param query - The free-text filter; blank matches everything.
 * @param bucket - The selected pill; `all` matches everything.
 */
export function filterMemberships(
  memberships: readonly GroupMembership[],
  query: string,
  bucket: MembershipBucketFilter,
): GroupMembership[] {
  const needle = query.trim().toLowerCase();
  return memberships.filter((membership) => {
    if (bucket !== 'all' && membershipBucket(membership) !== bucket) return false;
    return needle === '' || searchableText(membership).includes(needle);
  });
}
