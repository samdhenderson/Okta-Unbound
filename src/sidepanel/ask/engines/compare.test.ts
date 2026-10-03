/**
 * Tests for Compare's engine against a fake CoreApi: the diff it states on
 * complete walks, the app claims it withholds on a short one, and the reads a
 * warm cache saves.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '@/test/factories/coreApi';
import { createUserOperations } from '@/sidepanel/hooks/useOktaApi/userOperations';
import type { CoreApi } from '@/sidepanel/hooks/useOktaApi/core';
import { jon, joe, salesforce } from '@/test/factories/ask';
import { resetEntityCache, setEntry } from '@/sidepanel/cache/entityCache';
import { cacheKeys } from '@/sidepanel/cache/keys';
import type { CompareAnswer } from '../answers';
import { grantOf, runCompare } from './compare';

const group = (id: string, name: string) => ({ id, type: 'OKTA_GROUP', profile: { name } });
const app = (id: string, label: string, scope?: 'USER' | 'GROUP', groupId?: string) => ({
  id,
  label,
  name: 'oidc_client',
  _embedded: {
    user: {
      id: 'x',
      scope,
      _links: groupId
        ? { group: { href: `https://example.okta.com/api/v1/groups/${groupId}` } }
        : {},
    },
  },
});

const SALES = group('00gFAKE0000000000001', 'Sales NA');
const ENG = group('00gFAKE0000000000002', 'Engineering');
const ALL = group('00gFAKE0000000000003', 'Everyone');

interface Org {
  groups: Record<string, unknown[] | 'fail'>;
  apps: Record<string, unknown[] | 'fail'>;
}

const FAILED = { success: false, error: 'boom', status: 500 };

/** A fake client answering each user's groups and apps from `org`. */
function apiFor(org: Org) {
  const makeApiRequest = vi.fn(async (url: string) => {
    const groupsOf = /\/users\/([^/]+)\/groups/.exec(url);
    if (groupsOf) {
      const rows = org.groups[groupsOf[1] ?? ''];
      return rows === 'fail' ? FAILED : { success: true, data: rows ?? [], headers: {} };
    }
    const appsOf = /user\.id\+eq\+"([^"]+)"/.exec(url);
    if (appsOf) {
      const rows = org.apps[appsOf[1] ?? ''];
      return rows === 'fail' ? FAILED : { success: true, data: rows ?? [], headers: {} };
    }
    throw new Error(`unexpected ${url}`);
  });
  const core = makeFakeCore({
    makeApiRequest: makeApiRequest as unknown as CoreApi['makeApiRequest'],
    runOperation: sequentialRunOperation(),
  });
  const api = {
    makeApiRequest: core.makeApiRequest,
    runOperation: core.runOperation,
    getUserApps: createUserOperations(core).getUserApps,
    loadQualificationSubject: vi.fn(),
    getAllGroupMembers: vi.fn(),
    getUserProfileSchema: vi.fn(),
  };
  return { api, makeApiRequest };
}

type Api = ReturnType<typeof apiFor>['api'];

const run = async (api: Api, focus = false) => {
  const result = await runCompare(
    { api, oktaOrigin: null, onProgress: vi.fn() },
    { u1: joe, u2: jon, ...(focus ? { app: salesforce } : {}) },
  );
  if (result.kind !== 'answer') throw new Error(`failed: ${result.reason}`);
  return result.answer as CompareAnswer;
};

beforeEach(() => resetEntityCache());

describe('runCompare', () => {
  it('states the group and app differences on complete walks', async () => {
    const { api } = apiFor({
      groups: { [joe.id]: [SALES, ALL], [jon.id]: [ENG, ALL] },
      apps: {
        [joe.id]: [app(salesforce.id, 'Salesforce', 'GROUP', SALES.id), app('0oaSLACK', 'Slack')],
        [jon.id]: [app('0oaSLACK', 'Slack')],
      },
    });
    const answer = await run(api);
    expect(answer.groups.onlyA.map((g) => g.name)).toEqual(['Sales NA']);
    expect(answer.groups.onlyB.map((g) => g.name)).toEqual(['Engineering']);
    expect(answer.groups.shared).toBe(1);
    if (answer.completeness !== 'complete') throw new Error('expected complete');
    expect(answer.apps.onlyA.map((a) => a.name)).toEqual(['Salesforce']);
    expect(answer.apps.onlyB).toEqual([]);
    expect(answer.apps.shared).toBe(1);
    expect(answer.focus).toBeNull();
  });

  it('withholds every app claim when one app walk is short, keeping the group diff', async () => {
    const { api } = apiFor({
      groups: { [joe.id]: [SALES], [jon.id]: [] },
      apps: { [joe.id]: [app(salesforce.id, 'Salesforce')], [jon.id]: 'fail' },
    });
    const answer = await run(api, true);
    expect(answer.completeness).toEqual({ partial: 'walk-failed' });
    expect('apps' in answer).toBe(false);
    expect(answer.groups.onlyA.map((g) => g.id)).toEqual([SALES.id]);
  });

  it('fails outright when a group walk fails — there is no answer without it', async () => {
    const { api } = apiFor({ groups: { [joe.id]: [SALES], [jon.id]: 'fail' }, apps: {} });
    const result = await runCompare(
      { api, oktaOrigin: null, onProgress: vi.fn() },
      { u1: joe, u2: jon },
    );
    expect(result).toEqual({ kind: 'failed', reason: 'request-failed' });
  });

  it('names how each user reaches the narrowing app, with the group Okta named', async () => {
    const { api } = apiFor({
      groups: { [joe.id]: [SALES], [jon.id]: [] },
      apps: { [joe.id]: [app(salesforce.id, 'Salesforce', 'GROUP', SALES.id)], [jon.id]: [] },
    });
    const answer = await run(api, true);
    if (answer.completeness !== 'complete') throw new Error('expected complete');
    expect(answer.focus?.a).toEqual({
      reaches: true,
      grant: { scope: 'GROUP', via: { kind: 'group', id: SALES.id, name: 'Sales NA' } },
    });
    expect(answer.focus?.b).toEqual({ reaches: false });
    expect(answer.established.map((e) => e.id)).toContain(SALES.id);
  });

  it('spends no request on a user whose groups and apps are already cached', async () => {
    setEntry(cacheKeys.userMemberships(joe.id), [{ group: SALES }]);
    setEntry(cacheKeys.userApps(joe.id), { apps: [], complete: true });
    const { api, makeApiRequest } = apiFor({ groups: { [jon.id]: [] }, apps: { [jon.id]: [] } });
    await run(api);
    const urls = makeApiRequest.mock.calls.map(([url]) => url);
    expect(urls.some((url) => url.includes(joe.id))).toBe(false);
    expect(urls.filter((url) => url.includes(jon.id))).toHaveLength(2);
  });
});

describe('grantOf', () => {
  const groups = [{ kind: 'group' as const, id: SALES.id, name: 'Sales NA' }];
  const row = { id: 'x', label: 'X', isProfileSource: false };

  it('reports USER scope as returned, even when a group is also named', () => {
    expect(grantOf({ ...row, scope: 'USER', grantGroupId: SALES.id }, groups)).toEqual({
      scope: 'USER',
    });
  });

  it('names no group when the one Okta named is not among the user’s groups', () => {
    expect(grantOf({ ...row, scope: 'GROUP', grantGroupId: '00gOTHER' }, groups)).toEqual({
      scope: 'GROUP',
      via: null,
    });
  });

  it('says the scope was unreported when Okta gave neither scope nor group', () => {
    expect(grantOf(row, groups)).toEqual({ scope: 'unreported' });
  });
});
