/**
 * Unit tests for sign-in facts: the join, results and reasons, verdicts, the
 * apps opened and refused, and the per-app view.
 */
import { describe, it, expect } from 'vitest';
import { toAppAccess, toSignIns } from './signIns';
import { joinSessions } from './sessionJoin';
import { ALEX, browserSignIn, fakeEvent, LISBON_EDGE, SLACK_APP } from './digest.fixtures';

const NETSUITE = { id: '0oaFAKEnetsuite', type: 'AppInstance', alternateId: 'NetSuite' };

describe('joinSessions', () => {
  it('joins events through any shared key, transitively', () => {
    const a = fakeEvent({
      published: '3',
      eventType: 'x',
      authenticationContext: { externalSessionId: 'idxA', rootSessionId: 'root1' },
    });
    const b = fakeEvent({
      published: '2',
      eventType: 'x',
      authenticationContext: { externalSessionId: 'idxB', rootSessionId: 'root1' },
      transaction: { id: 'tx9' },
    });
    const c = fakeEvent({ published: '1', eventType: 'x', transaction: { id: 'tx9' } });
    const lone = fakeEvent({ published: '0', eventType: 'x' });
    expect(joinSessions([a, b, c, lone]).map((group) => group.length)).toEqual([3, 1]);
  });
});

describe('toSignIns', () => {
  it('states a sign-in with the apps opened in it, verified with what', () => {
    const events = browserSignIn('2026-12-03T15:42:00.000Z', {
      apps: [
        { app: SLACK_APP, at: '2026-12-03T15:44:00.000Z' },
        { app: SLACK_APP, at: '2026-12-03T15:50:00.000Z' },
      ],
    });
    events.push(
      fakeEvent({
        published: '2026-12-03T15:42:00.000Z',
        eventType: 'user.authentication.auth_via_mfa',
        outcome: { result: 'SUCCESS' },
        actor: ALEX,
        authenticationContext: events[0].authenticationContext,
        target: [{ type: 'AuthenticatorEnrollment', displayName: 'Okta Verify' }],
      }),
    );
    const [signIn] = toSignIns(events.sort((x, y) => y.published.localeCompare(x.published)));
    expect(signIn).toMatchObject({
      result: 'succeeded',
      started: '2026-12-03T15:42:00.000Z',
      verifiedWith: ['Okta Verify'],
      place: 'Denver, United States',
      device: 'Mac OS X · Chrome',
      attention: [],
    });
    expect(signIn.apps).toEqual([
      { app: { id: '0oaFAKEslack', label: 'Slack' }, opens: 2, last: '2026-12-03T15:50:00.000Z' },
    ]);
  });

  it("keeps Okta's reason for a failed sign-in, which carries no session", () => {
    const [signIn] = toSignIns(
      browserSignIn('2026-12-03T09:14:00.000Z', { failed: 'INVALID_CREDENTIALS' }),
    );
    expect(signIn).toMatchObject({ result: 'failed', reason: 'INVALID_CREDENTIALS' });
    expect(signIn.attention).toEqual(['failed']);
  });

  it("raises Okta's own verdicts and ThreatInsight, and says when Okta couldn't tell", () => {
    const [signIn] = toSignIns(
      browserSignIn('2026-12-02T21:03:00.000Z', {
        client: LISBON_EDGE,
        behaviors: '{New Device=POSITIVE, New Geo-Location=POSITIVE, New IP=UNKNOWN}',
        risk: '{level=HIGH}',
        threatSuspected: 'true',
      }),
    );
    expect(signIn.attention).toEqual(['threat', 'risk-high', 'new-device', 'new-place']);
    expect(signIn.verdicts?.ip).toBe('unknown');
    expect(signIn.place).toBe('Lisbon, Portugal');
  });

  it('states a refused app on its own, and a rejected push as a failure', () => {
    const denied = fakeEvent({
      published: '2026-11-30T13:12:00.000Z',
      eventType: 'app.generic.unauth_app_access_attempt',
      outcome: { result: 'FAILURE' },
      actor: ALEX,
      transaction: { id: 'txFAKE-deny' },
      target: [NETSUITE],
    });
    const push = fakeEvent({
      published: '2026-12-01T08:50:00.000Z',
      eventType: 'user.mfa.okta_verify.deny_push',
      actor: ALEX,
      transaction: { id: 'txFAKE-push' },
    });
    const [pushIn, deniedIn] = toSignIns([push, denied]);
    expect(pushIn).toMatchObject({ result: 'failed', pushRejected: true });
    expect(pushIn.attention).toEqual(['failed', 'push-rejected']);
    expect(deniedIn.result).toBe('denied');
    expect(deniedIn.denials).toEqual([
      {
        app: { id: '0oaFAKEnetsuite', label: 'NetSuite' },
        how: 'unassigned',
        at: denied.published,
      },
    ]);
  });

  it('says apps were opened in a sign-in it did not read, rather than inventing one', () => {
    const [, open] = browserSignIn('2026-12-03T15:42:00.000Z', {
      apps: [{ app: SLACK_APP, at: '2026-12-03T15:44:00.000Z' }],
    });
    const [signIn] = toSignIns([open]);
    expect(signIn).toMatchObject({ result: 'continued', started: null });
  });
});

describe('toAppAccess', () => {
  it('turns sign-ins into one line per app, most recently active first', () => {
    const later = browserSignIn('2026-12-03T15:42:00.000Z', {
      apps: [{ app: SLACK_APP, at: '2026-12-03T15:44:00.000Z' }],
    });
    const earlier = browserSignIn('2026-12-01T08:51:00.000Z', {
      apps: [{ app: SLACK_APP, at: '2026-12-01T08:52:00.000Z' }],
    });
    const denied = fakeEvent({
      published: '2026-12-02T10:00:00.000Z',
      eventType: 'policy.evaluate_sign_on',
      outcome: { result: 'DENY' },
      actor: ALEX,
      target: [NETSUITE],
    });
    const signIns = toSignIns(
      [...later, denied, ...earlier].sort((x, y) => y.published.localeCompare(x.published)),
    );
    const access = toAppAccess(signIns);
    expect(access.map((line) => [line.app.label, line.opens, line.signIns])).toEqual([
      ['Slack', 2, 2],
      ['NetSuite', 0, 0],
    ]);
    expect(access[0].lastOpened).toBe('2026-12-03T15:44:00.000Z');
    expect(access[1]).toMatchObject({ lastOpened: null, lastDenied: { how: 'policy' } });
  });
});

describe('toSignIns with a denied start', () => {
  it('states a session start that was denied as a failed sign-in', () => {
    const [start] = browserSignIn('2026-12-03T15:42:00.000Z', { failed: 'INVALID_CREDENTIALS' });
    const denied = fakeEvent({ ...start, outcome: { result: 'DENY', reason: 'POLICY' } });
    const [signIn] = toSignIns([denied]);
    expect(signIn.result).toBe('failed');
  });
});
