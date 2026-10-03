/**
 * Tests for Compose's engine against a fake CoreApi.
 *
 * The claims pinned here: attributes are ranked over the whole roster with the
 * group's own feeding rules; a roster that did not finish yields no attribute
 * claims; rules that could not be read leave the rule signal unchecked rather
 * than absent; a cached roster costs nothing; and a cold run spends exactly the
 * requests the quote names.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '@/test/factories/coreApi';
import { engineering } from '@/test/factories/ask';
import { resetEntityCache, setEntry } from '@/sidepanel/cache/entityCache';
import { cacheKeys } from '@/sidepanel/cache/keys';
import { createGroupMemberOperations } from '@/sidepanel/hooks/useOktaApi/groupMembers';
import type { CoreApi } from '@/sidepanel/hooks/useOktaApi/core';
import type { OktaUser } from '@/shared/types';
import type { ComposeAnswer } from '../answers';
import { ASK_VERBS } from '../registry';
import { cacheCostFacts } from './reads';
import { runCompose } from './compose';

/** Twelve members: department spelled two ways, region all one value. */
const MEMBERS = Array.from({ length: 12 }, (_, i) => ({
  id: `00uFAKE00000000000${String(i).padStart(2, '0')}`,
  status: 'ACTIVE',
  profile: {
    firstName: 'Member',
    lastName: String(i),
    login: `member${i}@example.com`,
    email: `member${i}@example.com`,
    department: i < 6 ? 'Engineering' : 'engineering',
    region: 'NA',
  },
}));

const rule = (id: string, attr: string, groupId: string) => ({
  id,
  name: `Rule on ${attr}`,
  status: 'ACTIVE',
  type: 'group_rule',
  conditions: {
    expression: { type: 'urn:okta:expression:1.0', value: `user.${attr}=="NA"` },
  },
  actions: { assignUserToGroups: { groupIds: [groupId] } },
});

/** One rule feeding this group on region; one feeding another group on department. */
const RULES = [
  rule('0prFAKE0000000000001', 'region', engineering.id),
  rule('0prFAKE0000000000002', 'department', '00gFAKE0000000000099'),
];

interface Org {
  members: unknown[] | 'fail';
  rules: unknown[] | 'fail';
}

const FAILED = { success: false, error: 'boom', status: 500 };
const ok = (data: unknown) => ({ success: true, data, headers: {} });

function apiFor(org: Org) {
  const makeApiRequest = vi.fn(async (url: string) => {
    if (url.startsWith(`/api/v1/groups/${engineering.id}/users`)) {
      return org.members === 'fail' ? FAILED : ok(org.members);
    }
    if (url.startsWith('/api/v1/groups/rules')) {
      return org.rules === 'fail' ? FAILED : ok(org.rules);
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
    getUserApps: vi.fn(),
    loadQualificationSubject: vi.fn(),
    getAllGroupMembers: createGroupMemberOperations(core).getAllGroupMembers,
    getUserProfileSchema: vi.fn(),
  };
  return { api, makeApiRequest };
}

type Api = ReturnType<typeof apiFor>['api'];

async function ask(api: Api): Promise<ComposeAnswer> {
  const result = await runCompose(
    { api, oktaOrigin: null, onProgress: vi.fn() },
    { grp: engineering },
  );
  if (result.kind !== 'answer') throw new Error(`failed: ${result.reason}`);
  return result.answer as ComposeAnswer;
}

const signalsOf = (answer: ComposeAnswer) => {
  if (answer.completeness !== 'complete') throw new Error('expected complete');
  return Object.fromEntries(
    answer.signals.map((entry) => [entry.summary.key, entry.signals.map((s) => s.kind)]),
  );
};

beforeEach(() => resetEntityCache());

describe('runCompose', () => {
  it('ranks every attribute over the whole roster, with this group’s feeding rules', async () => {
    const { api } = apiFor({ members: MEMBERS, rules: RULES });
    const answer = await ask(api);
    if (answer.completeness !== 'complete') throw new Error('expected complete');
    expect(answer.memberCount).toBe(12);
    expect(answer.ruleCoupling).toBe('checked');
    // Department drifts, but only another group's rule reads it; region is read
    // by this group's rule.
    expect(signalsOf(answer)).toEqual({ department: ['drift'], region: ['rule'] });
    expect(answer.quiet).toEqual([]);
  });

  it('makes no attribute claim when the roster did not finish', async () => {
    const { api } = apiFor({ members: 'fail', rules: RULES });
    const answer = await ask(api);
    expect(answer.completeness).toEqual({ partial: 'walk-failed' });
    expect('signals' in answer).toBe(false);
  });

  it('marks the rule signal unchecked when the rules could not be read', async () => {
    const { api } = apiFor({ members: MEMBERS, rules: 'fail' });
    const answer = await ask(api);
    if (answer.completeness !== 'complete') throw new Error('expected complete');
    expect(answer.ruleCoupling).toBe('unavailable');
    expect(signalsOf(answer)).toEqual({ department: ['drift'] });
    expect(answer.quiet.map((entry) => entry.summary.key)).toEqual(['region']);
  });

  it('reads a roster the Groups tab already holds without a request', async () => {
    setEntry(cacheKeys.groupMembers(engineering.id), MEMBERS as unknown as OktaUser[]);
    const { api, makeApiRequest } = apiFor({ members: 'fail', rules: RULES });
    const answer = await ask(api);
    expect(answer.completeness).toBe('complete');
    expect(makeApiRequest.mock.calls.map(([url]) => url)).toEqual([
      expect.stringContaining('/api/v1/groups/rules'),
    ]);
  });

  it('spends exactly the requests its cold quote names', async () => {
    const quote = ASK_VERBS.compose.cost({ grp: engineering }, cacheCostFacts(null));
    const { api, makeApiRequest } = apiFor({ members: MEMBERS, rules: RULES });
    await ask(api);
    // Every walk here is one page, so the quote's requests plus one per walk is the total.
    const walks = (quote.walks ?? []).reduce((sum, walk) => sum + walk.count, 0);
    expect(makeApiRequest).toHaveBeenCalledTimes(quote.requests + walks);
  });
});
