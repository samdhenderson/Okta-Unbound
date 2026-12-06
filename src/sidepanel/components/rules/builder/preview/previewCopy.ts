/**
 * @module sidepanel/components/rules/builder/preview/previewCopy
 * @description Every sentence the rule builder's preview puts on screen, keyed by reason
 * codes.
 *
 * @remarks
 * - Nothing branches on a string here: the gates read the codes, so any sentence can be
 *   rewritten without moving one.
 * - A count is stated flat, or its absence is named with the cause. No qualifier, no
 *   estimate, no question mark.
 * - `previewCopy.test.ts` holds every code to a non-empty sentence free of hedge words.
 *
 * @see docs/claims.md
 */
import type { RuleUnevaluableReason } from '../../../../../shared/ruleEvaluator';
import { unevaluableReasonText } from '../../../../../shared/rules/unevaluableReasonText';
import type { CandidateWithheldReason } from '../../../../../shared/rules/builder/preview/candidateSearch';
import type { MemberLossUndeterminedReason } from '../../../../../shared/rules/builder/preview/stepDown';
import { pluralize } from '../../../../../shared/utils/plural';
import { MAX_GROUPS_PER_NAME_SEARCH } from '../../../../../shared/rules/builder/preview/previewInputs';
import type { RulePreviewReadProgress } from '../../../../hooks/useOktaApi/rulePreviewReads';
import type {
  ChangedWithheldReason,
  CountWithheldReason,
  PreviewCoverage,
  TileWithheldReason,
} from './previewOutcome';
import { scopeCheckedLine, scopeProgressText } from './scopeCopy';

/** Why no preview ran or finished. A code; the sentence is below. */
export type PreviewFailure = 'schema-unavailable' | 'preview-failed' | 'scope-failed';

const USERS = { one: 'user', other: 'users' };

/** Why a step-down count is not stated. */
export const COUNT_WITHHELD_TEXT: Record<CountWithheldReason, string> = {
  'population-incomplete': 'Not stated: not every user was checked, so a count would be a page.',
  'unevaluable-rows':
    'Not stated: some users could not be evaluated, so who falls below this line is not known.',
  'status-scope-unverified':
    'Not stated: which user statuses Okta rules reach has not been verified.',
  'default-user-type-not-read': 'Not stated: the org’s default user type was not read.',
  'member-user-type-not-read': 'Not stated: a matching user’s type was not read.',
  'exclusions-not-read': 'Not stated: the members of the rule’s excluded groups were not read.',
  'group-names-over-cap': `Not stated: a group name in this condition matches more than ${MAX_GROUPS_PER_NAME_SEARCH} groups, so their members were not read.`,
};

/** Why a target group's joiners or leavers are not stated. */
export const TILE_WITHHELD_TEXT: Record<TileWithheldReason, string> = {
  ...COUNT_WITHHELD_TEXT,
  'members-incomplete': 'Not stated: this group’s members were not read in full.',
  'members-not-read':
    'Not stated: this preview holds no member list for this group. Pick it as the scope to read one.',
  'rule-credit-not-read':
    'Not predicted: a group-scoped preview does not read which rule added each member.',
  'removal-unverified':
    'Not predicted: what Okta does with existing members after a condition change has not been verified.',
  'removal-deferred-to-user-update':
    'Not predicted: Okta removes them at each person’s next profile update, not when the rule is saved.',
  'okta-keeps-members': 'No one is removed: Okta keeps existing members when a condition changes.',
};

/** Why the total of people who change is not stated. */
export const CHANGED_WITHHELD_TEXT: Record<ChangedWithheldReason, string> = {
  ...TILE_WITHHELD_TEXT,
  'losses-undetermined':
    'The total is not stated: whether some current members leave could not be decided.',
};

/** Why one current member's departure could not be decided. */
export const LOSS_UNDETERMINED_TEXT: Record<MemberLossUndeterminedReason, string> = {
  'membership-attribution-unknown': 'Okta did not say which rule added them.',
  'rule-unevaluable-after': 'another active rule on the group could not be evaluated for them.',
};

