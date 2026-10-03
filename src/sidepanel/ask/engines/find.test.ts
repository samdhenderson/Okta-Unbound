/**
 * Tests for Find's engine against a fake CoreApi.
 *
 * The claims pinned here: an attribute the schema does not vouch for never
 * reaches a request; the expression quotes the value and names every status;
 * equality is decided here, not by the search — a case variant is counted
 * apart and never as a match; a walk that did not finish states no total; and
 * a cold run spends exactly what the quote names.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '@/test/factories/coreApi';
import { deptEng } from '@/test/factories/ask';
import { resetEntityCache } from '@/sidepanel/cache/entityCache';
import type { CoreApi } from '@/sidepanel/hooks/useOktaApi/core';
import type { OktaUserProfileSchema } from '@/shared/schemas/okta';
import type { FindAnswer } from '../answers';
import { ASK_VERBS } from '../registry';
import type { AttrPredicate } from '../slots';
import { cacheCostFacts } from './reads';
import { findExpression, runFind } from './find';

const SCHEMA: OktaUserProfileSchema = {
  definitions: {
    base: { properties: { login: { title: 'Username', type: 'string' } } },
    custom: {
      properties: {
        department: { title: 'Department', type: 'string' },
        employeeNumber: { title: 'Employee number', type: 'integer' },
      },
    },
  },
};

const user = (n: number, department: unknown) => ({
  id: `00uFAKE00000000000${String(n).padStart(2, '0')}`,
  status: 'ACTIVE',
  profile: {
    firstName: 'User',
    lastName: String(n),
    login: `user${n}@example.com`,
    email: `user${n}@example.com`,
    department,
  },
});

const ok = (data: unknown, headers: Record<string, string> = {}) => ({
  success: true,
  data,
  headers,
});
const FAILED = { success: false, error: 'boom', status: 500 };

/** Pages of search results, in order; `'fail'` fails that page. */
function apiFor(pages: Array<unknown[] | 'fail'>) {
  const searches: string[] = [];
  const makeApiRequest = vi.fn(async (url: string) => {
    const page = searches.length;
    searches.push(url);
    const rows = pages[page];
    if (rows === undefined || rows === 'fail') return FAILED;
    const next: Record<string, string> =
      page + 1 < pages.length
        ? { link: `<https://example.okta.com/api/v1/users?after=p${page + 1}>; rel="next"` }
        : {};
    return ok(rows, next);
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
    getAllGroupMembers: vi.fn(),
    getUserProfileSchema: vi.fn(async () => SCHEMA),
  };
  return { api, makeApiRequest, searches };
}

type Api = ReturnType<typeof apiFor>['api'];

async function run(api: Api, pred: AttrPredicate = deptEng) {
  return runFind({ api, oktaOrigin: null, onProgress: vi.fn() }, { pred });
}

async function ask(api: Api, pred: AttrPredicate = deptEng): Promise<FindAnswer> {
  const result = await run(api, pred);
  if (result.kind !== 'answer') throw new Error(`failed: ${result.reason}`);
  return result.answer as FindAnswer;
}

beforeEach(() => resetEntityCache());

describe('findExpression', () => {
  it('quotes the value as a JSON string and names every status', () => {
    const expression = findExpression({ attr: 'department', op: 'eq', value: 'R&D "core"\\' });
    expect(expression.startsWith('profile.department eq "R&D \\"core\\"\\\\" and (')).toBe(true);
    for (const status of ['ACTIVE', 'DEPROVISIONED', 'STAGED', 'SUSPENDED']) {
      expect(expression).toContain(`status eq "${status}"`);
    }
  });

  it('refuses a predicate no reader could have entered, even if a caller skips the schema', () => {
    expect(() => findExpression({ attr: 'dept) or (x', op: 'eq', value: 'a' })).toThrow();
    expect(() => findExpression({ attr: 'department', op: 'eq', value: 'a\nb' })).toThrow();
  });
});

describe('runFind', () => {
  it('counts exact matches across every page, and variants apart', async () => {
    const { api, searches } = apiFor([
      [user(1, 'Engineering'), user(2, 'engineering ')],
      [user(3, 'Engineering'), user(4, 'Sales')],
    ]);
    const answer = await ask(api);
    if (answer.completeness !== 'complete') throw new Error('expected complete');
    expect(answer.total).toBe(2);
    expect(answer.variants).toBe(1);
    expect(answer.users.map((u) => u.name)).toEqual(['User 1', 'User 3']);
    expect(decodeURIComponent(searches[0])).toContain('profile.department eq "Engineering"');
  });

  it('never sends a request for an attribute the schema does not vouch for', async () => {
    const { api, makeApiRequest } = apiFor([[]]);
    for (const attr of ['employeeNumber', 'manager', 'department) or (status']) {
      expect(await run(api, { attr, op: 'eq', value: 'x' })).toEqual({
        kind: 'failed',
        reason: 'attribute-not-searchable',
      });
    }
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('states no total when a page fails, keeping what it read', async () => {
    const { api } = apiFor([[user(1, 'Engineering')], 'fail']);
    const answer = await ask(api);
    expect(answer.completeness).toEqual({ partial: 'walk-failed' });
    expect('total' in answer).toBe(false);
    if (answer.completeness === 'complete') throw new Error('expected partial');
    expect(answer.read).toBe(1);
  });

  it('states no total when a row failed validation, since it could have matched', async () => {
    const { api } = apiFor([[user(1, 'Engineering'), { id: 'broken' }]]);
    const answer = await ask(api);
    expect(answer.completeness).toEqual({ partial: 'walk-failed' });
  });

  it('fails when the schema cannot be read', async () => {
    const { api, makeApiRequest } = apiFor([[]]);
    api.getUserProfileSchema.mockResolvedValueOnce(null as unknown as OktaUserProfileSchema);
    expect(await run(api)).toEqual({ kind: 'failed', reason: 'request-failed' });
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('spends exactly the requests its cold quote names', async () => {
    const quote = ASK_VERBS.find.cost({ pred: deptEng }, cacheCostFacts(null));
    const { api, makeApiRequest } = apiFor([[user(1, 'Engineering')]]);
    await ask(api);
    const walks = (quote.walks ?? []).reduce((sum, walk) => sum + walk.count, 0);
    // The schema read goes through getUserProfileSchema, not the transport.
    expect(api.getUserProfileSchema).toHaveBeenCalledTimes(quote.requests);
    expect(makeApiRequest).toHaveBeenCalledTimes(walks);
  });
});
