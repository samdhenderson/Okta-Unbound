/**
 * @module sidepanel/components/apps/profiles/profiles.fixtures
 * @description Fake data for the Profiles pane's stories and tests: one app, three assigned
 * groups, and a scan whose analysis lands someone in every outcome: covered, one group away (an
 * Okta group and a directory-imported one), near two groups, and no fit.
 *
 * @remarks
 * - The analysis is run by the real
 *   {@link module:sidepanel/components/apps/profiles/assignmentProfiles}.
 * - Every id, name and address is a placeholder (`0oaFAKE…`, `00gFAKE…`, example.com). No real
 *   org data.
 */
import type { GroupType } from '@/shared/types';
import type { ComparableAttributeSet, MappingCheck } from '@/shared/appProfiles/appUserSchema';
import type {
  AssignmentScanData,
  ScannedAppGroup,
  ScannedAssignment,
} from '@/shared/appProfiles/assignmentScan';
import { analyzeAssignmentProfiles } from './assignmentProfiles';
import { profileResults } from './profilesModel';

/** The app every story describes. */
export const PROFILES_APP = { id: '0oaFAKE0000000000001', name: 'acme_crm', label: 'Acme CRM' };

/** The org a Convert link opens. */
export const PROFILES_ORIGIN = 'https://example.okta.com';

export const G_GLOBAL = '00gFAKE0000000000001';
export const G_EMEA = '00gFAKE0000000000002';
export const G_FIELD = '00gFAKE0000000000003';

const GROUP_NAMES: Record<string, string> = {
  [G_GLOBAL]: 'Sales Global',
  [G_EMEA]: 'Sales EMEA',
  [G_FIELD]: 'Field Ops',
};
const GROUP_TYPES: Record<string, GroupType> = {
  [G_GLOBAL]: 'OKTA_GROUP',
  [G_EMEA]: 'OKTA_GROUP',
  [G_FIELD]: 'APP_GROUP',
};

/** Names a fixture group id. */
export const resolveProfilesGroupName = (groupId: string): string | undefined =>
  GROUP_NAMES[groupId];

/** A fixture group's type. */
export const resolveProfilesGroupType = (groupId: string): GroupType | null =>
  GROUP_TYPES[groupId] ?? null;

/** Role and Region compared; Department mapped; three left out. */
export const PROFILES_ATTRIBUTES: ComparableAttributeSet = {
  included: [
    { name: 'role', title: 'Role', valueType: 'string', union: false, mapping: null },
    { name: 'region', title: 'Region', valueType: 'string', union: false, mapping: null },
    {
      name: 'department',
      title: 'Department',
      valueType: 'string',
      union: false,
      mapping: {
        byUserType: new Map([['otyFAKE1', { expression: 'user.department', pushStatus: 'PUSH' }]]),
      },
    },
  ],
  excluded: [
    { name: 'email', title: 'Email', reason: 'user-personal' },
    { name: 'employeeId', title: 'Employee ID', reason: 'user-personal' },
    { name: 'manager', title: 'Manager', reason: 'unsupported-type' },
  ],
};

const FOLLOWS: MappingCheck = { status: 'follows-mapping' };

const PEOPLE: Record<string, [string, string]> = {
  '00uFAKE0000000000001': ['Noah', 'Becker'],
  '00uFAKE0000000000002': ['Sofia', 'Marin'],
  '00uFAKE0000000000003': ['Avery', 'Chen'],
  '00uFAKE0000000000004': ['Mateo', 'Rossi'],
  '00uFAKE0000000000005': ['Lena', 'Fischer'],
  '00uFAKE0000000000006': ['Jonah', 'Patel'],
  '00uFAKE0000000000007': ['Ines', 'Duarte'],
  '00uFAKE0000000000008': ['Priya', 'Nair'],
  '00uFAKE0000000000009': ['Tomas', 'Lindqvist'],
};

function assigned(
  userId: string,
  scope: 'USER' | 'GROUP',
  role: string,
  region: string,
): ScannedAssignment {
  const [firstName, lastName] = PEOPLE[userId] ?? ['Fake', 'Person'];
  const login = `${firstName.toLowerCase()}.${lastName.toLowerCase()}@example.com`;
  return {
    userId,
    scope,
    values: new Map([
      ['role', role],
      ['region', region],
      ['department', 'Sales'],
    ]),
    mapping: new Map([['department', FOLLOWS]]),
    person: scope === 'USER' ? { login, firstName, lastName, email: login } : null,
  };
}

