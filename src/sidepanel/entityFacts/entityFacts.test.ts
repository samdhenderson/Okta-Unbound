/**
 * Tests for the one read behind Home's Pinned card: each kind's facts come from
 * one request of the entity itself, a 404 is the only answer that says the
 * entity is gone, a fact Okta did not report stays absent, and a stored id that
 * is not an id of its kind never reaches a request path.
 */
import { describe, expect, it, vi } from 'vitest';
import type { RequestResult } from '../../shared/scheduler/types';
import { EntityReadError, readEntityFacts, type EntityFactsApi } from './entityFacts';

const GROUP_ID = '00gFAKE0000000000001';
const USER_ID = '00uFAKE0000000000001';
const APP_ID = '0oaFAKE0000000000001';
const RULE_ID = '0prFAKE0000000000001';

const apiAnswering = (result: RequestResult | Error) => {
  const makeApiRequest = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  return { api: { makeApiRequest } as unknown as EntityFactsApi, makeApiRequest };
};

const ok = (data: unknown): RequestResult => ({ success: true, status: 200, data });

const user = (extra: Record<string, unknown> = {}) => ({
  id: USER_ID,
  status: 'ACTIVE',
  profile: {
    login: 'joe@example.com',
    email: 'joe@example.com',
    firstName: 'Joe',
    lastName: 'Park',
    department: 'Engineering',
  },
  ...extra,
});

describe('readEntityFacts', () => {
  it('reads a group with its exact member count, in one request', async () => {
    const { api, makeApiRequest } = apiAnswering(
      ok({
        id: GROUP_ID,
        type: 'OKTA_GROUP',
        lastMembershipUpdated: '2026-09-01T00:00:00.000Z',
        profile: { name: 'Engineering' },
        _embedded: { stats: { usersCount: 1284 } },
      }),
    );
    expect(await readEntityFacts(api, { kind: 'group', id: GROUP_ID })).toEqual({
      kind: 'found',
      facts: {
        kind: 'group',
        name: 'Engineering',
        type: 'OKTA_GROUP',
        memberCount: 1284,
        membershipChanged: '2026-09-01T00:00:00.000Z',
      },
    });
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
    expect(makeApiRequest).toHaveBeenCalledWith(
      `/api/v1/groups/${GROUP_ID}?expand=stats`,
      expect.objectContaining({ reason: expect.any(String) }),
    );
  });

  it('leaves a member count Okta did not embed absent, never zero', async () => {
    const { api } = apiAnswering(ok({ id: GROUP_ID, profile: { name: 'Engineering' } }));
    const lookup = await readEntityFacts(api, { kind: 'group', id: GROUP_ID });
    expect(
      lookup.kind === 'found' && lookup.facts.kind === 'group' && lookup.facts.memberCount,
    ).toBe(null);
  });

  it('tells a user who never signed in from one whose sign-in was not reported', async () => {
    const never = await readEntityFacts(apiAnswering(ok(user({ lastLogin: null }))).api, {
      kind: 'user',
      id: USER_ID,
    });
    const unreported = await readEntityFacts(apiAnswering(ok(user())).api, {
      kind: 'user',
      id: USER_ID,
    });
    const at = await readEntityFacts(
      apiAnswering(ok(user({ lastLogin: '2026-09-30T10:00:00.000Z' }))).api,
      { kind: 'user', id: USER_ID },
    );
    const lastSignIn = (lookup: typeof never) =>
      lookup.kind === 'found' && lookup.facts.kind === 'user' ? lookup.facts.lastSignIn : 'wrong';
    expect(lastSignIn(never)).toEqual({ kind: 'never' });
    expect(lastSignIn(unreported)).toBeNull();
    expect(lastSignIn(at)).toEqual({ kind: 'at', at: '2026-09-30T10:00:00.000Z' });
  });

  it('reads a user’s name, status and department', async () => {
    const { api } = apiAnswering(ok(user()));
    expect(await readEntityFacts(api, { kind: 'user', id: USER_ID })).toEqual({
      kind: 'found',
      facts: {
        kind: 'user',
        name: 'Joe Park',
        status: 'ACTIVE',
        department: 'Engineering',
        lastSignIn: null,
        textAttributes: {
          login: 'joe@example.com',
          email: 'joe@example.com',
          firstName: 'Joe',
          lastName: 'Park',
          department: 'Engineering',
        },
      },
    });
  });

  it('reads an app and a rule by id', async () => {
    const app = await readEntityFacts(
      apiAnswering(
        ok({ id: APP_ID, label: 'Salesforce', status: 'ACTIVE', signOnMode: 'SAML_2_0' }),
      ).api,
      { kind: 'app', id: APP_ID },
    );
    expect(app).toEqual({
      kind: 'found',
      facts: { kind: 'app', name: 'Salesforce', status: 'ACTIVE', signOnMode: 'SAML_2_0' },
    });

    const rule = await readEntityFacts(
      apiAnswering(
        ok({
          id: RULE_ID,
          name: 'Engineering by department',
          status: 'INACTIVE',
          actions: { assignUserToGroups: { groupIds: [GROUP_ID, '00gFAKE0000000000002'] } },
        }),
      ).api,
      { kind: 'rule', id: RULE_ID },
    );
    expect(rule).toEqual({
      kind: 'found',
      facts: {
        kind: 'rule',
        name: 'Engineering by department',
        status: 'INACTIVE',
        targetGroupCount: 2,
      },
    });
  });

  it('keeps a user’s text attributes, never a withheld field or a non-text value', async () => {
    const { api } = apiAnswering(
      ok(
        user({
          profile: { ...user().profile, costCenter: 'CC-1', employeeCount: 3, mobilePhone: '' },
        }),
      ),
    );
    const lookup = await readEntityFacts(api, { kind: 'user', id: USER_ID });
    const attributes =
      lookup.kind === 'found' && lookup.facts.kind === 'user' ? lookup.facts.textAttributes : {};
    expect(attributes.costCenter).toBe('CC-1');
    expect(attributes).not.toHaveProperty('employeeCount');
    expect(attributes).not.toHaveProperty('mobilePhone');
  });

  it('answers missing only on a 404', async () => {
    const { api } = apiAnswering({ success: false, status: 404 });
    expect(await readEntityFacts(api, { kind: 'app', id: APP_ID })).toEqual({ kind: 'missing' });
  });

  it.each([
    ['a 401', { success: false, status: 401 } as RequestResult, 'session-expired'],
    ['a 429', { success: false, status: 429 } as RequestResult, 'request-failed'],
    ['a transport failure', new Error('port closed'), 'request-failed'],
    ['a body that does not validate', ok({ id: USER_ID, status: 'ACTIVE' }), 'unreadable'],
  ])('throws on %s, so it is never cached as an answer', async (_name, result, reason) => {
    const { api } = apiAnswering(result);
    await expect(readEntityFacts(api, { kind: 'user', id: USER_ID })).rejects.toMatchObject({
      reason,
    });
  });

  it.each([
    ['an id of another kind', { kind: 'group' as const, id: USER_ID }],
    ['a path segment', { kind: 'group' as const, id: '../../admin' }],
    ['a padded id', { kind: 'group' as const, id: ` ${GROUP_ID}` }],
  ])('refuses %s before any request', async (_name, ref) => {
    const { api, makeApiRequest } = apiAnswering(ok({}));
    await expect(readEntityFacts(api, ref)).rejects.toBeInstanceOf(EntityReadError);
    expect(makeApiRequest).not.toHaveBeenCalled();
  });
});
