/**
 * @module sidepanel/components/groups/groupIdentity
 * @description Turns a group into the header's identity descriptor. This is the one place a
 * group's header vocabulary is decided: its type label, its badge colour, how its member count
 * reads, and which of Okta's facts are known well enough to show.
 *
 * @remarks
 * - Pure: a `GroupSummary` in, plain data out, with no JSX and no `oktaOrigin`.
 * - The type is a dot-marked `status` fact labelled `Type`, always. The page header draws facts
 *   and no badge, so there is no louder place to promote it to.
 *
 * @see docs/page-shell.md
 */
import type { GroupSummary, GroupType } from '../../../shared/types';
import type {
  EntityIdentityDescriptor,
  IdentityFact,
  IdentityRow,
} from '../shared/identityDescriptor';
import type { BadgeVariant } from '../shared/Badge';
import { formatDateShort, getRelativeTime } from '../../../shared/utils/dateFormat';

/**
 * The panel's one word for each Okta group type: on the row badge, the header
 * fact, the filter pill and its chip (`docs/claims.md`). Never the raw enum.
 */
const TYPE_WORDS: Record<GroupType, string> = {
  OKTA_GROUP: 'Okta',
  APP_GROUP: 'App',
  BUILT_IN: 'Built-in',
};

/**
 * A group type's word. An unrecognised type (a new Okta type widening the union
 * before this map knows it) reads as Built-in, the same fallback the mark uses.
 *
 * @param type - The group's type as Okta reported it.
 * @returns The type's word.
 */
export const groupTypeWord = (type: GroupType): string => TYPE_WORDS[type] ?? TYPE_WORDS.BUILT_IN;

/**
 * Badge label and treatment per Okta group type. `warning` on an app group reads as
 * a *category*, not a severity. It is the token that stays legible next to
 * `primary` without claiming something is wrong.
 */
const TYPE_BADGES: Record<GroupType, { text: string; variant: BadgeVariant }> = {
  OKTA_GROUP: { text: TYPE_WORDS.OKTA_GROUP, variant: 'primary' },
  APP_GROUP: { text: TYPE_WORDS.APP_GROUP, variant: 'warning' },
  BUILT_IN: { text: TYPE_WORDS.BUILT_IN, variant: 'neutral' },
};

/** A counted fact, with its label pluralised to match. */
const metric = (
  icon: Extract<IdentityFact, { kind: 'metric' }>['icon'],
  n: number,
  singular: string,
  title?: string,
): Extract<IdentityFact, { kind: 'metric' }> => ({
  kind: 'metric',
  icon,
  value: n.toLocaleString(),
  label: n === 1 ? singular : `${singular}s`,
  title,
});

/**
 * How a group's type reads as a status mark.
 *
 * An unrecognised type is possible: `type` comes from an Okta response, and while zod
 * validates the shape at the boundary, a new Okta group type would widen the union
 * before this map knows about it.
 */
export const groupTypeMark = (type: GroupType): { text: string; variant: BadgeVariant } =>
  TYPE_BADGES[type] ?? TYPE_BADGES.BUILT_IN;

/**
 * Build the header identity descriptor for a group.
 *
 * Rows are identity, then counts, then timestamps. A count Okta has not reported yet is
 * **omitted rather than shown as zero.** `usedInRuleCount` is `undefined` until the rules
 * payload loads, and `ruleCount` reads `0` in that same window, so neither is rendered
 * until it is positive. That is deliberately asymmetric with `memberCount`, where `0 members`
 * is a real answer; the member count is omitted only when it is unread (`null`, no
 * `expand=stats` on the response).
 *
 * @param group - The group being browsed.
 * @returns The descriptor the Groups tab spreads onto `PageHeader`.
 *
 * @example
 * ```ts
 * const identity = groupIdentity(group);
 * // rows → [[Type ● Okta · id], [1,284 members · 2 rules],
 * //          [Created 12 Mar 2021 · Profile 4 days ago]]
 * ```
 */
export function groupIdentity(group: GroupSummary): EntityIdentityDescriptor {
  const typeMark = groupTypeMark(group.type);

  const identityRow: IdentityRow = [
    { kind: 'status', label: 'Type', variant: typeMark.variant, text: typeMark.text },
    { kind: 'id', value: group.id, copyLabel: 'Copy group id' },
  ];

  const counts: IdentityRow =
    group.memberCount === null ? [] : [metric('users', group.memberCount, 'member')];
  if (group.ruleCount > 0) {
    counts.push(metric('bolt', group.ruleCount, 'rule', 'Rules that assign members here'));
  }
  if (group.usedInRuleCount !== undefined && group.usedInRuleCount > 0) {
    counts.push(
      metric(
        'link',
        group.usedInRuleCount,
        'reference',
        'Rules whose condition mentions this group',
      ),
    );
  }

  const timestamps: IdentityRow = [];
  if (group.created) {
    timestamps.push({
      kind: 'text',
      icon: 'clock',
      label: 'Created',
      text: formatDateShort(group.created),
    });
  }
  if (group.lastUpdated) {
    // Relative rather than absolute: the exact timestamp lives in the About
    // section below, and recency is what is read at a glance. Labelled "Profile"
    // because that is all `lastUpdated` covers on a group — a rename or a
    // description edit; the membership chip below answers the other question.
    const relative = getRelativeTime(group.lastUpdated.toISOString());
    timestamps.push({
      kind: 'text',
      label: 'Profile',
      text: relative ?? formatDateShort(group.lastUpdated),
    });
  }
  if (group.lastMembershipUpdated) {
    const relative = getRelativeTime(group.lastMembershipUpdated.toISOString());
    timestamps.push({
      kind: 'text',
      label: 'Membership',
      text: relative ?? formatDateShort(group.lastMembershipUpdated),
    });
  }

  return {
    key: group.id,
    name: group.name,
    rows: [identityRow, counts, timestamps],
    link: { type: 'group', id: group.id },
  };
}
