/**
 * Unit tests for the group lanes: moves gathered per five minutes by cause,
 * failures as ticks, and the group's own changes on their own lane.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../../../activity/activityItems';
import { fakeEvent, JORDAN } from '../../../activity/digest/digest.fixtures';
import { groupFlow } from '../../../activity/digest/groupFlow';
import { groupFlowLanes, movedWords } from './groupFlowLanes';

const GROUP = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };
const SYSTEM = { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' };
const person = (n: number) => ({ id: `00uFAKE${n}`, type: 'User', displayName: `Person ${n}` });

const items = toActivityItems(
  [
    ...[1, 2, 3].map((n) =>
      fakeEvent({
        published: `2026-12-01T10:0${n}:00.000Z`,
        eventType: 'group.user_membership.add',
        actor: SYSTEM,
        target: [person(n), GROUP],
        debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKE' } },
      }),
    ),
    fakeEvent({
      published: '2026-12-01T09:00:00.000Z',
      eventType: 'group.user_membership.remove',
      actor: JORDAN,
      outcome: { result: 'FAILURE' },
      target: [person(4), GROUP],
    }),
    fakeEvent({
      published: '2026-11-30T09:00:00.000Z',
      eventType: 'group.application_assignment.add',
      actor: JORDAN,
      target: [GROUP, { id: '0oaFAKEslack', type: 'AppInstance', alternateId: 'Slack' }],
    }),
  ],
  { viewpoint: 'group', subjectId: GROUP.id },
);

describe('groupFlowLanes', () => {
  it('gathers a rule run into one mark with its count', () => {
    const [rules, people, automation, group] = groupFlowLanes(
      groupFlow(items, GROUP.id),
      items,
      new Map([['0prFAKE', 'Finance Dept']]),
    );
    expect(rules.marks.map((mark) => mark.label)).toEqual(['3 added by rule “Finance Dept”']);
    expect(people.marks.map((mark) => [mark.kind, mark.tone])).toEqual([['tick', 'danger']]);
    expect(automation.marks).toEqual([]);
    expect(group.marks).toHaveLength(1);
  });

  it('carries every event a gathered mark stands for, under a stable key', () => {
    const [rules, people] = groupFlowLanes(groupFlow(items, GROUP.id), items, new Map());
    expect(rules.marks[0].itemIds).toEqual(items.slice(0, 3).map((item) => item.id));
    expect(rules.marks[0].key).toMatch(/\|\d+$/);
    expect(people.marks[0]).toMatchObject({ key: items[3].id, itemIds: [items[3].id] });
  });

  it('leaves a zero side out of the words', () => {
    expect(movedWords(3, 0)).toBe('3 added');
    expect(movedWords(2, 1)).toBe('2 added, 1 removed');
  });
});
