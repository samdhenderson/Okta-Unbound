/**
 * Tests for Access's engine against a fake CoreApi.
 *
 * The claims pinned here: "yes" names the grant as Okta reported it; "no" is
 * stated only after both the user's app walk and the app's group walk finished,
 * and is otherwise withheld with its reason; each way in reports how the group
 * is fed — an app-sourced group never by a rule — with the clauses the user
 * fails; and a cold "no" spends exactly the requests the quote names.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '@/test/factories/coreApi';
import { joe, salesforce } from '@/test/factories/ask';
import { resetEntityCache } from '@/sidepanel/cache/entityCache';
import { createUserOperations } from '@/sidepanel/hooks/useOktaApi/userOperations';
import { createProfileOperations } from '@/sidepanel/hooks/useOktaApi/profileOperations';
import { createQualificationSubjectOperations } from '@/sidepanel/hooks/useOktaApi/qualificationSubject';
import type { CoreApi } from '@/sidepanel/hooks/useOktaApi/core';
import type { AccessAnswer } from '../answers';
import { ASK_VERBS } from '../registry';
import { costSentence } from '../../selection/verbs/costSentence';
import { runAccess } from './access';

const SALES = { id: '00gFAKE0000000000001', type: 'OKTA_GROUP', profile: { name: 'Sales NA' } };
const PUSHED = { id: '00gFAKE0000000000009', type: 'APP_GROUP', profile: { name: 'AD Sales' } };
const ALL = { id: '00gFAKE0000000000003', type: 'BUILT_IN', profile: { name: 'Everyone' } };

const USER = {
  id: joe.id,
  status: 'ACTIVE',
  profile: {
    firstName: 'Joe',
    lastName: 'Park',
    login: 'joe@example.com',
    email: 'joe@example.com',
    department: 'Engineering',
  },
};

const RULE = {
  id: '0prFAKE0000000000001',
  name: 'Sales department',
  status: 'ACTIVE',
  type: 'group_rule',
  conditions: {
    expression: { type: 'urn:okta:expression:1.0', value: 'user.department=="Sales"' },
  },
  actions: { assignUserToGroups: { groupIds: [SALES.id] } },
};

const appRow = (scope?: 'USER' | 'GROUP', groupId?: string) => ({
  id: salesforce.id,
  label: 'Salesforce',
  name: 'salesforce',
  _embedded: {
    user: {
      id: joe.id,
      scope,
      _links: groupId
        ? { group: { href: `https://example.okta.com/api/v1/groups/${groupId}` } }
        : {},
    },
  },
});

interface Org {
  userApps: unknown[] | 'fail';
  appGroups: unknown[] | 'fail';
  userGroups?: unknown[];
}

const FAILED = { success: false, error: 'boom', status: 500 };
const ok = (data: unknown) => ({ success: true, data, headers: {} });

function apiFor(org: Org) {
  const makeApiRequest = vi.fn(async (url: string) => {
    if (url.startsWith('/api/v1/apps?filter='))
      return org.userApps === 'fail' ? FAILED : ok(org.userApps);
    if (/^\/api\/v1\/apps\/[^/]+\/groups/.test(url)) {
      return org.appGroups === 'fail' ? FAILED : ok(org.appGroups);
    }
    if (url.startsWith(`/api/v1/users/${joe.id}/groups`)) return ok(org.userGroups ?? [ALL]);
    if (url.startsWith(`/api/v1/users/${joe.id}`)) return ok(USER);
    if (url.startsWith('/api/v1/groups/rules')) return ok([RULE]);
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
    loadQualificationSubject: createQualificationSubjectOperations(
      core,
      createProfileOperations(core).getUserRaw,
    ).loadQualificationSubject,
    getAllGroupMembers: vi.fn(),
    getUserProfileSchema: vi.fn(),
  };
  return { api, makeApiRequest };
}

type Api = ReturnType<typeof apiFor>['api'];

async function ask(api: Api): Promise<AccessAnswer> {
  const result = await runAccess(
    { api, oktaOrigin: null, onProgress: vi.fn() },
    { u1: joe, tgt: salesforce },
  );
  if (result.kind !== 'answer') throw new Error(`failed: ${result.reason}`);
  return result.answer as AccessAnswer;
}

const grantingRow = (group: typeof SALES) => ({ id: group.id, _embedded: { group } });

beforeEach(() => resetEntityCache());

describe('runAccess', () => {
  it('says yes through the group Okta named, without reading the app’s groups', async () => {
    const { api, makeApiRequest } = apiFor({
      userApps: [appRow('GROUP', SALES.id)],
      appGroups: 'fail',
      userGroups: [SALES, ALL],
    });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({
      kind: 'yes',
      grant: { scope: 'GROUP', via: { kind: 'group', id: SALES.id, name: 'Sales NA' } },
    });
    expect(makeApiRequest.mock.calls.some(([url]) => /\/apps\/[^/]+\/groups/.test(url))).toBe(
      false,
    );
  });

  it('withholds "no" when the user’s app walk did not finish', async () => {
    const { api, makeApiRequest } = apiFor({ userApps: 'fail', appGroups: [] });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'user-apps-incomplete' });
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('withholds "no" when the app’s group walk did not finish', async () => {
    const { api } = apiFor({ userApps: [], appGroups: 'fail' });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'app-groups-incomplete' });
  });

  it('withholds "no" when a granting group arrives without its embedded group', async () => {
    const { api } = apiFor({ userApps: [], appGroups: [grantingRow(SALES), { id: PUSHED.id }] });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'app-groups-incomplete' });
  });

  it('says no, with every way in and what the user fails on each', async () => {
    const { api } = apiFor({ userApps: [], appGroups: [grantingRow(PUSHED), grantingRow(SALES)] });
    const answer = await ask(api);
    if (answer.outcome.kind !== 'no') throw new Error(`expected no, got ${answer.outcome.kind}`);
    expect(answer.outcome.rulesChecked).toBe(1);
    // The path with a failing rule sorts before the app-sourced one.
    expect(answer.outcome.paths).toEqual([
      {
        group: { kind: 'group', id: SALES.id, name: 'Sales NA' },
        feed: 'rules',
        rules: [
          {
            rule: { id: RULE.id, name: RULE.name },
            verdict: { kind: 'fails', clauses: [expect.stringContaining('department')] },
          },
        ],
      },
      { group: { kind: 'group', id: PUSHED.id, name: 'AD Sales' }, feed: 'app-managed' },
    ]);
  });

  it('spends exactly the requests its cold quote names', async () => {
    const { api, makeApiRequest } = apiFor({ userApps: [], appGroups: [grantingRow(SALES)] });
    await ask(api);
    const quote = ASK_VERBS.access.cost(
      { u1: joe, tgt: salesforce },
      { isWarm: () => false, memberCount: () => null },
    );
    // Every walk here is one page, so the quote's requests plus one per walk is the total.
    const walks = (quote.walks ?? []).reduce((sum, walk) => sum + walk.count, 0);
    expect(makeApiRequest).toHaveBeenCalledTimes(quote.requests + walks);
    expect(costSentence(quote)).toContain('1 request');
  });
});