/** Why a user search cannot bound the condition, so only a group scope previews it. */
export const CANDIDATE_WITHHELD_TEXT: Record<CandidateWithheldReason, string> = {
  negation: 'it negates a clause, and no user search returns a complement.',
  'transformed-attribute': 'it reads an attribute through a function, which a search cannot.',
  'substring-test': 'it tests for a suffix, which no user search operator matches.',
  'short-substring':
    'it tests for text under 3 characters long, and Okta search needs 3 or more to match on contained text.',
  'array-function': 'it uses an Arrays function, which no search operator matches.',
  'array-element-unverified':
    'it uses Arrays.contains, and whether Okta search matches one element of a list attribute has not been verified.',
  'presence-unverified':
    'it tests whether a text attribute is set, and whether Okta search counts an empty value as set has not been verified.',
  'presence-misses-empty':
    'it tests whether a text attribute is set, and Okta search leaves out users whose value is empty.',
  'presence-zero-false-unverified':
    'it tests whether a number or yes/no attribute is set, and whether Okta search counts 0 or false as set has not been verified.',
  'presence-misses-zero-false':
    'it tests whether a number or yes/no attribute is set, and Okta search leaves out users whose value is 0 or false.',
  'group-search-scope-unverified':
    'it names groups by name, and whether Okta group search returns app and built-in groups as well as Okta groups has not been verified.',
  'group-search-scope-partial':
    'it names groups by name, and Okta group search leaves out some kinds of group, so it cannot find every match.',
  'group-name-regex': 'it matches group names with a pattern, which no group search can find.',
  'group-argument': 'a group function is not called with literal group ids or names.',
  'unknown-attribute': 'it reads an attribute the org’s profile schema does not define.',
  'attribute-type': 'it compares an attribute of a type a search does not compare.',
  'literal-type': 'a value does not fit its attribute’s type or its operator.',
  'attribute-name': 'an attribute name cannot be written into a search safely.',
  'literal-unsearchable': 'a value holds a control character, which a search cannot carry.',
  'top-level-shadowed': 'a profile attribute shares its name with a top-level user field.',
  'unknown-status': 'it compares user.status with a value that is not an Okta status.',
  'empty-prefix': 'it tests for an empty prefix, which Okta search has no settled answer for.',
  'unsupported-clause': 'it uses a clause shape no search translates.',
};

/** Why the preview did not produce an answer. */
export const FAILURE_TEXT: Record<PreviewFailure, string> = {
  'schema-unavailable': 'The org’s profile schema could not be read, so no preview was built.',
  'preview-failed': 'The preview stopped: a request to Okta failed.',
  'scope-failed': 'The group read stopped: a request to Okta failed.',
};

/** The preview has no result without a connection. The connection is the rung's one alert's to state. */
export const NOT_CONNECTED_TEXT =
  'No result is shown: the preview reads the org’s users from Okta.';

/** The condition does not parse, or the schema is still being read. */
export const IDLE_TEXT = 'Write a condition that parses to see who it would catch.';

/** A held group scope is being re-decided against an edit. */
export const STALE_TEXT = 'Re-checking the held members against the edited condition.';

/** No target groups to join or leave. */
export const NO_TARGETS_TEXT = 'No target groups are set, so no one joins or leaves a group.';

/** The impact rows' "none" sentences. */
export const IMPACT_NONE_TEXT = {
  pushApps: 'None of the snapshot’s Group Push apps is assigned this group.',
  otherRules: 'No other rule assigns into this group.',
  assignedApps: 'No app is assigned this group.',
} as const;

/** The impact block's full app list: its row labels, offer labels, and progress line. */
export const ASSIGNED_APPS_TEXT = {
  label: 'Apps assigned this group',
  /** The row label for a group whose full list was not read: the snapshot's Group Push apps. */
  pushLabel: 'Group Push apps assigned this group',
  offer: 'Read every assigned app',
  retry: 'Retry reading assigned apps',
  running: 'Reading the apps assigned to the target groups.',
} as const;

/** The pinned user is being read. */
export function pinnedLoadingText(name: string): string {
  return `Reading ${name} and their groups.`;
}

/** The section's standing description. */
export const SECTION_DESCRIPTION =
  'Read from Okta and decided by the rule evaluator. Nothing is written.';

/** The impact block's scope statement. */
export const ONE_HOP_TEXT =
  'One hop: what rides on each target group directly. Rules that fire because of these memberships are not followed.';

/** The needs-scope lead. */
export function needsScopeText(reason: CandidateWithheldReason): string {
  return `A user search cannot bound this condition: ${CANDIDATE_WITHHELD_TEXT[reason]}`;
}

/**
 * The step-down's opening line: what was evaluated, and whether it was all of it.
 *
 * @param coverage - What was evaluated.
 * @param matches - The matches count when known, which a group scope states in the same
 *   sentence.
 */
export function checkedLine(coverage: PreviewCoverage, matches: number | null = null): string {
  if (coverage.scope !== null) return scopeCheckedLine(coverage.scope, coverage.checked, matches);
  const n = pluralize(coverage.checked, USERS);
  const whom =
    coverage.origin === 'search'
      ? 'every user a search covering this condition returned'
      : coverage.origin === 'union'
        ? 'every user a search covering this condition returned, and every member of the groups it names'
        : 'every member of the groups this condition names';
  if (coverage.candidatesComplete) return `Checked ${n}: ${whom}.`;
  return coverage.groupNamesOverCap
    ? `Checked ${n}. A group name matches more than ${MAX_GROUPS_PER_NAME_SEARCH} groups, so their members were not read and no total is stated.`
    : `Checked ${n}. The read did not finish, so no total is stated.`;
}

