/**
 * @module sidepanel/components/rules/builder/preview/scopeCopy
 * @description Every sentence the group-scoped preview puts on screen: the offer, the
 * group's size and holding mode, the walk's progress and ending, and the re-read an edit can
 * need.
 *
 * @remarks
 * - Keyed by codes and counts. Nothing branches on a string here.
 * - Every count is said as a count of the group, by name, and org-wide totals are named as
 *   withheld with their reason.
 * - Group names are tenant data, rendered by React.
 *
 * @see docs/claims.md
 */
import { pluralize } from '../../../../../shared/utils/plural';
import { OKTA_PAGE_SIZE } from '../../../../../shared/utils/oktaPagination';
import {
  FULL_PROFILE_CEILING,
  MAX_SCOPED_MEMBERS,
  type GroupScopeStop,
  type ScopeMode,
} from '../../../../hooks/useGroupScopedPreview';
import type { ScopeCoverage } from './previewOutcome';

const MEMBERS = { one: 'member', other: 'members' };
const PAGES = { one: 'page', other: 'pages' };

/** The picker's label. */
export const SCOPE_PICKER_LABEL = 'Preview within a group';

/** Why org-wide totals are absent from a scoped preview. */
export const ORG_TOTALS_WITHHELD_TEXT =
  'Totals for the whole org are not stated: this preview read one group’s members, not every user.';

/** The needs-scope lead, after the candidate reason. */
export const SCOPE_OFFER_TEXT =
  'Pick a group, and the preview reads its members and decides each one. Every count is then a count of that group.';

/** Reading the picked group's member count. */
export function sizingText(name: string): string {
  return `Reading the member count of ${name}.`;
}

/** The count could not be read. */
export function sizeFailedText(name: string): string {
  return `The member count of ${name} could not be read from Okta, so it is not offered. Pick it again or pick another group.`;
}

/** Above the sanity cap. */
export function tooLargeText(name: string, memberCount: number): string {
  return `${name} has ${pluralize(memberCount, MEMBERS)}, more than the ${MAX_SCOPED_MEMBERS.toLocaleString()} a preview holds. Pick a smaller group.`;
}

/** The group's size, before the walk: the member count and the pages it fills. */
export function sizeText(name: string, memberCount: number | null): string {
  if (memberCount === null) {
    return `Okta did not report the member count of ${name}, so the read is quoted as one walk.`;
  }
  if (memberCount === 0) return `${name} has no members.`;
  const pages = Math.ceil(memberCount / OKTA_PAGE_SIZE);
  return `${name} has ${pluralize(memberCount, MEMBERS)}: ${pluralize(pages, PAGES)} of ${OKTA_PAGE_SIZE}.`;
}

/** What is held of each member, said before the walk. */
export function modeText(mode: ScopeMode, memberCount: number | null): string {
  if (mode === 'full') {
    return 'Each member’s whole profile is held in memory, so later edits are decided without another read.';
  }
  const why =
    memberCount === null
      ? 'With no member count'
      : `Above ${FULL_PROFILE_CEILING.toLocaleString()} members`;
  return `${why}, only the attributes this condition reads are held. An edit that reads another attribute needs a re-read.`;
}

/** The walk's progress. */
export function scopeProgressText(name: string, read: number, memberCount: number | null): string {
  return memberCount === null
    ? `Reading ${name}: ${pluralize(read, MEMBERS)} read.`
    : `Reading ${name}: ${read.toLocaleString()} of ${pluralize(memberCount, MEMBERS)} read.`;
}

/** The ceiling a mode's walk stops at. */
const CEILING: Record<ScopeMode, number> = {
  full: FULL_PROFILE_CEILING,
  projected: MAX_SCOPED_MEMBERS,
};

/** How a stopped walk is said. `finished` has its own line. */
const STOP_TEXT: Record<Exclude<GroupScopeStop, 'finished'>, (mode: ScopeMode) => string> = {
  capped: (mode) =>
    `then stopped at the ${CEILING[mode].toLocaleString()}-member limit, so no total is stated.`,
  cancelled: () => 'then the read was cancelled, so no total is stated.',
  failed: () => 'then a request failed, so no total is stated.',
  'rows-dropped': () => 'and some rows from Okta did not validate, so no total is stated.',
};

/**
 * The step-down's opening line for a group scope: who was counted, and the
 * matches when they are known. "Of the 1,240 members of Sales, 312 match."
 */
export function scopeCheckedLine(
  scope: ScopeCoverage,
  checked: number,
  matches: number | null,
): string {
  const { group, stop, mode } = scope;
  if (stop !== 'finished') {
    return `Read ${pluralize(checked, MEMBERS)} of ${group.name}, ${STOP_TEXT[stop](mode)}`;
  }
  const head = `Of the ${pluralize(checked, MEMBERS)} of ${group.name}`;
  return matches === null
    ? `${head}: every count below is of this group.`
    : `${head}, ${matches.toLocaleString()} match.`;
}

/** What a held scope keeps, said beside its outcome. */
export function heldModeText(scope: ScopeCoverage): string {
  return scope.mode === 'full'
    ? `Whole profiles are held for ${scope.group.name}, so every edit is decided from memory.`
    : `Only the attributes the condition read are held for ${scope.group.name}.`;
}

/** An edit reads attributes the projection dropped. */
export function staleAttributesText(name: string, missing: readonly string[]): string {
  const list = missing.map((attribute) => `user.${attribute}`).join(', ');
  return `This condition reads ${list}, ${missing.length === 1 ? 'which was' : 'which were'} not kept when ${name} was read. Re-read the group to decide it.`;
}

/** The tiles' scope: every joiner and would-be member counted is a member of the scope group. */
export function scopedTilesText(name: string): string {
  return `The tiles count members of ${name} only.`;
}
