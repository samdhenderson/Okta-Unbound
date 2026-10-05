/**
 * Tests for Access's engine against a fake CoreApi.
 *
 * The claims pinned here: "yes" names the grant Okta reports for the one
 * app-user record, and any granting group the user also holds; a 404 is "no"
 * only after the app's group walk finished; a 404 for a user in a granting group
 * is settled by the user's own app list, and withheld when that list does not
 * list the app; a failed read is withheld with its reason; each way in reports how the group
 * is fed — an app-sourced group never by a rule — with the clauses the user
 * fails; and the quote names exactly the requests the fullest run spends.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '@/test/factories/coreApi';
import { joe, salesforce } from '@/test/factories/ask';
import { resetEntityCache } from '@/sidepanel/cache/entityCache';
import { createProfileOperations } from '@/sidepanel/hooks/useOktaApi/profileOperations';
import { createQualificationSubjectOperations } from '@/sidepanel/hooks/useOktaApi/qualificationSubject';
import type { CoreApi } from '@/sidepanel/hooks/useOktaApi/core';
import type { AccessAnswer } from '../answers';
import type { UserAppsResult } from '@/sidepanel/hooks/useOktaApi/userOperations';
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

/** The app-user record Okta returns for an assigned pair. */
const appUser = (scope?: 'USER' | 'GROUP', groupId?: string, id = joe.id) => ({
  id,
  scope,
  _links: groupId ? { group: { href: `https://example.okta.com/api/v1/groups/${groupId}` } } : {},
});

interface Org {
  /** The user's app-user record, Okta's 404, or a failed read. */
  appUser: unknown | 404 | 'fail';
  appGroups: unknown[] | 'fail';
  userGroups?: unknown[];
  /** The user's app list, as `getUserApps` reports it. */
  userApps?: UserAppsResult;
}

const FAILED = { success: false, error: 'boom', status: 500 };
const NOT_FOUND = { success: false, error: 'Not found', status: 404 };
const ok = (data: unknown) => ({ success: true, data, headers: {} });