/** The matches row's note on users the evaluator could not decide. */
export function notEvaluatedLine(n: number, reason: RuleUnevaluableReason): string {
  return `${pluralize(n, USERS)} not evaluated: ${unevaluableReasonText(reason)}`;
}

/** The matches row's split, when some users could not be decided. */
export function matchSummary(matched: number, notEvaluated: number): string {
  return `${matched.toLocaleString()} match · ${notEvaluated.toLocaleString()} not evaluated`;
}

/** Read progress, for the running state. */
export function progressText(
  progress:
    | { kind: 'reads'; progress: RulePreviewReadProgress }
    | { kind: 'scope'; groupName: string; read: number; memberCount: number | null },
): string {
  if (progress.kind === 'scope') {
    return scopeProgressText(progress.groupName, progress.read, progress.memberCount);
  }
  const { legsDone, legsTotal, rowsRead } = progress.progress;
  if (legsTotal === 0) return 'Starting the preview.';
  return `Reading: ${legsDone} of ${legsTotal} reads done, ${pluralize(rowsRead, 'row')} so far.`;
}

/**
 * The changed list's heading. A known total of zero reads "No one joins or leaves a target
 * group."
 */
export function changedHeading(
  shown: number,
  total: { state: 'known'; n: number } | { state: 'withheld'; reason: ChangedWithheldReason },
): string {
  if (total.state === 'known') {
    if (total.n === 0) return 'No one joins or leaves a target group.';
    return shown < total.n
      ? `Showing the first ${shown} of ${pluralize(total.n, 'change')}.`
      : `${pluralize(total.n, 'change')}.`;
  }
  const reason = CHANGED_WITHHELD_TEXT[total.reason];
  return shown === 0 ? `Who changes: ${reason}` : `Showing ${shown}. ${reason}`;
}

/** The leavers tile's note on members it could not decide. */
export function undecidedLossLine(reasons: readonly MemberLossUndeterminedReason[]): string {
  const first = reasons[0];
  const lead = `${pluralize(reasons.length, 'member')} not decided`;
  return first === undefined ? lead : `${lead}: ${LOSS_UNDETERMINED_TEXT[first]}`;
}

/** The pinned user's prompt. Their name is tenant data, rendered by React. */
export function pinnedPrompt(name: string): string {
  return `${name} is open in the Okta tab. Check this draft against them.`;
}

/** Why the pinned user could not be loaded. */
export const PINNED_FAILURE_TEXT = {
  'user-not-found': 'Okta did not return this user.',
  'groups-failed': 'Their group list could not be read, so no check was run.',
  'no-tab': 'No Okta tab is connected.',
} as const;

/** The pinned verdict's mark and sentence. */
export const PINNED_VERDICT = {
  match: { label: 'Matches', sentence: 'This draft condition matches them.' },
  'no-match': { label: 'Does not match', sentence: 'This draft condition does not match them.' },
  excluded: {
    label: 'Excluded',
    sentence: 'The rule’s exclusion list passes them over, whatever the condition says.',
  },
  unevaluable: { label: 'Not determined', sentence: 'Whether the condition matches is not known:' },
} as const;

/** The pinned user's status-scope note, for a match whose status a rule does not plainly reach. */
export function pinnedStatusNote(status: string, scope: 'out' | 'unverified'): string {
  return scope === 'out'
    ? `Okta rules do not add users whose status is ${status}, so the rule would not place them.`
    : `Whether Okta rules reach a user whose status is ${status} has not been verified.`;
}

/** The snapshot's age line. `age` is `getRelativeTime`'s word ("today", "3 days ago"). */
export function snapshotAgeText(age: string | null): string {
  return age === null
    ? 'The org snapshot has not finished a full walk of this org.'
    : `From the org snapshot taken ${age}.`;
}

/** Why an impact row is not stated. */
export const IMPACT_WITHHELD_TEXT = {
  'snapshot-unavailable': 'Not stated: the org snapshot is not available here.',
  'apps-incomplete': 'Not stated: the snapshot’s app-assignment walk has not finished.',
  'rules-incomplete': 'Not stated: the snapshot’s rule walk has not finished.',
} as const;

/** What the snapshot's app assignments cover, stated once. */
export const PUSH_APPS_SCOPE_TEXT =
  'The snapshot walks app assignments only for apps with Group Push, so assignments to other apps are not listed.';
