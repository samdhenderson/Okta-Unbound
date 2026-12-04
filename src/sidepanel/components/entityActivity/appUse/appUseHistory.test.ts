/**
 * Unit tests for an app's "has vs uses" lists: who is assigned and not seen,
 * stated against the stretch read; who opened it or was refused while not
 * assigned; and a person or username nobody sent left nameless, never an id.
 */
import { describe, it, expect } from 'vitest';
import { toAppUse, type Assignee } from '../../../activity/digest/appUse';
import { ALEX, fakeEvent, JORDAN, SLACK_APP } from '../../../activity/digest/digest.fixtures';
import { instrumentWhen } from '../../../activity/instrument';
import { appUseLists, signInsStretch } from './appUseHistory';
import type { SignInsRead } from './useAppUse';

const SAM = { id: '00uFAKEsam', type: 'User', displayName: 'Sam Okafor' };
const RIO = { id: '00uFAKErio', type: 'User' };
const SINCE = Date.parse('2026-11-27T00:00:00.000Z');

const sso = (published: string, actor: object, result = 'SUCCESS', reason?: string) =>
  fakeEvent({
    published,
    eventType: 'user.authentication.sso',
    actor,
    outcome: { result, ...(reason ? { reason } : {}) },
    target: [SLACK_APP],
  });

const events = [
  sso('2026-12-03T10:00:00.000Z', ALEX),
  sso('2026-12-03T10:02:00.000Z', SAM),
  sso('2026-12-02T09:00:00.000Z', RIO, 'FAILURE', 'User not assigned to app'),
];
const read = (complete: boolean): SignInsRead => ({
  uses: toAppUse(events),
  events,
  from: SINCE,
  complete,
});
const ASSIGNEES: Assignee[] = [
  { id: ALEX.id, name: 'alex.rivera@example.com', scope: 'USER' },
  { id: JORDAN.id, name: 'jordan.lee@example.com', scope: 'GROUP' },
  { id: '00uFAKEkai', name: null, scope: null },
];

describe('appUseLists', () => {
  it('sets who has it against who used it, each list a person per row', () => {
    const lists = appUseLists(read(true), ASSIGNEES);
    expect(lists.map((list) => list.heading)).toEqual([
      `Assigned, not seen opening it since ${instrumentWhen(SINCE)}`,
      'Opened it, not assigned today',
      'Refused, not assigned today',
    ]);
    const [notSeen, opened, refused] = lists;
    expect(notSeen.rows.map((row) => [row.id, row.name, row.detail])).toEqual([
      [JORDAN.id, 'jordan.lee@example.com', 'Assigned through a group'],
      ['00uFAKEkai', null, 'Assigned'],
    ]);
    expect(notSeen.rows[1].unnamed?.label).toBe('Username not sent');
    expect(notSeen.summary).toBe('2 of 3 people assigned today.');
    expect(opened.rows.map((row) => row.name)).toEqual(['Sam Okafor']);
    expect(opened.rows[0].detail).toMatch(/^Opened it once, last /);
    // Rio's event named no one: no name, never the id in its place.
    expect(refused.rows.map((row) => [row.id, row.name])).toEqual([[RIO.id, null]]);
    expect(refused.rows[0].detail).toMatch(/^Refused once, last .+: User not assigned to app$/);
  });

  it('says why the not-seen list is empty, and leaves the other two out when empty', () => {
    const onlyAlex = appUseLists(
      { ...read(true), uses: toAppUse([events[0]]), events: [events[0]] },
      [ASSIGNEES[0]],
    );
    expect(onlyAlex).toHaveLength(1);
    expect(onlyAlex[0].rows).toEqual([]);
    expect(onlyAlex[0].empty).toBe('Everyone assigned today was seen opening it.');
    expect(appUseLists(read(true), [])[0].empty).toBe('No one is assigned it today.');
  });

  it('states a stretch one page did not finish as how far back it reached', () => {
    expect(signInsStretch(read(false))).toMatch(/^back to .+, the newest [\d,]+ sign-ins$/);
  });
});