function apiFor(org: Org) {
  const makeApiRequest = vi.fn(async (url: string) => {
    if (url === `/api/v1/apps/${salesforce.id}/users/${joe.id}`) {
      if (org.appUser === 'fail') return FAILED;
      return org.appUser === 404 ? NOT_FOUND : ok(org.appUser);
    }
    if (/^\/api\/v1\/apps\/[^/]+\/groups/.test(url)) {
      return org.appGroups === 'fail' ? FAILED : ok(org.appGroups);
    }
    if (url.startsWith(`/api/v1/users/${joe.id}/groups`)) return ok(org.userGroups ?? [ALL]);
    if (url.startsWith(`/api/v1/users/${joe.id}`)) return ok(USER);
    if (url.startsWith('/api/v1/groups/rules')) return ok([RULE]);
    if (url.startsWith('/api/v1/apps?filter=user.id')) return ok([]);
    throw new Error(`unexpected ${url}`);
  });
  const core = makeFakeCore({
    makeApiRequest: makeApiRequest as unknown as CoreApi['makeApiRequest'],
    runOperation: sequentialRunOperation(),
  });
  const api = {
    makeApiRequest: core.makeApiRequest,
    runOperation: core.runOperation,
    // One page in a cold org, so it counts as one request in the spend check.
    getUserApps: vi.fn(async () => {
      await makeApiRequest(`/api/v1/apps?filter=user.id+eq+"${joe.id}"`);
      return org.userApps ?? { apps: [], complete: true };
    }),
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

const ref = (group: typeof SALES) => ({ kind: 'group', id: group.id, name: group.profile.name });

describe('runAccess', () => {
  it('states a user-level assignment, and names a granting group the user also holds', async () => {
    const { api } = apiFor({
      appUser: appUser('USER'),
      appGroups: [grantingRow(SALES), grantingRow(PUSHED)],
      userGroups: [ALL, SALES],
    });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({
      kind: 'yes',
      grant: { scope: 'USER' },
      alsoVia: [ref(SALES)],
    });
  });

  it('says yes through the group Okta named, and lists no group twice', async () => {
    const { api } = apiFor({
      appUser: appUser('GROUP', SALES.id),
      appGroups: [grantingRow(SALES), grantingRow(ALL)],
      userGroups: [SALES, ALL],
    });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({
      kind: 'yes',
      grant: { scope: 'GROUP', via: ref(SALES) },
      alsoVia: [ref(ALL)],
    });
  });

  it('still names the grant when the app’s groups fail, and says the second ways in are unread', async () => {
    const { api } = apiFor({
      appUser: appUser('GROUP', SALES.id),
      appGroups: 'fail',
      userGroups: [SALES, ALL],
    });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({
      kind: 'yes',
      grant: { scope: 'GROUP', via: ref(SALES) },
      alsoVia: null,
    });
  });

  it('withholds the answer when the assignment could not be read', async () => {
    const { api, makeApiRequest } = apiFor({ appUser: 'fail', appGroups: [] });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'assignment-unread' });
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
  });

  it('withholds the answer when the record Okta returns is another user’s', async () => {
    const { api } = apiFor({ appUser: appUser('USER', undefined, 'someoneElse'), appGroups: [] });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'assignment-unread' });
  });

  it('settles a 404 for a user in a granting group with their app list: a user-level assignment is a yes', async () => {
    const { api } = apiFor({
      appUser: 404,
      appGroups: [grantingRow(SALES)],
      userGroups: [ALL, SALES],
      userApps: {
        apps: [
          { id: salesforce.id, label: salesforce.name, scope: 'USER', isProfileSource: false },
        ],
        complete: true,
      },
    });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({
      kind: 'yes',
      grant: { scope: 'USER' },
      alsoVia: [ref(SALES)],
    });
    expect(answer.completeness).toBe('complete');
  });

  it('settles it as a group grant when the app list names the group', async () => {
    const { api } = apiFor({
      appUser: 404,
      appGroups: [grantingRow(SALES)],
      userGroups: [ALL, SALES],
      userApps: {
        apps: [
          {
            id: salesforce.id,
            label: salesforce.name,
            scope: 'GROUP',
            grantGroupId: SALES.id,
            isProfileSource: false,
          },
        ],
        complete: true,
      },
    });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({
      kind: 'yes',
      grant: { scope: 'GROUP', via: ref(SALES) },
      alsoVia: [],
    });
  });

  it('withholds, rather than picks, when the user’s app list does not list the app either', async () => {
    const { api } = apiFor({
      appUser: 404,
      appGroups: [grantingRow(SALES)],
      userGroups: [ALL, SALES],
    });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'assignment-contradicts-groups' });
  });

  it('withholds when the user’s app list did not finish without listing the app', async () => {
    const { api } = apiFor({
      appUser: 404,
      appGroups: [grantingRow(SALES)],
      userGroups: [ALL, SALES],
      userApps: { apps: [], complete: false },
    });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'assignment-contradicts-groups' });
  });

  it('withholds "no" when the app’s group walk did not finish', async () => {
    const { api } = apiFor({ appUser: 404, appGroups: 'fail' });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'app-groups-incomplete' });
  });

  it('withholds "no" when a granting group arrives without its embedded group', async () => {
    const { api } = apiFor({ appUser: 404, appGroups: [grantingRow(SALES), { id: PUSHED.id }] });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'app-groups-incomplete' });
  });

  it('says no, with every way in and what the user fails on each', async () => {
    const { api } = apiFor({ appUser: 404, appGroups: [grantingRow(PUSHED), grantingRow(SALES)] });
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

  it('quotes exactly the requests its fullest run spends, and a plain "no" one walk fewer', async () => {
    const quote = ASK_VERBS.access.cost(
      { u1: joe, tgt: salesforce },
      { isWarm: () => false, memberCount: () => null },
    );
    // Every walk here is one page, so the quote's requests plus one per walk is the total.
    const total = quote.requests + (quote.walks ?? []).reduce((sum, walk) => sum + walk.count, 0);
    expect(costSentence(quote)).toContain('2 requests');

    // The contradiction reads everything the quote names, the app list included.
    const contradiction = apiFor({
      appUser: 404,
      appGroups: [grantingRow(SALES)],
      userGroups: [ALL, SALES],
    });
    await ask(contradiction.api);
    expect(contradiction.makeApiRequest).toHaveBeenCalledTimes(total);

    resetEntityCache();
    // A plain "no" never needs the app list.
    const no = apiFor({ appUser: 404, appGroups: [grantingRow(SALES)] });
    await ask(no.api);
    expect(no.makeApiRequest).toHaveBeenCalledTimes(total - 1);
  });
});
