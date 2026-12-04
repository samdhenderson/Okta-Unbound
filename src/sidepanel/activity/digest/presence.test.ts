/**
 * Unit tests for device presence and "two places": stretches break on a gap or
 * a move, and the alert fires only across different places minutes apart.
 */
import { describe, it, expect } from 'vitest';
import { toBackgroundChecks, toBackgroundClients } from './background';
import { mergeRanges, presenceAt, toPresence, twoPlaces } from './presence';
import { signInLanes, signInLabel } from './signInLanes';
import { toSignIns } from './signIns';
import {
  browserSignIn,
  LISBON_EDGE,
  MAC_AGENT,
  MAC_CHROME,
  passportCheck,
} from './digest.fixtures';

const BOULDER = { ...MAC_AGENT, ip: '198.51.100.7', city: 'Boulder' };
const every5 = (from: string, count: number, client = MAC_AGENT) =>
  Array.from({ length: count }, (_, i) =>
    passportCheck(new Date(Date.parse(from) - i * 5 * 60_000).toISOString(), { client }),
  ).flat();
const WEEK = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const clientsOf = (events: ReturnType<typeof passportCheck>) =>
  toBackgroundClients(toBackgroundChecks(events));

describe('toPresence', () => {
  it('folds five-minute checks into stretches, broken by a silence or a move', () => {
    const [client] = clientsOf([
      ...every5('2026-12-03T10:00:00.000Z', 4), // 09:45–10:00, Denver
      ...every5('2026-12-03T09:20:00.000Z', 2, BOULDER), // 09:15–09:20, Boulder
      ...every5('2026-12-03T08:30:00.000Z', 3), // 08:20–08:30, Denver; 45 minutes quiet after
    ]);
    const stretches = toPresence(client);
    expect(
      stretches.map((s) => [
        new Date(s.from).toISOString().slice(11, 16),
        s.checks,
        s.place,
        s.elsewhere,
      ]),
    ).toEqual([
      ['08:20', 3, 'Denver, United States', false],
      ['09:15', 2, 'Boulder, United States', true],
      ['09:45', 4, 'Denver, United States', false],
    ]);
    const quiet = presenceAt(stretches, Date.parse('2026-12-03T08:50:00.000Z'), [
      { from: Date.parse('2026-12-03T00:00:00.000Z'), to: Date.parse('2026-12-03T23:59:59.999Z') },
    ]);
    expect(quiet.kind).toBe('quiet');
    expect(quiet.kind === 'quiet' && quiet.after?.checks).toBe(3);
  });
});

describe('presenceAt', () => {
  it('states quiet only inside what was read, never across a day that was not', () => {
    const [client] = clientsOf([
      ...every5('2026-12-03T08:00:00.000Z', 2), // 3 Dec 07:55–08:00
      ...every5('2026-12-01T18:00:00.000Z', 2), // 1 Dec 17:55–18:00
    ]);
    const day = (d: string) => ({
      from: Date.parse(`${d}T00:00:00.000Z`),
      to: Date.parse(`${d}T23:59:59.999Z`),
    });
    const at = Date.parse('2026-12-03T05:00:00.000Z');
    const read = presenceAt(toPresence(client), at, [day('2026-12-01'), day('2026-12-03')]);
    expect(read).toMatchObject({ kind: 'quiet', after: null, range: day('2026-12-03') });
    expect(read.kind === 'quiet' && read.before?.checks).toBe(2);
    // 2 Dec was not read: nothing is said about it.
    expect(
      presenceAt(toPresence(client), Date.parse('2026-12-02T12:00:00.000Z'), [
        day('2026-12-01'),
        day('2026-12-03'),
      ]),
    ).toEqual({ kind: 'not-read' });
  });

  it('treats days read back to back as one stretch of reading', () => {
    expect(
      mergeRanges([
        { from: 10, to: 19 },
        { from: 0, to: 9 },
        { from: 30, to: 40 },
      ]),
    ).toEqual([
      { from: 0, to: 19 },
      { from: 30, to: 40 },
    ]);
  });
});

describe('twoPlaces', () => {
  const checks = every5('2026-12-02T21:10:00.000Z', 6); // 20:45–21:10, Denver

  it('fires when Okta placed a sign-in elsewhere within minutes of a check', () => {
    const signIns = toSignIns(browserSignIn('2026-12-02T21:03:00.000Z', { client: LISBON_EDGE }));
    const [alert] = twoPlaces(signIns, clientsOf(checks));
    expect(alert).toMatchObject({ minutes: 2, check: { place: 'Denver, United States' } });
    expect(alert.signIn.place).toBe('Lisbon, Portugal');
  });

  it('says a sub-minute gap and names the odd place on the lane', () => {
    const away = { ...MAC_AGENT, ip: '198.51.100.7', city: 'Boulder' };
    const [client] = clientsOf([
      ...checks,
      ...passportCheck('2026-12-02T20:00:00.000Z', { client: away }),
    ]);
    const lane = signInLanes([], [client], WEEK, [])[0];
    expect(lane.marks.map((mark) => mark.label)).toContain(
      'Checking in from Boulder, United States · 198.51.100.7 · 1 check · not its most common place',
    );
    expect(lane.unread).toEqual([{ from: Date.parse(WEEK.since), to: Date.parse(WEEK.until) }]);
  });

  it('stays quiet for the same place, and for a sign-in long after the last check', () => {
    const same = toSignIns(browserSignIn('2026-12-02T21:03:00.000Z', { client: MAC_CHROME }));
    expect(twoPlaces(same, clientsOf(checks))).toEqual([]);
    const later = toSignIns(browserSignIn('2026-12-02T23:00:00.000Z', { client: LISBON_EDGE }));
    expect(twoPlaces(later, clientsOf(checks))).toEqual([]);
  });
});

describe('signInLanes', () => {
  it('draws each client, then each device, and says every mark in words', () => {
    const signIns = toSignIns([
      ...browserSignIn('2026-12-03T09:14:00.000Z', { failed: 'INVALID_CREDENTIALS' }),
      ...browserSignIn('2026-12-02T21:03:00.000Z', {
        client: LISBON_EDGE,
        behaviors: '{New Device=POSITIVE}',
      }),
    ]);
    const lanes = signInLanes(signIns, clientsOf(every5('2026-12-03T10:00:00.000Z', 2)), WEEK, [
      { from: Date.parse(WEEK.since), to: Date.parse(WEEK.until) },
    ]);
    expect(lanes.map((lane) => lane.label)).toEqual([
      'Kandji Passport checks',
      'Mac OS X · Chrome',
      'Windows 11 · Edge',
    ]);
    expect(lanes[0].marks[0].label).toBe(
      'Checking in from Denver, United States · 203.0.113.24 · 2 checks',
    );
    expect(lanes[1].marks[0]).toMatchObject({ kind: 'tick', tone: 'danger' });
    expect(signInLabel(signIns[0])).toMatch(/^Sign-in failed · INVALID_CREDENTIALS/);
    expect(lanes[2].marks[0]).toMatchObject({ kind: 'point', strong: true });
    expect(lanes[2].marks[0].label).toBe('Signed in · Lisbon, Portugal · 192.0.2.77 · new device');
  });
});
