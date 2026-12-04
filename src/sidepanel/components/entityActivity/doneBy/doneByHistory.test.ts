/**
 * Unit tests for the Done-by history lists: one list per kind that has rows,
 * what the selected stop names first, each row's actions in one line, and only
 * people, groups and apps tickable.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../../../activity/activityItems';
import { toReach } from '../../../activity/digest/reach';
import { ALEX, fakeEvent, JORDAN, SLACK_APP } from '../../../activity/digest/digest.fixtures';
import { instrumentWhen } from '../../../activity/instrument';
import { doneByDetail, doneByLists, namedIn } from './doneByHistory';

const FINANCE = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };
const SALES = { id: '00gFAKEsales', type: 'UserGroup', displayName: 'Sales' };
const GROUP_RULE = { id: '0prFAKEgrouprule', type: 'PolicyRule', displayName: 'Eng – All' };
const POLICY_RULE = { id: '0prFAKEpolicyrule', type: 'PolicyRule', displayName: 'Require MFA' };

const act = (published: string, eventType: string, target: object[], result = 'SUCCESS') =>
  fakeEvent({ published, eventType, actor: JORDAN, outcome: { result }, target });

const items = toActivityItems(
  [
    act('2026-12-03T10:00:00.000Z', 'group.user_membership.add', [ALEX, FINANCE]),
    act('2026-12-03T09:00:00.000Z', 'group.user_membership.add', [ALEX, SALES]),
    act('2026-12-02T09:00:00.000Z', 'group.user_membership.add', [ALEX, SALES]),
    act('2026-12-02T08:00:00.000Z', 'group.rule.activate', [GROUP_RULE]),
    act('2026-12-01T09:00:00.000Z', 'policy.rule.update', [POLICY_RULE]),
    act('2026-11-30T09:00:00.000Z', 'group.user_membership.remove', [ALEX, SALES], 'FAILURE'),
  ],
  { viewpoint: 'actor', subjectId: JORDAN.id },
);
const reach = toReach(items, JORDAN.id);

describe('doneByLists', () => {
  it('draws one list per kind that was named, and none for a kind that was not', () => {
    expect(doneByLists(reach, new Set()).map((list) => list.heading)).toEqual([
      'People',
      'Groups',
      'Rules, policies and settings',
    ]);
  });

  it('leads with what the selected stop names, under the always-offered pill', () => {
    const groups = doneByLists(reach, namedIn(items, [items[0].id]))[1];
    expect(groups.rows.map((row) => [row.name, row.bucket])).toEqual([
      ['Finance – AP', 'here'],
      ['Sales', 'elsewhere'],
    ]);
    expect(groups.summary).toBe('2 groups named in what was read, 1 here');
  });

  it('ticks people and groups, never rules, and opens each rule by what the events say it is', () => {
    const [people, groups, other] = doneByLists(reach, new Set());
    expect([people.selectable, groups.selectable, other.selectable]).toEqual([true, true, false]);
    expect(other.rows.map((row) => [row.name, row.type])).toEqual([
      ['Eng – All', 'rule'],
      // A policy rule has no page of its own: plain text, not a link.
      ['Require MFA', null],
    ]);
    // People and groups open as their list's kind.
    expect(people.rows[0].type).toBeUndefined();
  });

  it('states the actions on one object in one line, the failures apart', () => {
    const sales = reach.groups.find((group) => group.id === SALES.id)!;
    expect(doneByDetail(sales)).toBe(
      `2 changes, 1 did not complete, latest ${instrumentWhen(Date.parse('2026-12-03T09:00:00.000Z'))}`,
    );
  });

  it('names an object only Okta-refused actions touched without a zero count', () => {
    const refused = toReach(
      toActivityItems(
        [act('2026-12-01T09:00:00.000Z', 'group.user_membership.remove', [ALEX, SALES], 'FAILURE')],
        { viewpoint: 'actor', subjectId: JORDAN.id },
      ),
      JORDAN.id,
    ).groups[0];
    expect(doneByDetail(refused)).toMatch(/^1 did not complete, latest /);
  });

  it('opens apps as apps', () => {
    const withApp = toReach(
      toActivityItems(
        [act('2026-12-01T09:00:00.000Z', 'application.user_membership.add', [ALEX, SLACK_APP])],
        { viewpoint: 'actor', subjectId: JORDAN.id },
      ),
      JORDAN.id,
    );
    const apps = doneByLists(withApp, new Set()).find((list) => list.lane === 'apps')!;
    expect([apps.type, apps.rows[0].name]).toEqual(['app', 'Slack']);
  });
});
