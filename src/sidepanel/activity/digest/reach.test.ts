/**
 * Unit tests for reach: what one person's own actions named, by lane, and the
 * lane each action is drawn on.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../activityItems';
import { reachLane, toReach } from './reach';
import { ALEX, fakeEvent, JORDAN, SLACK_APP } from './digest.fixtures';

const FINANCE = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };
const RULE = { id: '0prFAKErule', type: 'PolicyRule', displayName: 'Require MFA' };

const act = (published: string, eventType: string, target: object[], result = 'SUCCESS') =>
  fakeEvent({ published, eventType, actor: JORDAN, outcome: { result }, target });

const items = toActivityItems(
  [
    act('2026-12-03T10:00:00.000Z', 'group.user_membership.add', [ALEX, FINANCE]),
    act('2026-12-03T09:00:00.000Z', 'application.user_membership.add', [ALEX, SLACK_APP]),
    act('2026-12-02T09:00:00.000Z', 'policy.rule.update', [RULE]),
    act('2026-12-01T09:00:00.000Z', 'group.user_membership.remove', [ALEX, FINANCE], 'FAILURE'),
    act('2026-12-01T08:00:00.000Z', 'user.account.update_password', [JORDAN]),
  ],
  { viewpoint: 'actor', subjectId: JORDAN.id },
);

describe('reach', () => {
  it('draws each action on the most specific thing it changed', () => {
    expect(items.map((item) => reachLane(item, JORDAN.id))).toEqual([
      'groups',
      'apps',
      'other',
      'groups',
      'other',
    ]);
  });

  it('counts each object the actions named, leaving the actor out', () => {
    const reach = toReach(items, JORDAN.id);
    expect(reach.people.map((t) => [t.name, t.changes, t.failed])).toEqual([['Alex Rivera', 2, 1]]);
    expect(reach.groups.map((t) => [t.name, t.changes, t.failed])).toEqual([
      ['Finance – AP', 1, 1],
    ]);
    expect(reach.apps.map((t) => t.name)).toEqual(['Slack']);
    expect(reach.other.map((t) => t.name)).toEqual(['Require MFA']);
  });
});

describe('what a named object opens', () => {
  const GROUP_RULE = { id: '0prFAKEgrouprule', type: 'PolicyRule', displayName: 'Eng – All' };
  const POLICY = { id: '00pFAKEpolicy', type: 'PolicyEntity', displayName: 'Default policy' };
  const UNNAMED_GROUP = { id: '00gFAKEunnamed', type: 'UserGroup' };
  const reach = toReach(
    toActivityItems(
      [
        act('2026-12-03T10:00:00.000Z', 'group.rule.activate', [GROUP_RULE]),
        act('2026-12-03T09:00:00.000Z', 'policy.lifecycle.update', [POLICY]),
        act('2026-12-02T09:00:00.000Z', 'policy.rule.update', [POLICY, RULE]),
        act('2026-12-01T09:00:00.000Z', 'group.user_membership.add', [ALEX, UNNAMED_GROUP]),
      ],
      { viewpoint: 'actor', subjectId: JORDAN.id },
    ),
    JORDAN.id,
  );

  it('opens a group rule, a policy, a person and a group by what the events say they are', () => {
    const opens = Object.fromEntries(
      [...reach.people, ...reach.groups, ...reach.other].map((t) => [t.id, t.opens]),
    );
    expect(opens).toEqual({
      [GROUP_RULE.id]: 'rule',
      [POLICY.id]: 'policy',
      // A policy rule has no page of its own.
      [RULE.id]: null,
      [ALEX.id]: 'user',
      [UNNAMED_GROUP.id]: 'group',
    });
  });

  it('leaves a name no event gave as null, never the id', () => {
    expect(reach.groups.map((t) => t.name)).toEqual([null]);
  });
});
