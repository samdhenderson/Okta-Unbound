/**
 * @module guide/chapters/parts/groupHealthFixtures
 * @description The Engineering group's static data behind the Insights scenes
 * (`parts/groupHealth`): the roster with its stray spellings, the settled MFA
 * scan, the attribute breakdowns, and the group strip's descriptors.
 * @see docs/guide.md
 */
import type { ActionDescriptor, BadgeVariant } from '../../../sidepanel/components/shared';
import {
  NONE_VALUE,
  computeMfaEnrollment,
  computeMfaFactorTypes,
  discoverAttributeBreakdowns,
  type MfaSignalKind,
} from '../../../sidepanel/components/members/memberAnalytics';
import type { AttributeRuleRef } from '../../../shared/rules/groupAttributeIndex';
import type { MemberMfaResult, OktaUser } from '../../../shared/types';
import { summarizeFactors } from '../../../shared/utils/mfaUtils';
import { demoUsersById } from '../../../sidepanel/demo/users';
import { demoFactorsFor } from '../../../sidepanel/demo/factors';
import { demoGroupMembers } from '../../../sidepanel/demo/memberships';
import { DEMO_HERO_GROUP_ID, currentGroupsById, demoRules } from '../../../sidepanel/demo/snapshot';

/** The group every scene reads: the demo org's Engineering group. */
export const groupName =
  currentGroupsById().get(DEMO_HERO_GROUP_ID)?.profile?.name ?? 'Engineering';

/**
 * The roster as the demo org derives it, with seven profiles spelled the old
 * way. The demo org is immaculate, and an attribute card with nothing to flag
 * would not show you what drift looks like.
 */
const STRAY_SPELLINGS: readonly string[] = [
  'engineering',
  'engineering',
  'engineering',
  'engineering',
  'engineering',
  'ENGINEERING',
  'ENGINEERING',
];

export const members: OktaUser[] = (demoGroupMembers().get(DEMO_HERO_GROUP_ID) ?? [])
  .map((id) => demoUsersById.get(id))
  .filter((user): user is OktaUser => user !== undefined)
  .map((user, index) => {
    const stray = STRAY_SPELLINGS[index];
    return stray ? { ...user, profile: { ...user.profile, department: stray } } : user;
  });

/** The scan's settled result: one factor summary per member, from the demo org's factors. */
export const mfaResults = new Map<string, MemberMfaResult>(
  members.map((member) => [member.id, summarizeFactors(member.id, demoFactorsFor(member.id))]),
);

export const enrollment = computeMfaEnrollment(members, mfaResults)!;
export const factorTypes = computeMfaFactorTypes(members, mfaResults)!;
export const scannedLabel = `${enrollment.scanned.toLocaleString()} scanned`;

/** Same treatment the pane gives each signal: only the unprotected count is a warning. */
export const MFA_SIGNAL_VARIANT: Record<MfaSignalKind, BadgeVariant> = {
  unprotected: 'warning',
  'single-factor': 'neutral',
  'partial-scan': 'neutral',
};

/** The rule that feeds this group, reduced to what an attribute card links back to. */
export const feedingRules: AttributeRuleRef[] = demoRules
  .filter((rule) => rule.actions?.assignUserToGroups?.groupIds?.includes(DEMO_HERO_GROUP_ID))
  .map((rule) => ({ ruleId: rule.id, ruleName: rule.name }));

const summaries = discoverAttributeBreakdowns(members);
export const department = summaries.find((summary) => summary.key === 'department')!;
export const state = summaries.find((summary) => summary.key === 'state')!;

/**
 * The stray spelling a reader filters to, and the members carrying it. Two
 * more are spelled ENGINEERING, and a value row filters one value at a time,
 * so the cohort the strip's verb names is these five; the other two take a
 * second pass.
 */
export const strayValue = 'engineering';
export const strayCount = department.rows.find((row) => row.value === strayValue)?.count ?? 0;

/** The dominant spelling, the one a fix would set the strays to. */
export const dominantValue = department.rows[0]?.label ?? 'Engineering';

/** The two buckets the enrollment badges lift out. */
export const noFactors = enrollment.rows.find((row) => row.value === 'none')!;
export const singleFactor = enrollment.rows.find((row) => row.value === 'single')!;

/** department, read out the way the open card reads: a count per spelling. */
export const departmentTally = department.rows
  .map((row) => `${row.count.toLocaleString()} ${row.label}`)
  .join(', ');

/** The rule an attribute card links back to, by name. */
export const feedingRuleName = feedingRules[0]?.ruleName ?? 'the feeding rule';

/** How many members leave state blank: the line the open card gives its own rule. */
export const stateBlanks = state.rows.find((row) => row.value === NONE_VALUE)?.count ?? 0;

export const noop = () => {};

/**
 * The group strip's descriptors, as `GroupActionBar` declares them with a
 * filter on the Members tab: Add and Compare in the row, the rest behind More.
 */
export const stripActions: ActionDescriptor[] = [
  {
    id: 'add-member',
    label: 'Add',
    icon: 'plus',
    variant: 'primary',
    onClick: noop,
    title: 'Add a member to this group',
  },
  {
    id: 'compare',
    label: 'Compare',
    icon: 'users',
    priority: 'flex',
    onClick: noop,
    title: "Compare this group's membership with another group",
  },
  {
    id: 'export-members',
    label: 'Export members',
    icon: 'download',
    priority: 'tier',
    onClick: noop,
    title: "Export this group's members (opens the Export tab with column picker + presets)",
  },
  {
    id: 'set-profile-attribute',
    label: `Set attribute on ${strayCount} members`,
    icon: 'pencil',
    priority: 'tier',
    onClick: noop,
    title: `Set one profile attribute on the ${strayCount} members matching the Members tab's current search and filters, not the selected users`,
  },
];
