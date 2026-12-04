/**
 * Unit tests for the refined reads: what each view leaves out at the source,
 * the plain fallback, and the probe queries' filters and id guards.
 */
import { describe, it, expect } from 'vitest';
import { activityFilter, isSafeIp, isSafeScope } from './activityScope';
import { ACTIVITY_KINDS, activityKindOf } from './activitySentences';
import {
  activityReadAttempts,
  activityReadPlan,
  appSignInsQuery,
  kindClause,
  backgroundChecksQuery,
  lastFailedSignInQuery,
} from './activityReadPlan';

const U = '00uFAKE1';
const WINDOW = { since: '2026-11-26T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };

describe('activityReadPlan', () => {
  it('reads plain when no refinement is asked for', () => {
    const scope = { by: 'group', id: '00gFAKE1' } as const;
    expect(activityReadPlan(scope, null)).toEqual({
      filter: activityFilter(scope),
      refined: false,
      usesRequestUri: false,
      category: null,
    });
  });

  it('leaves token-endpoint sign-ins and policy ALLOWs out of Sign-ins', () => {
    const plan = activityReadPlan({ by: 'user-signins', id: U }, { requestUri: true });
    expect(plan).toEqual({
      filter:
        `actor.id eq "${U}" and (eventType sw "user.session." or eventType eq "user.account.lock" or ` +
        'eventType eq "user.mfa.okta_verify.deny_push" or ' +
        'eventType eq "application.policy.sign_on.deny_access" or ' +
        'eventType eq "app.generic.unauth_app_access_attempt" or ' +
        '(eventType eq "policy.evaluate_sign_on" and outcome.result eq "DENY") or ' +
        '(eventType sw "user.authentication." and debugContext.debugData.requestUri ne "/oauth2/v1/token"))',
      refined: true,
      usesRequestUri: true,
      category: null,
    });
  });

  it('drops only the requestUri clause for an org that refused it', () => {
    const plan = activityReadPlan({ by: 'user-signins', id: U }, { requestUri: false });
    expect(plan?.usesRequestUri).toBe(false);
    expect(plan?.filter).not.toContain('requestUri');
    expect(plan?.filter).toContain('or eventType sw "user.authentication.")');
  });

  it("leaves a person's own sign-ins out of what they did", () => {
    const plan = activityReadPlan({ by: 'user-doneby', id: U }, { requestUri: true });
    expect(
      plan?.filter.startsWith(`actor.id eq "${U}" and eventType ne "user.session.start"`),
    ).toBe(true);
    expect(plan?.filter).toContain('eventType ne "user.authentication.sso"');
    expect(plan?.filter).toContain('eventType ne "policy.evaluate_sign_on"');
  });

  it("leaves a group's rule bookkeeping out, keeping its adds and removes", () => {
    const plan = activityReadPlan({ by: 'group', id: '00gFAKE1' }, { requestUri: true });
    expect(plan?.filter).toBe(
      'target.id eq "00gFAKE1" and eventType ne "group.user_membership.rule.evaluation" and ' +
        'eventType ne "group.user_membership.rule.trigger"',
    );
  });

  it("keeps an app's failed pushes while leaving routine ones out", () => {
    const plan = activityReadPlan({ by: 'app', id: '0oaFAKE1' }, { requestUri: true });
    expect(plan?.filter).toContain(
      '(eventType ne "application.provision.user.push_profile" or outcome.result ne "SUCCESS")',
    );
    expect(plan?.filter).not.toMatch(/target\.[a-zA-Z]+ ne/);
  });

  it('leaves investigations and changes to a person unfiltered', () => {
    for (const scope of [
      { by: 'transaction', id: 'txFAKE-1' },
      { by: 'session', id: 'idxFAKE1' },
      { by: 'actor', id: U },
      { by: 'user-about', id: U },
      { by: 'ip', id: '198.51.100.50' },
    ] as const) {
      expect(activityReadPlan(scope, { requestUri: true })?.refined).toBe(false);
    }
  });

  it('refuses an unsafe id either way', () => {
    expect(
      activityReadPlan({ by: 'user-signins', id: 'x" or 1' }, { requestUri: true }),
    ).toBeNull();
    expect(activityReadPlan({ by: 'ip', id: '1.2.3.4" or' }, null)).toBeNull();
  });
});

describe('IP scope', () => {
  it('accepts IPv4 and IPv6 and nothing that could close a literal', () => {
    expect(isSafeIp('198.51.100.50')).toBe(true);
    expect(isSafeIp('2001:db8::1')).toBe(true);
    expect(isSafeIp('198.51.100.50"')).toBe(false);
    expect(isSafeIp('localhost')).toBe(false);
    expect(isSafeScope({ by: 'ip', id: '203.0.113.7' })).toBe(true);
    expect(activityFilter({ by: 'ip', id: '203.0.113.7' })).toBe(
      'client.ipAddress eq "203.0.113.7"',
    );
  });
});

describe('probe queries', () => {
  it('asks for one event per working check and every event of a failed one, a day at a time', () => {
    expect(backgroundChecksQuery(U, WINDOW)).toEqual({
      key: 'background-checks',
      reason: 'Read background sign-ins',
      filter:
        `actor.id eq "${U}" and debugContext.debugData.requestUri eq "/oauth2/v1/token" and ` +
        `(eventType eq "user.authentication.sso" or outcome.result eq "FAILURE")`,
      window: WINDOW,
      limit: 300,
    });
  });

  it('asks for the latest failed sign-in only', () => {
    expect(lastFailedSignInQuery(U, WINDOW)).toMatchObject({ limit: 1 });
  });

  it("asks for one page of an app's sign-ins", () => {
    expect(appSignInsQuery('0oaFAKEapp', WINDOW)).toEqual({
      key: 'app-sign-ins',
      reason: 'Read sign-ins to an app',
      filter: 'target.id eq "0oaFAKEapp" and eventType eq "user.authentication.sso"',
      window: WINDOW,
      limit: 1000,
    });
  });

  it('refuses an unsafe id', () => {
    expect(appSignInsQuery('0oa" or', WINDOW)).toBeNull();
    expect(backgroundChecksQuery('00u" or', WINDOW)).toBeNull();
    expect(lastFailedSignInQuery('00u" or', WINDOW)).toBeNull();
  });
});

describe('a category in the read', () => {
  /** Whether an event type matches a kind clause, read back from its `sw`/`eq` terms. */
  const matches = (clause: string, eventType: string) =>
    [...clause.matchAll(/eventType (sw|eq) "([^"]+)"/g)].some(([, op, value]) =>
      op === 'sw' ? eventType.startsWith(value) : eventType === value,
    );
  const TYPES = [
    'group.user_membership.add',
    'group.user_membership.rule.trigger',
    'application.user_membership.add',
    'group.application_assignment.add',
    'application.lifecycle.create',
    'application.lifecycle.update',
    'application.policy.sign_on.deny_access',
    'application.provision.user.push',
    'user.lifecycle.suspend',
    'group.lifecycle.create',
    'user.account.lock',
    'user.mfa.factor.activate',
    'user.session.start',
    'user.authentication.sso',
    'group.rule.create',
    'group.profile.update',
    'policy.evaluate_sign_on',
    'system.api_token.create',
  ];

  it('asks for every event type the panel files under the kind', () => {
    for (const kind of ACTIVITY_KINDS) {
      const clause = kindClause(kind);
      if (clause === null) continue;
      for (const type of TYPES) {
        if (activityKindOf(type) === kind)
          expect(matches(clause, type), `${kind} ${type}`).toBe(true);
      }
    }
  });

  it('has no clause for Other, which is everything the rest is not', () => {
    expect(kindClause('other')).toBeNull();
  });

  it('tries the refined read with the kind, then without the clause, then plain, then without the kind', () => {
    const scope = { by: 'user-signins', id: U } as const;
    const rungs = activityReadAttempts(scope, { requestUri: true }, 'account');
    expect(rungs.map((rung) => rung.step)).toEqual([
      'first',
      'without-request-uri',
      'plain',
      'plain-without-category',
    ]);
    expect(rungs.map((rung) => rung.category)).toEqual(['account', 'account', 'account', null]);
    expect(rungs[2].filter).toBe(`(${activityFilter(scope)}) and ${kindClause('account')}`);
    expect(rungs[3].filter).toBe(activityFilter(scope));
  });

  it('sends nothing twice: a plain scope with no kind is one rung', () => {
    const scope = { by: 'user-about', id: U } as const;
    expect(activityReadAttempts(scope, { requestUri: true }, null)).toHaveLength(1);
    expect(activityReadAttempts(scope, null, 'other').map((rung) => rung.category)).toEqual([null]);
  });

  it('refuses an unsafe id with no rung at all', () => {
    expect(activityReadAttempts({ by: 'app', id: '0oa" or x pr' }, null, 'access')).toEqual([]);
  });
});
