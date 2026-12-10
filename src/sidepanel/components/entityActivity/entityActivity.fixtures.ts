/**
 * @module sidepanel/components/entityActivity/entityActivity.fixtures
 * @description Fake System Log events for the Activity stories and tests: one
 * user's and one group's recent activity, covering every attribution class:
 * a person, the user themself, Okta Workflows, a group rule burst, an API token,
 * Okta itself, and this panel's own write.
 *
 * @remarks
 * - Every name, id, address and IP is invented (example.com, 203.0.113.x, 00uFAKE…).
 *
 * @see docs/activity.md
 */
import type { EntityActivityState, ReadActivity } from './useEntityActivity';
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import { toActivityItems, type ActivityItem } from '../../activity/activityItems';

/** "Now" for every fixture: 3 Dec 2026, 12:00 local. */
export const FIXTURE_NOW = new Date(2026, 11, 3, 12, 0).getTime();

/** A local time `days` before {@link FIXTURE_NOW}. */
function at(days: number, hour: number, minute = 0, second = 0): string {
  const date = new Date(FIXTURE_NOW);
  date.setDate(date.getDate() - days);
  date.setHours(hour, minute, second, 0);
  return date.toISOString();
}

export const PRIYA = {
  id: '00uFAKEpriya',
  type: 'User',
  displayName: 'Priya Natarajan',
  alternateId: 'priya.natarajan@example.com',
};
export const MARCUS = {
  id: '00uFAKEmarcus',
  type: 'User',
  displayName: 'Marcus Lee',
  alternateId: 'marcus.lee@example.com',
};
const WORKFLOWS_ACCOUNT = {
  id: '00uFAKEsvcwf',
  type: 'User',
  displayName: 'svc-workflows@example.com',
};
const OKTA = { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' };
export const FINANCE_AP = { id: '00gFAKEfinap', type: 'UserGroup', displayName: 'Finance – AP' };
const CONTRACTORS = { id: '00gFAKEcontract', type: 'UserGroup', displayName: 'Contractors' };
const NETSUITE = { id: '0oaFAKEnetsuite', type: 'AppInstance', displayName: 'NetSuite' };
const SLACK = { id: '0oaFAKEslack', type: 'AppInstance', displayName: 'Slack' };
const DENVER = {
  ipAddress: '203.0.113.24',
  geographicalContext: { city: 'Denver', state: 'Colorado', country: 'United States' },
  userAgent: { browser: 'CHROME', os: 'Mac OS X', rawUserAgent: 'Mozilla/5.0' },
};
const WORKFLOWS_CLIENT = {
  ipAddress: '198.51.100.7',
  geographicalContext: { city: 'Ashburn', country: 'United States' },
  userAgent: { rawUserAgent: 'Azuqua' },
};

/** Recorded as this panel's own write in the fixtures. */
export const FIXTURE_UNBOUND_REQUEST = 'YFAKEunbound01';

/** Priya's activity, newest first: what was done to her and her sign-ins. */
export const USER_EVENTS: SystemLogEvent[] = [
  {
    uuid: 'u1',
    published: at(0, 11, 40),
    eventType: 'user.authentication.sso',
    actor: PRIYA,
    target: [NETSUITE],
    client: DENVER,
    outcome: { result: 'SUCCESS' },
    authenticationContext: { externalSessionId: 'idxFAKEsession1' },
  },
  {
    uuid: 'u2',
    published: at(0, 9, 12, 30),
    eventType: 'group.user_membership.remove',
    actor: WORKFLOWS_ACCOUNT,
    target: [PRIYA, CONTRACTORS],
    client: WORKFLOWS_CLIENT,
    transaction: { id: 'YFAKEwf01' },
  },
  {
    uuid: 'u3',
    published: at(0, 9, 12, 10),
    eventType: 'group.user_membership.add',
    actor: WORKFLOWS_ACCOUNT,
    target: [PRIYA, { id: '00gFAKEreport', type: 'UserGroup', displayName: 'Finance – Reporting' }],
    client: WORKFLOWS_CLIENT,
    transaction: { id: 'YFAKEwf02' },
  },
  {
    uuid: 'u4',
    published: at(0, 9, 12, 9),
    eventType: 'group.user_membership.add',
    actor: WORKFLOWS_ACCOUNT,
    target: [PRIYA, { id: '00gFAKEexpense', type: 'UserGroup', displayName: 'Expense Approvers' }],
    client: WORKFLOWS_CLIENT,
    transaction: { id: 'YFAKEwf02' },
  },
  {
    uuid: 'u5',
    published: at(0, 9, 12, 8),
    eventType: 'group.user_membership.add',
    actor: WORKFLOWS_ACCOUNT,
    target: [PRIYA, { id: '00gFAKEvpn', type: 'UserGroup', displayName: 'VPN – Standard' }],
    client: WORKFLOWS_CLIENT,
    transaction: { id: 'YFAKEwf02' },
  },
  {
    uuid: 'u6',
    published: at(1, 22, 51),
    eventType: 'user.account.lock',
    actor: PRIYA,
    target: [PRIYA],
    client: DENVER,
  },
  {
    uuid: 'u7',
    published: at(1, 22, 47),
    eventType: 'user.session.start',
    actor: PRIYA,
    client: { ...DENVER, ipAddress: '203.0.113.88' },
    outcome: { result: 'FAILURE', reason: 'INVALID_CREDENTIALS' },
  },
  {
    uuid: 'u8',
    published: at(1, 8, 30),
    eventType: 'group.user_membership.add',
    actor: OKTA,
    target: [PRIYA, FINANCE_AP],
    debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKEdeptfin' } },
  },
  {
    uuid: 'u9',
    published: at(1, 8, 2),
    eventType: 'application.user_membership.add',
    actor: MARCUS,
    target: [NETSUITE, PRIYA],
    client: {
      ipAddress: '203.0.113.41',
      geographicalContext: { city: 'Austin', country: 'United States' },
      userAgent: { browser: 'CHROME', os: 'Mac OS X' },
    },
    transaction: { id: 'YFAKEmarcus1' },
  },
  {
    uuid: 'u10',
    published: at(5, 7, 40),
    eventType: 'user.account.reset_password',
    actor: PRIYA,
    target: [PRIYA],
    client: DENVER,
  },
  {
    uuid: 'u11',
    published: at(5, 7, 0),
    eventType: 'user.account.update_profile',
    actor: MARCUS,
    target: [PRIYA],
    transaction: { id: FIXTURE_UNBOUND_REQUEST },
  },
  {
    uuid: 'u12',
    published: at(12, 10, 15),
    eventType: 'application.user_membership.add',
    actor: MARCUS,
    target: [SLACK, PRIYA],
    transaction: { id: 'YFAKEtoken1', detail: { requestApiTokenId: '00TFAKEtoken1' } },
  },
  {
    uuid: 'u13',
    published: at(40, 9, 0),
    eventType: 'user.lifecycle.activate',
    actor: MARCUS,
    target: [PRIYA],
  },
  {
    uuid: 'u14',
    published: at(40, 8, 55),
    eventType: 'workflows.user.delegatedflow.run',
    displayMessage: 'Run delegated flow',
    actor: MARCUS,
  },
];

const NAMES = [
  'Jordan Wu',
  'Aisha Bello',
  'Tomás Reyes',
  'Hana Kim',
  'Owen Price',
  'Lina Park',
  'Ravi Shah',
  'Mia Novak',
  'Eli Grant',
  'Zoe Adams',
  'Noah Fry',
  'Ivy Chen',
  'Leo Ruiz',
  'Ada Moss',
];

/** Finance – AP's activity, newest first: a rule burst, a person, Workflows, a token failure. */
export const GROUP_EVENTS: SystemLogEvent[] = [
  ...NAMES.map((name, index) => ({
    uuid: `g-rule-${index}`,
    published: at(0, 9, 5, 50 - index * 12 < 0 ? 0 : 50 - index * 12),
    eventType: 'group.user_membership.add',
    actor: OKTA,
    outcome: { result: 'SUCCESS' },
    target: [{ id: `00uFAKEm${index}`, type: 'User', displayName: name }, FINANCE_AP],
    debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKEdeptfin' } },
  })),
  {
    uuid: 'g1',
    published: at(0, 8, 30),
    eventType: 'group.user_membership.add',
    actor: MARCUS,
    target: [PRIYA, FINANCE_AP],
  },
  {
    uuid: 'g2',
    published: at(0, 8, 11),
    eventType: 'group.user_membership.remove',
    actor: WORKFLOWS_ACCOUNT,
    target: [{ id: '00uFAKElee', type: 'User', displayName: 'Lee Chen' }, FINANCE_AP],
    client: WORKFLOWS_CLIENT,
  },
  {
    uuid: 'g3',
    published: at(1, 16, 20),
    eventType: 'group.application_assignment.add',
    actor: MARCUS,
    target: [FINANCE_AP, NETSUITE],
  },
  {
    uuid: 'g4',
    published: at(1, 11, 47),
    eventType: 'group.user_membership.add',
    actor: { id: '00uFAKEinteg', type: 'User', displayName: 'integration@example.com' },
    target: [{ id: '00uFAKEsam', type: 'User', displayName: 'Sam Ortiz' }, FINANCE_AP],
    outcome: { result: 'FAILURE', reason: 'Insufficient permissions' },
    transaction: { id: 'YFAKEtoken2', detail: { requestApiTokenId: '00TFAKEtoken1' } },
  },
] as SystemLogEvent[];

/** The 90-day window ending at {@link FIXTURE_NOW}. */
export const FIXTURE_WINDOW = {
  since: new Date(FIXTURE_NOW - 90 * 86_400_000).toISOString(),
  until: new Date(FIXTURE_NOW).toISOString(),
};

/** Priya's events as items, from her page's point of view. */
export const USER_ITEMS: ActivityItem[] = toActivityItems(USER_EVENTS, {
  viewpoint: 'user',
  subjectId: PRIYA.id,
  recordedRequestIds: new Set([FIXTURE_UNBOUND_REQUEST]),
});

/** Finance – AP's events as items, from the group's point of view. */
export const GROUP_ITEMS: ActivityItem[] = toActivityItems(GROUP_EVENTS, {
  viewpoint: 'group',
  subjectId: FINANCE_AP.id,
});

/**
 * A ready state over some items. With a `next`, the read stopped at its page
 * cap (`stopped: 'cap'`) and reaches back to the oldest item; `extra` sets the
 * rest (a walk still reading, a category).
 */
export function readyState(
  items: ActivityItem[],
  next: string | null = null,
  extra: Partial<Extract<EntityActivityState, { kind: 'ready' }>> = {},
): Extract<EntityActivityState, { kind: 'ready' }> {
  return {
    kind: 'ready' as const,
    items,
    next,
    window: FIXTURE_WINDOW,
    readFrom:
      next === null || items.length === 0
        ? next === null
          ? FIXTURE_WINDOW.since
          : FIXTURE_WINDOW.until
        : items[items.length - 1].published,
    reading: null,
    stopped: next === null ? null : 'cap',
    leftOut: null,
    category: null,
    ...extra,
  };
}

/**
 * A `readActivity` that answers one page of `events` and ends there, as a
 * window read to its start would, for stories and tests that wire a pane.
 *
 * @param events - The page's events, newest first.
 */
export function readActivityOf(events: SystemLogEvent[]): ReadActivity {
  return async ({ attempts, onPage }) => {
    const answered = attempts[0] ?? null;
    onPage?.({ events, next: null }, 1, answered);
    return { outcome: 'read', value: { answered, pages: 1, next: null, end: 'end' } };
  };
}
