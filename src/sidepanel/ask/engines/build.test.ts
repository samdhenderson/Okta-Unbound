/**
 * Tests for Build's engine against a fake CoreApi.
 *
 * The claims pinned here: a value needing an escape is withheld before any
 * request; "would match" counts exact matches a rule evaluates, never a
 * deactivated user; "would join" subtracts the current roster; an overlap is
 * a feeding rule on exactly this comparison with nothing excluded, and is not
 * claimed either way when the rules could not be read; a search or roster that
 * did not finish states no number; and a cold run spends what the quote names.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '@/test/factories/coreApi';
import { deptEng, engineering } from '@/test/factories/ask';
import { resetEntityCache } from '@/sidepanel/cache/entityCache';
import { createGroupMemberOperations } from '@/sidepanel/hooks/useOktaApi/groupMembers';
import type { CoreApi } from '@/sidepanel/hooks/useOktaApi/core';
import type { OktaUserProfileSchema } from '@/shared/schemas/okta';
import type { BuildAnswer } from '../answers';
import { ASK_VERBS } from '../registry';
import type { AttrPredicate } from '../slots';
import { cacheCostFacts } from './reads';
import { runBuild } from './build';

const SCHEMA: OktaUserProfileSchema = {
  definitions: { custom: { properties: { department: { title: 'Department', type: 'string' } } } },
};

const user = (n: number, department: string, status = 'ACTIVE') => ({
  id: `00uFAKE00000000000${String(n).padStart(2, '0')}`,
  status,
  profile: {
    firstName: 'User',
    lastName: String(n),
    login: `user${n}@example.com`,
    email: `user${n}@example.com`,
    department,
  },
});

const rule = (id: string, expression: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Rule ${id.slice(-1)}`,
  status: 'ACTIVE',
  type: 'group_rule',
  conditions: { expression: { type: 'urn:okta:expression:1.0', value: expression }, ...extra },
  actions: { assignUserToGroups: { groupIds: [engineering.id] } },
});

/** Search: three exact matches (one deactivated), one variant. Roster: user 1. */
const SEARCH = [
  user(1, 'Engineering'),
  user(2, 'Engineering'),
  user(3, 'Engineering', 'DEPROVISIONED'),
  user(4, 'engineering'),
];
const RULES = [
  rule('0prFAKE0000000000001', '"Engineering" == user.department'),
  rule('0prFAKE0000000000002', 'user.department=="Engineering"', {
    people: { users: { exclude: ['00uFAKE0000000000002'] } },
  }),
  rule('0prFAKE0000000000003', 'user.department=="Engineering" && user.title=="Lead"'),
];

interface Org {
  search?: unknown[] | 'fail';
  members?: unknown[] | 'fail';
  rules?: unknown[] | 'fail';
}

const ok = (data: unknown) => ({ success: true, data, headers: {} });
const FAILED = { success: false, error: 'boom', status: 500 };
const reply = (rows: unknown[] | 'fail') => (rows === 'fail' ? FAILED : ok(rows));

function apiFor(org: Org = {}) {
  const makeApiRequest = vi.fn(async (url: string) => {
    if (url.startsWith('/api/v1/users?search=')) return reply(org.search ?? SEARCH);
    if (url.startsWith(`/api/v1/groups/${engineering.id}/users`)) {
      return reply(org.members ?? [user(1, 'Engineering')]);
    }
    if (url.startsWith('/api/v1/groups/rules')) return reply(org.rules ?? RULES);
    throw new Error(`unexpected ${url}`);
  });
  const core = makeFakeCore({
    makeApiRequest: makeApiRequest as unknown as CoreApi['makeApiRequest'],
    runOperation: sequentialRunOperation(),
  });
  const api = {
    makeApiRequest: core.makeApiRequest,
    runOperation: core.runOperation,
    getUserApps: vi.fn(),
    loadQualificationSubject: vi.fn(),
    getAllGroupMembers: createGroupMemberOperations(core).getAllGroupMembers,
    getUserProfileSchema: vi.fn(async () => SCHEMA),
  };
  return { api, makeApiRequest };
}

type Api = ReturnType<typeof apiFor>['api'];

async function ask(api: Api, pred: AttrPredicate = deptEng): Promise<BuildAnswer> {
  const result = await runBuild(
    { api, oktaOrigin: null, onProgress: vi.fn() },
    { pred, grp: engineering },
  );
  if (result.kind !== 'answer') throw new Error(`failed: ${result.reason}`);
  return result.answer as BuildAnswer;
}

beforeEach(() => resetEntityCache());

describe('runBuild', () => {
  it('previews the rule: exact, non-deactivated matches, who would join, exact overlaps', async () => {
    const { api } = apiFor();
    const answer = await ask(api);
    expect(answer.outcome).toEqual({
      kind: 'preview',
      expression: 'user.department=="Engineering"',
      // Users 1 and 2: user 3 is deactivated, user 4 is only a case variant.
      matchCount: 2,
      // User 1 is already in the group.
      joinCount: 1,
      // Rule 1 states the same comparison reversed; rule 2 excludes someone;
      // rule 3 has a second clause.
      overlaps: [{ id: '0prFAKE0000000000001', name: 'Rule 1' }],
    });
  });

  it('withholds a predicate it cannot draft provably, before any request', async () => {
    const { api, makeApiRequest } = apiFor();
    const answer = await ask(api, { ...deptEng, attr: 'department) || (true' });
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'undraftable-value' });
    expect(makeApiRequest).not.toHaveBeenCalled();
    expect(api.getUserProfileSchema).not.toHaveBeenCalled();
  });

  it('states no number when the search did not finish', async () => {
    const { api } = apiFor({ search: 'fail' });
    const answer = await ask(api);
    expect(answer.completeness).toEqual({ partial: 'walk-failed' });
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'search-incomplete' });
  });

  it('states no number when the roster did not finish', async () => {
    const { api } = apiFor({ members: 'fail' });
    const answer = await ask(api);
    expect(answer.outcome).toEqual({ kind: 'withheld', reason: 'roster-incomplete' });
  });

  it('claims no overlap either way when the rules could not be read', async () => {
    const { api } = apiFor({ rules: 'fail' });
    const answer = await ask(api);
    if (answer.outcome.kind !== 'preview') throw new Error('expected a preview');
    expect(answer.outcome.overlaps).toBeNull();
  });

  it('spends exactly the requests its cold quote names', async () => {
    const quote = ASK_VERBS.build.cost({ pred: deptEng, grp: engineering }, cacheCostFacts(null));
    const { api, makeApiRequest } = apiFor();
    await ask(api);
    const walks = (quote.walks ?? []).reduce((sum, walk) => sum + walk.count, 0);
    // The schema read goes through getUserProfileSchema; every walk here is one page.
    expect(api.getUserProfileSchema.mock.calls.length + makeApiRequest.mock.calls.length).toBe(
      quote.requests + walks,
    );
  });
});
