/**
 * @module sidepanel/components/entityActivity/activityRow.fixtures
 * @description Fake events for the row and day-list stories, one per state a row can take:
 * plain, refused, notable, routine, an unmapped type, missing actor and place, long names, and
 * a fold holding refusals. Every name, id and address is invented.
 *
 * @see docs/activity.md
 */
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import {
  toActivityItems,
  type ActivityItem,
  type ActivityItemContext,
} from '../../activity/activityItems';
import { toChangeEntries } from '../../activity/digest/changes';
import { FINANCE_AP, FIXTURE_NOW, MARCUS, PRIYA } from './entityActivity.fixtures';

const at = (hour: number, minute: number, second = 0, daysAgo = 0) => {
  const date = new Date(FIXTURE_NOW);
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, minute, second, 0);
  return date.toISOString();
};

const OKTA = { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' };
const DENVER = {
  ipAddress: '203.0.113.24',
  geographicalContext: { city: 'Denver', country: 'United States' },
};
const LONG_NAME = 'Bartholomew Featherstonehaugh-Cholmondeley-Smythe';
const LONG_GROUP = {
  id: '00gFAKElong',
  type: 'UserGroup',
  displayName: 'Finance – Accounts Payable, Receivable and Treasury Operations (EMEA)',
};

const ctx: ActivityItemContext = { viewpoint: 'user', subjectId: PRIYA.id };
const itemsOf = (events: unknown[], context = ctx): ActivityItem[] =>
  toActivityItems(events as SystemLogEvent[], context);

/** A landed membership change by a person: tier 2. */
export const [PLAIN] = itemsOf([
  {
    uuid: 'r-plain',
    published: at(9, 12),
    eventType: 'group.user_membership.add',
    actor: MARCUS,
    target: [PRIYA, FINANCE_AP],
    client: DENVER,
    outcome: { result: 'SUCCESS' },
  },
]);

/** A refused sign-in: always tier 1. */
export const [REFUSED] = itemsOf([
  {
    uuid: 'r-refused',
    published: at(8, 14),
    eventType: 'user.session.start',
    actor: PRIYA,
    target: [PRIYA],
    client: { ipAddress: '198.51.100.9', geographicalContext: { city: 'Lisbon' } },
    outcome: { result: 'FAILURE', reason: 'INVALID_CREDENTIALS' },
  },
]);

/** A tier-1 type that succeeded: the factors reset. */
export const [NOTABLE] = itemsOf([
  {
    uuid: 'r-notable',
    published: at(10, 41),
    eventType: 'user.mfa.factor.reset_all',
    actor: MARCUS,
    target: [PRIYA],
    client: DENVER,
    outcome: { result: 'SUCCESS' },
  },
]);

/** A tier-3 type: one compact line. */
export const [ROUTINE] = itemsOf([
  {
    uuid: 'r-routine',
    published: at(8, 15),
    eventType: 'policy.evaluate_sign_on',
    displayMessage: 'Evaluation of sign-on policy',
    actor: PRIYA,
    client: DENVER,
    outcome: { result: 'SUCCESS' },
  },
]);

/** No template states it, so the type shows once; a job has no client. */
export const [UNMAPPED] = itemsOf([
  {
    uuid: 'r-unmapped',
    published: at(7, 2),
    eventType: 'application.provision.user.deactivate_stalled_retry',
    displayMessage: 'Deprovisioning is waiting on the app',
    actor: OKTA,
    transaction: { id: 'YFAKEjob1', type: 'JOB' },
    outcome: { result: 'SUCCESS' },
  },
]);

/** The log named neither an actor nor a place. */
export const [MISSING] = itemsOf([
  {
    uuid: 'r-missing',
    published: at(6, 30),
    eventType: 'group.user_membership.add',
    target: [PRIYA, FINANCE_AP],
    outcome: { result: 'SUCCESS' },
  },
]);

/** Long names in the actor and the group. */
export const [LONG] = itemsOf([
  {
    uuid: 'r-long',
    published: at(5, 5),
    eventType: 'group.user_membership.add',
    actor: {
      id: '00uFAKElong',
      type: 'User',
      displayName: LONG_NAME,
      alternateId: 'long@example.com',
    },
    target: [PRIYA, LONG_GROUP],
    client: { ipAddress: '203.0.113.80', geographicalContext: { city: 'Saint-Germain-en-Laye' } },
    outcome: { result: 'SUCCESS' },
  },
]);

/** A rule's run into Finance – AP: 14 adds, 3 of them refused. */
const RULE_EVENTS = Array.from({ length: 14 }, (_, index) => {
  const refused = index === 2 || index === 5 || index === 11;
  return {
    uuid: `r-rule-${index}`,
    published: at(9, 5, 59 - index * 3),
    eventType: 'group.user_membership.add',
    actor: OKTA,
    target: [
      { id: `00uFAKEr${index}`, type: 'User', displayName: `Person ${index + 1}` },
      FINANCE_AP,
    ],
    debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKEdeptfin' } },
    outcome: refused
      ? { result: 'FAILURE', reason: 'Insufficient permissions' }
      : { result: 'SUCCESS' },
  };
});

/** The group page's items for that run, and the fold they make. */
export const RULE_ITEMS: ActivityItem[] = itemsOf(RULE_EVENTS, {
  viewpoint: 'group',
  subjectId: FINANCE_AP.id,
});
export const RULE_FOLD = toChangeEntries(RULE_ITEMS)[0];

/** One request: a role granted, and a group add Okta refused. The grant leads and landed. */
export const GRANT_FOLD = toChangeEntries(
  itemsOf([
    {
      uuid: 'r-grant',
      published: at(11, 20, 30),
      eventType: 'user.account.privilege.grant',
      actor: MARCUS,
      target: [PRIYA],
      transaction: { id: 'tx-FAKEgrant' },
      debugContext: { debugData: { privilegeGranted: 'Group administrator' } },
      outcome: { result: 'SUCCESS' },
    },
    {
      uuid: 'r-grant-add',
      published: at(11, 20, 29),
      eventType: 'group.user_membership.add',
      actor: MARCUS,
      target: [PRIYA, FINANCE_AP],
      transaction: { id: 'tx-FAKEgrant' },
      outcome: { result: 'DENY', reason: 'Insufficient permissions' },
    },
  ]),
)[0];

/** Every state in one list, newest first, for the day list. */
export const MIXED_ITEMS: ActivityItem[] = [
  NOTABLE,
  PLAIN,
  REFUSED,
  ROUTINE,
  UNMAPPED,
  MISSING,
  LONG,
].sort((a, b) => b.published.localeCompare(a.published));
