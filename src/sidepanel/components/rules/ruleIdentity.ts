/**
 * @module sidepanel/components/rules/ruleIdentity
 * @description Turns a group rule into the header's identity descriptor: a `FormattedRule`
 * in, plain data out, with no JSX and no `oktaOrigin`.
 *
 * @remarks
 * - The third per-entity builder, beside `groupIdentity` and `userIdentity`. Being pure,
 *   the status word choice, the pluralisation and the omission rules are testable without
 *   rendering.
 * - The status always leads, in the panel's one word for it (Active, Inactive, Broken),
 *   taken from {@link shared/ruleUtils.ruleStatusBadge} so the header and the row badge
 *   cannot disagree. `ACTIVE` is `success`, an inactive rule is
 *   `warning`, and `INVALID` takes the shared `danger` treatment.
 * - The status is a switch rather than an `isInactive = status !== 'ACTIVE'` flag: that
 *   flag gave a rule Okta can no longer evaluate the inactive word, asserting a decision no
 *   admin made.
 * - There is no `link`. Okta's Admin Console has no per-rule route, and a fact the builder
 *   cannot answer is omitted rather than approximated. The generic `/admin/groups#rules`
 *   anchor stays on the detail view, labelled as what it is.
 *
 * @see docs/page-shell.md
 */
import type { FormattedRule } from '../../../shared/types';
import { ruleStatusBadge } from '../../../shared/ruleUtils';
import {
  summaryCount,
  type EntityIdentityDescriptor,
  type SummaryCount,
  type SummaryMark,
} from '../shared/identityDescriptor';

/** What a Broken rule's notice says: Okta's own account of `INVALID` and its enum docs. */
const BROKEN_NOTICE =
  'Okta marks this rule invalid and can no longer evaluate it. It can only be deleted.';

/**
 * The status mark for a rule.
 *
 * Exhaustive over the status union on purpose: a fourth Okta status becomes a
 * compile error here rather than inheriting a ternary's default arm.
 *
 * @param status - The rule's status exactly as Okta reported it.
 * @returns The lead's mark.
 */
function statusMark(status: FormattedRule['status']): SummaryMark {
  // One source for every word, shared with RuleCard's mark.
  const { text } = ruleStatusBadge(status);
  switch (status) {
    case 'ACTIVE':
      return { tone: 'success', text };
    case 'INACTIVE':
      return { tone: 'warning', text };
    case 'INVALID':
      return { tone: 'danger', text };
  }
}

/**
 * Build the header identity descriptor for a group rule.
 *
 * The lead is the status; the counts are target groups, the attributes the condition
 * reads, and conflicts. A Broken rule carries a notice stating Okta's status. Its
 * timestamps are the body's.
 *
 * Target groups is always stated, `0 target groups` included: the rule's group list is
 * always loaded and a rule assigning nobody is worth knowing. Attributes read and
 * conflicts are **omitted at zero**: a rule reading no `user.*` attribute matches on
 * something else, and "0 conflicts" is the state most rules are in most of the time.
 * `conflicts` is `undefined` until the analysis has run, which is also omitted, so an
 * unknown count is never read as zero.
 *
 * @param rule - The formatted rule to describe.
 * @returns The descriptor `PageHeader` renders through `HeaderSummary`.
 */
export function ruleIdentity(rule: FormattedRule): EntityIdentityDescriptor {
  const counts: SummaryCount[] = [];
  counts.push(summaryCount(rule.groupIds.length, 'target group'));
  if (rule.userAttributes.length > 0) {
    counts.push(summaryCount(rule.userAttributes.length, 'attribute read', 'attributes read'));
  }
  if (rule.conflicts && rule.conflicts.length > 0) {
    counts.push(summaryCount(rule.conflicts.length, 'conflict'));
  }

  return {
    key: rule.id,
    name: rule.name,
    id: rule.id,
    summary: {
      lead: { mark: statusMark(rule.status), traits: [] },
      counts,
      notice: rule.status === 'INVALID' ? { tone: 'danger', text: BROKEN_NOTICE } : undefined,
    },
  };
}
