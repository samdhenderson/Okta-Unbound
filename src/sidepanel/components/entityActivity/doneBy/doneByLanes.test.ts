/**
 * Unit tests for the Done-by lanes: how each action is marked.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../../../activity/activityItems';
import { ALEX, fakeEvent, JORDAN } from '../../../activity/digest/digest.fixtures';
import { doneByLanes, doneByMark } from './doneByLanes';

const FINANCE = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };

const act = (eventType: string, result = 'SUCCESS') =>
  fakeEvent({
    published: '2026-12-01T09:00:00.000Z',
    eventType,
    actor: JORDAN,
    outcome: { result },
    target: [ALEX, FINANCE],
  });

const items = toActivityItems(
  [
    act('group.user_membership.add'),
    act('group.user_membership.add', 'FAILURE'),
    act('group.user_membership.remove'),
  ],
  { viewpoint: 'actor', subjectId: JORDAN.id },
);

describe('doneByLanes', () => {
  it('marks a failure as a tick, a removal amber, and the rest purple', () => {
    expect(items.map((item) => [doneByMark(item).kind, doneByMark(item).tone])).toEqual([
      ['change', 'accent'],
      ['tick', 'danger'],
      ['change', 'warning'],
    ]);
    expect(doneByMark(items[1]).label).toMatch(/did not succeed$/);
  });

  it('names each mark by its event, so a press can find its row', () => {
    expect(items.map((item) => [doneByMark(item).key, doneByMark(item).itemIds])).toEqual(
      items.map((item) => [item.id, [item.id]]),
    );
  });

  it('draws every action on a lane, in a fixed lane order', () => {
    const lanes = doneByLanes(items, JORDAN.id);
    expect(lanes.map((lane) => [lane.key, lane.marks.length])).toEqual([
      ['people', 0],
      ['groups', 3],
      ['apps', 0],
      ['other', 0],
    ]);
  });
});
