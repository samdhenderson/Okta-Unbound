/**
 * Unit tests for the org's sign-in trouble: people, not events; what two or
 * more share; and people per slot.
 */
import { describe, it, expect } from 'vitest';
import { peoplePerSlot, sharedTraits, toTrouble } from './trouble';
import { ALEX, fakeEvent, JORDAN } from './digest.fixtures';

const SAM = { id: '00uFAKEsam', type: 'User', displayName: 'Sam Okafor' };
const OFFICE = {
  ipAddress: '203.0.113.9',
  userAgent: { os: 'Windows 11', browser: 'CHROMIUM_EDGE' },
};

const refused = (
  published: string,
  actor: object,
  eventType = 'user.session.start',
  reason = 'INVALID_CREDENTIALS',
) =>
  fakeEvent({
    published,
    eventType,
    actor,
    outcome: { result: 'FAILURE', reason },
    client: OFFICE,
  });

const events = [
  refused('2026-12-03T09:05:00.000Z', ALEX),
  refused('2026-12-03T09:06:00.000Z', ALEX),
  refused('2026-12-03T09:10:00.000Z', SAM),
  refused('2026-12-03T11:00:00.000Z', JORDAN, 'user.authentication.auth_via_mfa', 'INVALID_OTP'),
  fakeEvent({
    published: '2026-12-03T08:30:00.000Z',
    eventType: 'user.account.update_password',
    actor: ALEX,
    outcome: { result: 'SUCCESS' },
  }),
  fakeEvent({
    published: '2026-12-03T06:00:00.000Z',
    eventType: 'user.account.update_password',
    actor: SAM,
    outcome: { result: 'SUCCESS' },
  }),
  fakeEvent({ published: '2026-12-03T09:20:00.000Z', eventType: 'user.account.lock', actor: ALEX }),
  fakeEvent({
    published: '2026-12-03T09:30:00.000Z',
    eventType: 'user.session.start',
    actor: SAM,
    outcome: { result: 'SUCCESS' },
  }),
];
const people = toTrouble(events);

describe('trouble', () => {
  it('folds refusals and lockouts by person, and ignores successes', () => {
    expect(people.map((p) => [p.person.name, p.events.length])).toEqual([
      ['Jordan Lee', 1],
      ['Alex Rivera', 3],
      ['Sam Okafor', 1],
    ]);
  });

  it('notes a password change only in the hour before the first refusal', () => {
    const changed = Object.fromEntries(people.map((p) => [p.person.name, p.changedPasswordBefore]));
    expect(changed).toEqual({ 'Jordan Lee': false, 'Alex Rivera': true, 'Sam Okafor': false });
  });

  it('states what two or more people share, counting people not events', () => {
    const traits = sharedTraits(people);
    expect(traits.map((t) => [t.kind, t.value, t.people.length])).toEqual([
      ['ip', '203.0.113.9', 3],
      ['device', 'Windows 11 · Edge', 3],
      ['reason', 'INVALID_CREDENTIALS', 2],
    ]);
  });

  it('counts a person once per slot', () => {
    const slots = peoplePerSlot(people, 15 * 60_000);
    expect(slots['sign-in'].map((slot) => slot.people.length)).toEqual([2]);
    expect(slots.lockout.map((slot) => slot.people.length)).toEqual([1]);
    expect(slots.mfa.map((slot) => slot.people.length)).toEqual([1]);
  });
});
