/**
 * Unit tests for the About lanes: who made a change, in words, and where each
 * kind of change is drawn.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../../../activity/activityItems';
import { ALEX, fakeEvent, JORDAN } from '../../../activity/digest/digest.fixtures';
import { accessChanges } from '../../../activity/digest/rewind';
import { aboutLanes } from './aboutLanes';
import { byWhom } from '../byWhom';

const NO_RULES = new Map<string, string>();
const GROUP = { id: '00gFAKE1', type: 'UserGroup', displayName: 'Finance – AP' };

describe('aboutLanes', () => {
  it('names who made each change', () => {
    const [byAdmin, bySelf, byRule] = toActivityItems(
      [
        fakeEvent({
          published: '3',
          eventType: 'user.mfa.factor.reset_all',
          actor: JORDAN,
          target: [ALEX],
        }),
        fakeEvent({
          published: '2',
          eventType: 'user.account.update_password',
          actor: ALEX,
          target: [ALEX],
        }),
        fakeEvent({
          published: '1',
          eventType: 'group.user_membership.add',
          actor: { id: '0oaFAKEsys', type: 'SystemPrincipal' },
          target: [ALEX, GROUP],
          debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKE' } },
        }),
      ],
      { viewpoint: 'user', subjectId: ALEX.id },
    );
    expect(byWhom(byAdmin.attribution, NO_RULES)).toBe('by Jordan Lee');
    expect(byWhom(bySelf.attribution, NO_RULES)).toBe('by themself');
    expect(byWhom(byRule.attribution, NO_RULES)).toBe('by a group rule');
    expect(byWhom(byRule.attribution, new Map([['0prFAKE', 'Finance Dept']]))).toBe(
      'by rule “Finance Dept”',
    );
  });

  it('draws access changes on their lanes, a failed one as a tick, and the rest as account changes', () => {
    const items = toActivityItems(
      [
        fakeEvent({
          published: '2026-12-03T10:00:00.000Z',
          eventType: 'group.user_membership.add',
          actor: JORDAN,
          outcome: { result: 'FAILURE' },
          target: [ALEX, GROUP],
        }),
        fakeEvent({
          published: '2026-12-02T10:00:00.000Z',
          eventType: 'group.user_membership.add',
          actor: JORDAN,
          target: [ALEX, GROUP],
        }),
        fakeEvent({
          published: '2026-12-01T10:00:00.000Z',
          eventType: 'user.account.lock',
          actor: ALEX,
        }),
      ],
      { viewpoint: 'user', subjectId: ALEX.id },
    );
    const [groups, apps, account] = aboutLanes(items, accessChanges(items), NO_RULES);
    expect(groups.marks.map((mark) => [mark.kind, mark.tone])).toEqual([
      ['change', 'accent'],
      ['tick', 'danger'],
    ]);
    expect(groups.marks[1].label).toMatch(/did not succeed$/);
    expect(apps.marks).toEqual([]);
    expect(account.marks.map((mark) => mark.kind)).toEqual(['tick']);
    // Each mark is named by the event it was drawn from.
    expect(groups.marks.map((mark) => [mark.key, mark.itemIds])).toEqual([
      [items[1].id, [items[1].id]],
      [items[0].id, [items[0].id]],
    ]);
    expect(account.marks[0].itemIds).toEqual([items[2].id]);
  });

  it('draws a denied membership change as a tick, as it draws a failed one', () => {
    const items = toActivityItems(
      [
        fakeEvent({
          published: '2026-12-03T10:00:00.000Z',
          eventType: 'group.user_membership.add',
          actor: JORDAN,
          outcome: { result: 'DENY' },
          target: [ALEX, GROUP],
        }),
        fakeEvent({
          published: '2026-12-01T10:00:00.000Z',
          eventType: 'user.account.update_password',
          actor: ALEX,
          outcome: { result: 'DENY' },
          target: [ALEX],
        }),
      ],
      { viewpoint: 'user', subjectId: ALEX.id },
    );
    const [groups, , account] = aboutLanes(items, accessChanges(items), NO_RULES);
    expect(groups.marks.map((mark) => [mark.kind, mark.tone])).toEqual([['tick', 'danger']]);
    expect(account.marks.map((mark) => mark.kind)).toEqual(['tick']);
  });
});
