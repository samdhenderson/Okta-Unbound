/**
 * @module guide/chapters/parts/userProfileFixtures
 * @description The demo org's fixtures and pure builders behind the guide's
 * user profile scenes (`parts/userProfile`): Amara, her two checked rules and
 * their verdicts, the Profile pane's attributes, blocks and edit cells.
 *
 * @remarks
 * - Every id is the demo org's, so the guide and the stories show the same rows.
 * - Under the frame rule (`docs/guide.md`): nothing here reaches the API, storage, or `chrome`.
 *
 * @see docs/guide.md
 */
import type { AttributeDescriptor } from '../../../sidepanel/components/users/profileAttributes';
import { buildAttributeBlocks } from '../../../sidepanel/components/users/profileAttributeBlocks';
import type { ProfileRuleReads } from '../../../sidepanel/components/users/profileRuleReads';
import type { AttributeEditCell } from '../../../sidepanel/hooks/useProfileEdit';
import type { ProfileDisplayConfig } from '../../../shared/storage/profileDisplayStore';
import type { BlastRadiusReport } from '../../../shared/membership/blastRadiusTypes';
import { assessRuleForUser } from '../../../shared/membership/qualification';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';
import type { MembershipRule, OktaUser } from '../../../shared/types';
import { DEMO_COMPARISON_PAIR, demoUsersById } from '../../../sidepanel/demo/users';
import { demoUserGroups, GROUP } from '../../../sidepanel/demo/memberships';
import { currentGroupsById } from '../../../sidepanel/demo/snapshot';
import { fakeId } from '../../../sidepanel/demo/org';

/** The person every scene follows: the demo org's hero engineer. */
export const amara: OktaUser = demoUsersById.get(DEMO_COMPARISON_PAIR.left)!;

/** Every group Amara is in today, named. A rule check needs the whole list. */
export const groupContext: RuleGroupContext = (demoUserGroups().get(amara.id) ?? []).map((id) => ({
  id,
  name: currentGroupsById().get(id)?.profile?.name ?? id,
}));

/** Group id to name, for the rule's target rows. */
const groupNames = new Map<string, string>(groupContext.map((group) => [group.id, group.name]));

export const resolveGroupName = (id: string) => groupNames.get(id);

/** Two of the demo org's rules, in the shape the rung hands to a check. */
export const githubRule: MembershipRule = {
  id: '0prFAKE00000000000003',
  name: 'Engineering into GitHub (excludes contractors)',
  status: 'ACTIVE',
  conditionExpression: 'user.department == "Engineering" && user.employeeType != "CONTRACTOR"',
  groupIds: [fakeId('00g', GROUP.githubEngineering)],
};

export const emeaContractorsRule: MembershipRule = {
  id: '0prFAKE00000000000005',
  name: 'EMEA contractors',
  status: 'ACTIVE',
  conditionExpression:
    'user.employeeType == "CONTRACTOR" && (user.countryCode == "GB" || user.countryCode == "DE" || user.countryCode == "IE")',
  groupIds: [fakeId('00g', GROUP.contractorsEmea)],
};

const subject = { user: amara, groupContext };
export const qualifies = assessRuleForUser(githubRule, subject, groupNames);
export const doesNotMatch = assessRuleForUser(emeaContractorsRule, subject, groupNames);

const attribute = (
  name: string,
  label: string,
  kind: AttributeDescriptor['kind'],
  value: string,
  mono = false,
): AttributeDescriptor => ({
  key: kind === 'system' ? name : `profile.${name}`,
  name,
  label,
  kind,
  value,
  raw: value,
  isEmpty: value === '',
  ...(mono ? { mono: true } : {}),
});

/**
 * The block of Amara's profile every frame shows, with Department carrying
 * whatever value is saved at that point.
 */
const attributesWith = (department: string): AttributeDescriptor[] => [
  attribute('login', 'Login', 'base', amara.profile.login),
  attribute('id', 'User ID', 'system', amara.id, true),
  attribute('department', 'Department', 'base', department),
  attribute('title', 'Title', 'base', 'Staff Engineer'),
  attribute('employeeType', 'Employee Type', 'base', 'FULL_TIME'),
];

