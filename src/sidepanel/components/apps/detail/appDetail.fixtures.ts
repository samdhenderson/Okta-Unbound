/**
 * @module sidepanel/components/apps/detail/appDetail.fixtures
 * @description Fake data for the app detail rung's stories: one app, a handful
 * of groups, rules and assignments, and the Access model built from them by the
 * real {@link module:sidepanel/components/apps/detail/appAccess} builder — so a
 * story draws what the pane would draw, not a hand-written model.
 *
 * Every id, name and address is a placeholder (`0oaFAKE…`, `00gFAKE…`,
 * example.com). No real org data.
 */
import type { OktaGroupRule } from '../../../../shared/types';
import type { OktaAppGroupAssignment, OktaAppListItem } from '../../../../shared/schemas/okta';
import type { RawOktaGroup } from '../../groups/groupSummary';
import { buildAppAccess, ACTIVE_DIRECTORY_APP_NAME, type AppAccessModel } from './appAccess';
import { toActivityItems, type ActivityItem } from './appActivity';
import type { SystemLogEvent } from '../../../../shared/schemas/okta';

/** The app every story describes. */
export const ACME_CRM = {
  id: '0oaFAKEacmecrm',
  name: 'acme_crm',
  label: 'Acme CRM',
  status: 'ACTIVE',
  signOnMode: 'SAML_2_0',
  created: '2025-02-10T09:00:00.000Z',
  lastUpdated: '2026-10-01T09:00:00.000Z',
} as OktaAppListItem;

const AD = {
  id: '0oaFAKEad',
  name: ACTIVE_DIRECTORY_APP_NAME,
  label: 'corp.example.com',
} as OktaAppListItem;
const HR = { id: '0oaFAKEhr', name: 'acme_hr', label: 'Acme HR' } as OktaAppListItem;

const group = (
  id: string,
  name: string,
  usersCount: number | undefined,
  extra: Partial<RawOktaGroup> = {},
): RawOktaGroup => ({
  id,
  type: 'OKTA_GROUP',
  profile: { name },
  ...(usersCount === undefined ? {} : { _embedded: { stats: { usersCount } } }),
  ...extra,
});

const GROUPS: RawOktaGroup[] = [
  group('00gFAKEsales', 'Sales', 214),
  group('00gFAKEleads', 'Sales leads', 18),
  group('00gFAKEcontract', 'Contractors', 0),
  group('00gFAKEeng', 'Engineering', 96, { type: 'APP_GROUP', source: { id: AD.id } }),
  group('00gFAKEhrfeed', 'HR feed', 40, { type: 'APP_GROUP', source: { id: HR.id } }),
  group('00gFAKEpilot', 'CRM pilot', undefined),
];

const rule = (
  id: string,
  name: string,
  groupId: string,
  status: OktaGroupRule['status'],
  expression: string,
): OktaGroupRule => ({
  id,
  name,
  status,
  type: 'group_rule',
  created: '2026-01-01T00:00:00.000Z',
  lastUpdated: '2026-01-01T00:00:00.000Z',
  conditions: { expression: { value: expression, type: 'urn:okta:expression:1.0' } },
  actions: { assignUserToGroups: { groupIds: [groupId] } },
});

const RULES: OktaGroupRule[] = [
  rule('0prFAKEsales', 'Sales department', '00gFAKEsales', 'ACTIVE', 'user.department == "Sales"'),
  rule(
    '0prFAKEleads',
    'Sales leads by title',
    '00gFAKEleads',
    'INACTIVE',
    'String.stringContains(user.title, "Lead")',
  ),
];

const ASSIGNMENTS: OktaAppGroupAssignment[] = [
  { id: '00gFAKEleads', priority: 0, profile: { role: 'Manager' } },
  { id: '00gFAKEsales', priority: 1, profile: { role: 'Rep' } },
  { id: '00gFAKEeng', priority: 2 },
  { id: '00gFAKEhrfeed', priority: 3 },
  { id: '00gFAKEcontract', priority: 4 },
  { id: '00gFAKEpilot' },
];

/** Build a model over the fixture org from a subset of its assignments. */
export function fixtureModel(
  assignments: OktaAppGroupAssignment[] = ASSIGNMENTS,
  individualCount?: number,
): AppAccessModel {
  return buildAppAccess({
    appId: ACME_CRM.id,
    assignments,
    groupsById: new Map(GROUPS.map((g) => [g.id, g])),
    rules: RULES,
    appsById: new Map([AD, HR, ACME_CRM].map((a) => [a.id, a])),
    individualCount,
  });
}

/** A model with every health check firing. */
export const MODEL_WITH_FINDINGS = fixtureModel(ASSIGNMENTS, 7);

/** A model with nothing to report: one rule-fed group and one directory group. */
export const CLEAN_MODEL = fixtureModel(
  [
    { id: '00gFAKEsales', priority: 0 },
    { id: '00gFAKEeng', priority: 1 },
  ],
  0,
);

/** Names a group id inside a rule condition, as the snapshot would. */
export function resolveFixtureGroupName(groupId: string): string | undefined {
  return GROUPS.find((g) => g.id === groupId)?.profile?.name;
}

const at = (daysAgo: number, hour: number): string => {
  const date = new Date('2026-11-04T00:00:00.000Z');
  date.setUTCDate(date.getUTCDate() - daysAgo);
  date.setUTCHours(hour);
  return date.toISOString();
};

const admin = { id: '00uFAKEadmin', type: 'User', displayName: 'Ada Admin' };

const EVENTS: SystemLogEvent[] = [
  {
    uuid: 'FAKEevt1',
    published: at(0, 15),
    eventType: 'group.application_assignment.add',
    actor: admin,
    target: [{ id: '00gFAKEpilot', type: 'UserGroup', displayName: 'CRM pilot' }],
  },
  {
    uuid: 'FAKEevt2',
    published: at(0, 10),
    eventType: 'application.user_membership.add',
    actor: admin,
    target: [{ id: '00uFAKEpat', type: 'User', displayName: 'Pat Person' }],
  },
  {
    uuid: 'FAKEevt3',
    published: at(2, 9),
    eventType: 'application.lifecycle.update',
    actor: { id: '00uFAKEsam', type: 'User', alternateId: 'sam@example.com' },
    outcome: { result: 'FAILURE' },
  },
  {
    uuid: 'FAKEevt4',
    published: at(9, 13),
    eventType: 'application.lifecycle.activate',
    actor: admin,
  },
];

/** The fixture events, shaped as the pane reads them. */
export const ACTIVITY_ITEMS: ActivityItem[] = toActivityItems(EVENTS);

/** The fixture events, as the System Log read returns them. */
export const ACTIVITY_EVENTS = EVENTS;

/** The window's lower bound the fixtures were read with. */
export const ACTIVITY_SINCE = '2026-08-06T12:00:00.000Z';
