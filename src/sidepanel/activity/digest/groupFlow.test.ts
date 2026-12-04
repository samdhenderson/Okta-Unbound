/**
 * Unit tests for group flow: who was moved in and out, by what, and who went
 * in and out more than once.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../activityItems';
import { causeOf, groupFlow, inAndOut, tallyByCause } from './groupFlow';
import { ALEX, fakeEvent, JORDAN } from './digest.fixtures';

const GROUP = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };
const SAM = { id: '00uFAKEsam', type: 'User', displayName: 'Sam Okafor' };
const SYSTEM = { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' };
const BY_RULE = { debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKE' } } };

const move = (published: string, verb: 'add' | 'remove', who: object, extra: object = {}) =>
  fakeEvent({
    published,
    eventType: `group.user_membership.${verb}`,
    actor: SYSTEM,
    target: [who, GROUP],
    ...BY_RULE,
    ...extra,
  });

const items = toActivityItems(
  [
    move('2026-12-03T10:00:00.000Z', 'remove', ALEX),
    move('2026-12-02T10:00:00.000Z', 'add', ALEX),
    move('2026-12-01T10:00:00.000Z', 'remove', ALEX),
    move('2026-12-01T09:00:00.000Z', 'add', SAM, { actor: JORDAN, debugContext: {} }),
    move('2026-11-30T10:00:00.000Z', 'add', ALEX),
    move('2026-11-30T09:00:00.000Z', 'add', SAM, { outcome: { result: 'FAILURE' } }),
  ],
  { viewpoint: 'group', subjectId: GROUP.id },
);
const flow = groupFlow(items, GROUP.id);

describe('groupFlow', () => {
  it('keeps moves that landed, with their cause', () => {
    expect(flow.map((change) => [change.person.name, change.direction, change.cause])).toEqual([
      ['Alex Rivera', 'removed', 'rule'],
      ['Alex Rivera', 'added', 'rule'],
      ['Alex Rivera', 'removed', 'rule'],
      ['Sam Okafor', 'added', 'person'],
      ['Alex Rivera', 'added', 'rule'],
    ]);
    expect(causeOf(items[3]).causeKey).toBe(`actor:${JORDAN.id}`);
  });

  it('finds who went in and out, and not who only came in', () => {
    const found = inAndOut(flow);
    expect(found.map((p) => [p.person.name, p.added, p.removed, p.last.direction])).toEqual([
      ['Alex Rivera', 2, 2, 'removed'],
    ]);
  });

  it('tallies one stretch by cause', () => {
    const day = tallyByCause(
      flow,
      Date.parse('2026-12-01T00:00:00.000Z'),
      Date.parse('2026-12-02T00:00:00.000Z'),
    );
    expect(day.map((t) => [t.cause, t.added, t.removed])).toEqual([
      ['rule', 0, 1],
      ['person', 1, 0],
    ]);
  });
});