/** Attribute name to the demo rules that read it. */
export const ruleReads: ProfileRuleReads = {
  department: ['Engineering by department', 'Engineering into GitHub', 'Datadog engineers'],
  employeeType: ['Engineering into GitHub', 'EMEA contractors', 'AMER contractors'],
};

/**
 * An admin who has filed these attributes into two of the pane's categories.
 * The pane reads a configuration like this one from the admin's own settings,
 * so the frame shows the blocks and the order a configured org has rather than
 * the single Uncategorized block a fresh install starts with.
 */
export const displayConfig: ProfileDisplayConfig = {
  layout: 'rows',
  showApiNames: false,
  showRuleChips: true,
  showEmpty: false,
  categories: [
    { key: 'identity', name: 'Identity' },
    { key: 'organization', name: 'Organization' },
  ],
  assign: {
    login: 'identity',
    id: 'identity',
    department: 'organization',
    title: 'organization',
    employeeType: 'organization',
  },
  attrOrder: ['login', 'id', 'department', 'title', 'employeeType'],
  hidden: {},
};

/** The pane's own derivation, so the frame's blocks are the rung's blocks. */
export const blocksWith = (department: string) =>
  buildAttributeBlocks(attributesWith(department), displayConfig, ruleReads, {
    filter: '',
    onlyRuleRead: false,
  });

/** How many attributes the frame shows, and how many a granting rule reads. */
export const ATTRIBUTE_COUNT = attributesWith('Engineering').length;
export const RULE_READ_COUNT = attributesWith('Engineering').filter(
  (item) => ruleReads[item.name]?.length,
).length;

/** No analysis has been asked for; the modal offers it. */
export const notComputed: BlastRadiusReport = {
  status: 'not-computed',
  groups: [],
  rules: [],
  counts: { added: 0, removed: 0, notPredicted: 0, starts: 0, stops: 0, undetermined: 0 },
  cascades: [],
};

export const noop = () => {};

/**
 * The pane's edit cells for one draft, in the shape `useProfileEdit` hands them
 * to the rung: Department is the value a reader moves, Title and Employee Type
 * are editable and untouched, Login is mastered by Workday, and User ID is a
 * system field. One builder, so the show and the reader scene cannot drift.
 *
 * @param draft - The Department value on screen right now.
 * @param baseline - The Department value Okta holds, which decides `dirty`.
 * @param onDepartmentChange - Where a keystroke in Department goes.
 */
export const cellsFor = (
  draft: string,
  baseline: string,
  onDepartmentChange: (value: string) => void,
): Readonly<Record<string, AttributeEditCell>> => ({
  login: {
    name: 'login',
    editability: {
      editable: false,
      reason: 'account-mastered',
      explanation: 'Workday owns this attribute for this user, so Okta will not accept an edit.',
      source: 'Workday',
    },
    dirty: false,
  },
  department: {
    name: 'department',
    editability: { editable: true, control: 'text', required: false },
    draft,
    dirty: draft !== baseline,
    onChange: onDepartmentChange,
  },
  title: {
    name: 'title',
    editability: { editable: true, control: 'text', required: false },
    dirty: false,
    onChange: noop,
  },
  employeeType: {
    name: 'employeeType',
    editability: {
      editable: true,
      control: 'select',
      required: false,
      options: [
        { value: 'FULL_TIME', label: 'Full time' },
        { value: 'CONTRACTOR', label: 'Contractor' },
        { value: 'INTERN', label: 'Intern' },
      ],
    },
    dirty: false,
    onChange: noop,
  },
  id: {
    name: 'id',
    editability: {
      editable: false,
      reason: 'system',
      explanation: 'This is a system field, not a profile attribute, so it cannot be edited here.',
    },
    dirty: false,
  },
});

/** How many of the rows Edit turns into fields, counted from the cells themselves. */
export const EDITABLE_COUNT = Object.values(cellsFor('Engineering', 'Engineering', noop)).filter(
  (cell) => cell.editability.editable,
).length;

/** How many rules read Department, counted from the map the chips are drawn from. */
export const DEPARTMENT_RULE_COUNT = ruleReads.department?.length ?? 0;