function group(groupId: string, priority: number, role: string, region: string): ScannedAppGroup {
  return {
    groupId,
    priority,
    values: new Map([
      ['role', role],
      ['region', region],
    ]),
  };
}

/** A completed scan, finished four minutes before {@link PROFILES_NOW}. */
export const PROFILES_NOW = Date.parse('2026-11-04T10:00:00.000Z');

export const PROFILES_SCAN: AssignmentScanData = {
  appId: PROFILES_APP.id,
  attributes: PROFILES_ATTRIBUTES,
  assignments: [
    // Covered: already in Sales Global, which gives exactly this.
    assigned('00uFAKE0000000000001', 'USER', 'Standard User', 'Global'),
    assigned('00uFAKE0000000000002', 'USER', 'Standard User', 'Global'),
    // One group away: Sales EMEA.
    assigned('00uFAKE0000000000003', 'USER', 'Standard User', 'EMEA'),
    assigned('00uFAKE0000000000004', 'USER', 'Standard User', 'EMEA'),
    assigned('00uFAKE0000000000005', 'USER', 'Standard User', 'EMEA'),
    // One group away: Field Ops, which is imported from a directory.
    assigned('00uFAKE0000000000006', 'USER', 'Field User', 'EMEA'),
    assigned('00uFAKE0000000000007', 'USER', 'Field User', 'EMEA'),
    // Near Sales Global and Sales EMEA: the region differs.
    assigned('00uFAKE0000000000008', 'USER', 'Standard User', 'APAC'),
    // No group fits.
    assigned('00uFAKE0000000000009', 'USER', 'Admin', 'APAC'),
    // Group-assigned people, whose profiles check the resolution model.
    assigned('00uFAKE0000000000101', 'GROUP', 'Standard User', 'Global'),
    assigned('00uFAKE0000000000102', 'GROUP', 'Standard User', 'EMEA'),
    assigned('00uFAKE0000000000103', 'GROUP', 'Field User', 'EMEA'),
  ],
  unscopedCount: 0,
  appGroups: [
    group(G_GLOBAL, 0, 'Standard User', 'Global'),
    group(G_EMEA, 1, 'Standard User', 'EMEA'),
    group(G_FIELD, 2, 'Field User', 'EMEA'),
  ],
  memberships: new Map([
    [G_GLOBAL, ['00uFAKE0000000000001', '00uFAKE0000000000002', '00uFAKE0000000000101']],
    [G_EMEA, ['00uFAKE0000000000102']],
    [G_FIELD, ['00uFAKE0000000000103']],
  ]),
  scannedAt: PROFILES_NOW - 4 * 60_000,
};

/** The real analysis of {@link PROFILES_SCAN}. */
export const PROFILES_ANALYSIS = analyzeAssignmentProfiles(PROFILES_SCAN);

/** {@link PROFILES_ANALYSIS}, arranged by the group that fits. */
export const PROFILES_RESULTS = profileResults(
  PROFILES_ANALYSIS,
  PROFILES_SCAN,
  resolveProfilesGroupType,
);

/**
 * The same people, with a group-assigned person whose profile the groups would
 * not give them, so the self-check disagrees and every match is withheld.
 */
export const DISAGREEING_SCAN: AssignmentScanData = {
  ...PROFILES_SCAN,
  assignments: [
    ...PROFILES_SCAN.assignments.filter((row) => row.userId !== '00uFAKE0000000000101'),
    assigned('00uFAKE0000000000101', 'GROUP', 'Admin', 'Global'),
  ],
};

/** {@link DISAGREEING_SCAN}, analysed: alignment withheld. */
export const WITHHELD_RESULTS = profileResults(
  analyzeAssignmentProfiles(DISAGREEING_SCAN),
  DISAGREEING_SCAN,
  resolveProfilesGroupType,
);

/** The paced cost of a 25,000-assignment app with nine groups. */
export const PROFILES_COST = {
  userPages: 126,
  groupPages: 1,
  appsRequests: 127,
  pacePerMinute: 40,
};
