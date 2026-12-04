/**
 * Unit tests for background clients: a desktop agent's five-event checks fold to
 * one line, and a check breaks out only when it differs.
 */
import { describe, it, expect } from 'vitest';
import { splitBackground, toBackgroundChecks, toBackgroundClients } from './background';
import { browserSignIn, MAC_AGENT, passportCheck } from './digest.fixtures';

const checksAt = (times: string[], options = {}) =>
  times.flatMap((at) => passportCheck(at, options));

describe('background clients', () => {
  it('separates token-endpoint events from a browser sign-in', () => {
    const events = [
      ...passportCheck('2026-12-03T15:55:00.000Z'),
      ...browserSignIn('2026-12-03T15:42:00.000Z'),
    ];
    const { background, interactive } = splitBackground(events);
    expect(background).toHaveLength(5);
    expect(interactive.map((event) => event.eventType)).toEqual(['user.session.start']);
  });

  it('folds three five-event checks into one line, named by the app label', () => {
    const events = checksAt([
      '2026-12-03T15:55:00.000Z',
      '2026-12-03T15:50:00.000Z',
      '2026-12-03T15:45:00.000Z',
    ]);
    const clients = toBackgroundClients(toBackgroundChecks(events));
    expect(clients).toHaveLength(1);
    expect(clients[0]).toMatchObject({
      label: 'Kandji Passport',
      product: 'Iru Daemon',
      checks: 3,
      failures: 0,
      first: '2026-12-03T15:45:00.000Z',
      last: '2026-12-03T15:55:00.000Z',
      usual: { ip: '203.0.113.24', place: 'Denver, United States', device: 'Mac OS X' },
      exceptions: [],
    });
  });

  it('breaks out a check from another IP and place', () => {
    const away = { ...MAC_AGENT, ip: '198.51.100.7', city: 'Boulder' };
    const events = [
      ...checksAt(['2026-12-03T15:55:00.000Z', '2026-12-03T15:50:00.000Z']),
      ...passportCheck('2026-11-28T11:00:00.000Z', { client: away }),
    ];
    const [client] = toBackgroundClients(toBackgroundChecks(events));
    expect(client.exceptions.map((exception) => [exception.check.at, exception.why])).toEqual([
      ['2026-11-28T11:00:00.000Z', ['ip', 'place']],
    ]);
  });

  it('files a refused password, which names no app, under the client that shares its user agent', () => {
    const events = [
      ...checksAt(['2026-12-03T15:55:00.000Z']),
      ...passportCheck('2026-12-03T08:01:00.000Z', { failed: true }),
    ];
    const clients = toBackgroundClients(toBackgroundChecks(events));
    expect(clients).toHaveLength(1);
    expect(clients[0].failures).toBe(1);
    expect(clients[0].exceptions[0]).toMatchObject({
      why: ['failed'],
      check: { app: null, reason: 'INVALID_CREDENTIALS' },
    });
  });

  it('names a client only by its user agent when no check names an app', () => {
    const [client] = toBackgroundClients(
      toBackgroundChecks(passportCheck('2026-12-03T08:01:00.000Z', { failed: true })),
    );
    expect(client).toMatchObject({ label: 'Iru Daemon', app: null, key: 'product:Iru Daemon' });
  });

  it('breaks out a policy that answered other than ALLOW', () => {
    const events = [
      ...checksAt(['2026-12-03T15:55:00.000Z']),
      ...passportCheck('2026-12-03T15:50:00.000Z', { policy: 'DENY' }),
    ];
    const [client] = toBackgroundClients(toBackgroundChecks(events));
    expect(client.exceptions.map((exception) => exception.why)).toEqual([['policy']]);
  });
});
