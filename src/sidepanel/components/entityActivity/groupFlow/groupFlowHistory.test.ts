/**
 * Unit tests for the group picture's history lists: a day's moves as one row
 * per cause (a rule or a person opens, a class of actor does not), a day the
 * read does not reach said so, and each person in and out as one row.
 */
import { describe, it, expect } from 'vitest';
import { toActivityItems } from '../../../activity/activityItems';
import { fakeEvent, JORDAN } from '../../../activity/digest/digest.fixtures';
import { groupFlow, inAndOut } from '../../../activity/digest/groupFlow';
import { instrumentWhen } from '../../../activity/instrument';
import { dayMoves, inAndOutRow } from './groupFlowHistory';

const GROUP = { id: '00gFAKEfinance', type: 'UserGroup', displayName: 'Finance – AP' };
const SYSTEM = { id: '0oaFAKEsystem', type: 'SystemPrincipal', displayName: 'Okta System' };
const BY_RULE = { debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKEfinance' } } };
const person = (n: number) => ({ id: `00uFAKE${n}`, type: 'User', displayName: `Person ${n}` });
const UNNAMED = { id: '00uFAKEunnamed', type: 'User' };
const WINDOW = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const RULES = new Map([['0prFAKEfinance', 'Finance Dept']]);

const move = (published: string, verb: 'add' | 'remove', who: object, extra: object = BY_RULE) =>
  fakeEvent({
    published,
    eventType: `group.user_membership.${verb}`,
    actor: SYSTEM,
    target: [who, GROUP],
    ...extra,
  });

const items = toActivityItems(
  [
    move('2026-12-03T12:00:00.000Z', 'remove', UNNAMED),
    move('2026-12-03T11:00:00.000Z', 'add', person(1)),
    move('2026-12-03T10:30:00.000Z', 'add', person(2)),
    move('2026-12-03T10:00:00.000Z', 'add', person(3), { actor: JORDAN }),
    move('2026-12-03T09:00:00.000Z', 'add', person(4), { debugContext: {} }),
    move('2026-12-02T10:00:00.000Z', 'add', UNNAMED),
    move('2026-12-01T10:00:00.000Z', 'remove', UNNAMED, { actor: JORDAN }),
  ],
  { viewpoint: 'group', subjectId: GROUP.id },
);
const flow = groupFlow(items, GROUP.id);
const DEC_3 = Date.parse('2026-12-03T13:00:00.000Z');

describe('dayMoves', () => {
  it('lists the day by cause, most moves first: a rule and a person open, Okta does not', () => {
    const day = dayMoves(flow, WINDOW, DEC_3, Date.parse(WINDOW.since), RULES);
    expect(day.rows.map((row) => [row.name, row.type, row.detail])).toEqual([
      ['Finance Dept', 'rule', '2 added, 1 removed'],
      ['Jordan Lee', 'user', '1 added'],
      ['Okta', null, '1 added'],
    ]);
    expect(day.summary).toBe('5 moves by 3 causes.');
  });

  it('names a rule the snapshot does not hold by id, its name stated as not loaded', () => {
    const [rule] = dayMoves(flow, WINDOW, DEC_3, Date.parse(WINDOW.since), new Map()).rows;
    expect(rule).toMatchObject({ id: '0prFAKEfinance', name: null, type: 'rule' });
    expect(rule.unnamed?.label).toBe('Rule name not loaded');
  });

  it('says what of the day was not read, and never that no one moved', () => {
    const readFrom = Date.parse('2026-12-03T10:15:00.000Z');
    const day = dayMoves(flow, WINDOW, Date.parse('2026-11-28T10:00:00.000Z'), readFrom, RULES);
    expect(day.rows).toEqual([]);
    expect(day.summary).toBe(
      `No one was moved in or out in what was read. Changes before ${instrumentWhen(readFrom)} were not read.`,
    );
  });
});

describe('inAndOutRow', () => {
  it('states each way and the last move, and leaves an unnamed person nameless', () => {
    const [row] = inAndOut(flow).map((found) => inAndOutRow(found, RULES));
    expect(row).toMatchObject({ id: UNNAMED.id, name: null, bucket: 'in-and-out' });
    expect(row.detail).toBe(
      `Added once, removed 2 times; last removed ${instrumentWhen(Date.parse('2026-12-03T12:00:00.000Z'))} by rule “Finance Dept”; moved by 2 different causes`,
    );
  });
});
