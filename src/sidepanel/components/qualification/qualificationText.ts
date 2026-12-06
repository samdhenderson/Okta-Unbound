/**
 * @module sidepanel/components/qualification/qualificationText
 * @description Every sentence a qualification check puts on screen, keyed by the typed
 * verdicts in `shared/membership/qualificationTypes`.
 *
 * @remarks
 * - The engine carries no copy. A surface never branches on a string written here
 *   (`docs/claims.md`).
 * - Voice: state the fact, or name the absence and its reason. No hedges.
 *
 * @see docs/claims.md
 */

import type { BadgeVariant } from '../shared';
import type {
  GroupUserVerdict,
  QualificationUndeterminedReason,
  RuleUserHeadline,
  RuleUserVerdict,
} from '../../../shared/membership/qualificationTypes';
import type { ExclusionRoute } from '../../../shared/utils/membershipAnalysis';

/** The headline mark and the sentence under it, per {@link RuleUserHeadline}. */
export interface HeadlinePresentation {
  /** A word or two, for the badge. */
  readonly label: string;
  readonly variant: BadgeVariant;
  /** One sentence stating what the headline means for this user. */
  readonly sentence: string;
}

const HEADLINES: Record<RuleUserHeadline, HeadlinePresentation> = {
  grants: {
    label: 'Qualifies',
    variant: 'success',
    sentence: 'The condition matches and the rule is active, so it places this user in its groups.',
  },
  'inactive-would-match': {
    label: 'Inactive',
    variant: 'warning',
    sentence: 'The condition matches, but the rule is not active, so it places nobody today.',
  },
  'does-not-match': {
    label: 'Does not match',
    variant: 'danger',
    sentence: 'The condition does not match this user.',
  },
  excluded: {
    label: 'Excluded',
    variant: 'danger',
    sentence: 'The rule excludes this user, whatever its condition says.',
  },
  undetermined: {
    label: 'Not determined',
    variant: 'neutral',
    sentence: 'Whether the condition matches cannot be stated.',
  },
};

/** The mark and sentence for a rule × user headline. */
export function headlinePresentation(headline: RuleUserHeadline): HeadlinePresentation {
  return HEADLINES[headline];
}

/** Why the headline is `undetermined`. Appended to the headline sentence. */
export function undeterminedSentence(reason: QualificationUndeterminedReason): string {
  return reason === 'no-condition'
    ? 'The rule carries no condition expression.'
    : 'A clause could not be evaluated for this user; the raw expression names it.';
}

/** How the rule excludes the user. Only meaningful when `route !== 'none'`. */
export function exclusionSentence(route: Exclude<ExclusionRoute, 'none'>): string {
  return route === 'user'
    ? "Named on the rule's exclusion list."
    : 'A member of a group the rule excludes.';
}

/** The sentence over a group × user verdict, keyed by its `kind`. */
export function groupVerdictSentence(verdict: GroupUserVerdict, groupName: string): string {
  switch (verdict.kind) {
    case 'already-member':
      return `This user is a member of ${groupName} today.`;
    case 'app-managed':
      return `${groupName} is managed by its application; no rule places anyone in it.`;
    case 'inventory-unavailable':
      return 'The rule inventory could not be loaded, so no rule can be assessed.';
    case 'no-feeding-rule':
      return `No rule assigns users into ${groupName}. Membership is granted directly.`;
    case 'would-be-added':
      return `An active rule qualifies this user for ${groupName}. Okta applies rules asynchronously.`;
    case 'not-qualified':
      return `No rule feeding ${groupName} qualifies this user.`;
    case 'undetermined':
      return `No rule feeding ${groupName} qualifies this user for certain, and at least one could not be determined.`;
  }
}

/** The badge treatment for a group × user verdict. */
export function groupVerdictVariant(kind: GroupUserVerdict['kind']): BadgeVariant {
  switch (kind) {
    case 'already-member':
    case 'would-be-added':
      return 'success';
    case 'not-qualified':
      return 'danger';
    case 'app-managed':
    case 'no-feeding-rule':
    case 'inventory-unavailable':
    case 'undetermined':
      return 'neutral';
  }
}

/** The badge word for a group × user verdict. */
export function groupVerdictLabel(kind: GroupUserVerdict['kind']): string {
  switch (kind) {
    case 'already-member':
      return 'Member';
    case 'would-be-added':
      return 'Qualifies';
    case 'not-qualified':
      return 'Not qualified';
    case 'app-managed':
      return 'App-managed';
    case 'no-feeding-rule':
      return 'No feeding rule';
    case 'inventory-unavailable':
      return 'Rules unavailable';
    case 'undetermined':
      return 'Not determined';
  }
}

/** The rules a group verdict carries as evidence; `[]` for the kinds that carry none. */
export function rulesOf(verdict: GroupUserVerdict): readonly RuleUserVerdict[] {
  return 'rules' in verdict ? verdict.rules : [];
}

const HEADLINE_ORDER: Record<RuleUserHeadline, number> = {
  grants: 0,
  undetermined: 1,
  'does-not-match': 2,
  excluded: 3,
  'inactive-would-match': 4,
};

/** Rules in the order a reader wants them: what grants first, what is moot last. */
export function orderByHeadline(rules: readonly RuleUserVerdict[]): RuleUserVerdict[] {
  return [...rules].sort((a, b) => HEADLINE_ORDER[a.headline] - HEADLINE_ORDER[b.headline]);
}
