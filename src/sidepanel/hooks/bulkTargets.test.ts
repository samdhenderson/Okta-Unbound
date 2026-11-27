/**
 * Tests for the pasted-list parser and its two lookups, against a fake client.
 * Logins and emails are placeholders on example.com.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  MAX_PASTED_TARGETS,
  emailPassIndexes,
  isSendable,
  loginPassIndexes,
  parseTargetList,
  runLookupPass,
  usersToAdd,
  type TargetEntry,
  type TargetLookupApi,
} from './bulkTargets';
import type { OktaUser } from '../../shared/types';

const user = (id: string, login: string): OktaUser => ({
  id,
  status: 'ACTIVE',
  profile: { firstName: 'Test', lastName: id, email: login, login },
});

const ADA = user('00uFAKEADA000000001', 'ada@example.com');
const GRACE = user('00uFAKEGRACE0000001', 'grace@example.com');
const TWIN_A = user('00uFAKETWINA000001', 'twin.a@example.com');
const TWIN_B = user('00uFAKETWINB000001', 'twin.b@example.com');

/** A fake client answering `search=` by attribute and value, counting every request. */
function fakeApi(
  answers: Record<string, OktaUser[] | 'fail'>,
): TargetLookupApi & { requests: string[] } {
  const requests: string[] = [];
  const makeApiRequest = vi.fn(async (endpoint: string, options: { logQuery?: boolean }) => {
    requests.push(endpoint);
    expect(options.logQuery).toBe(false);
    const expression = decodeURIComponent(endpoint.split('search=')[1].split('&')[0]);
    const answer = answers[expression];
    if (answer === 'fail') return { success: false as const, status: 429 };
    return { success: true as const, data: answer ?? [] };
  });
  const runOperation = vi.fn(async (_name, items: unknown[], task) => {
    const results = [];
    for (let index = 0; index < items.length; index += 1) {
      results.push(await task(items[index], index, 'plan-1'));
    }
    return {
      results: [],
      total: items.length,
      completed: items.length,
      failed: 0,
      skipped: 0,
      stoppedByError: false,
      cancelled: false,
    };
  });
  return {
    makeApiRequest: makeApiRequest as unknown as TargetLookupApi['makeApiRequest'],
    runOperation: runOperation as unknown as TargetLookupApi['runOperation'],
    requests,
  };
}

const pending = (...texts: string[]): TargetEntry[] =>
  texts.map((text) => ({ text, outcome: { kind: 'pending' } }));

describe('parseTargetList', () => {
  it('splits on lines, commas, semicolons and tabs, drops blanks, and counts repeats once', () => {
    const parsed = parseTargetList(
      'ada@example.com\n\n  grace@example.com ; ADA@example.com,\tjdoe\r\n',
    );
    expect(parsed.entries).toEqual(['ada@example.com', 'grace@example.com', 'jdoe']);
    expect(parsed.repeated).toBe(1);
  });

  it('flags what cannot be sent inside a quoted search as typed', () => {
    expect(isSendable('ada@example.com')).toBe(true);
    expect(isSendable('ada lovelace')).toBe(false);
    expect(isSendable('a"b@example.com')).toBe(false);
    expect(isSendable('a\\b')).toBe(false);
    expect(isSendable('x'.repeat(101))).toBe(false);
  });

  it('states its own cap', () => {
    expect(MAX_PASTED_TARGETS).toBe(200);
  });
});

describe('runLookupPass — hostile entries', () => {
  it('sends nothing for an entry shaped to widen the search expression', async () => {
    const api = fakeApi({});
    const hostile = 'a" or profile.login pr or "b';
    const next = await runLookupPass(api, pending(hostile, 'x\\" or 1 eq 1'), 'login', null);

    expect(api.requests).toHaveLength(0);
    expect(next.map((entry) => entry.outcome.kind)).toEqual(['unsendable', 'unsendable']);
    expect(usersToAdd(next)).toEqual([]);
  });

  it('never puts a raw quote in a URL it sends', async () => {
    const api = fakeApi({});
    await runLookupPass(api, pending('ada@example.com', 'o’brien@example.com'), 'login', null);
    await runLookupPass(
      api,
      [{ text: 'ada@example.com', outcome: { kind: 'not-found', emailTried: false } }],
      'email',
      null,
    );

    expect(api.requests.length).toBe(3);
    for (const url of api.requests) {
      expect(url).not.toMatch(/["'\s]/);
    }
  });
});

describe('runLookupPass — by login', () => {
  it('costs exactly one request per sendable entry, and none for an unsendable one', async () => {
    const api = fakeApi({ 'profile.login eq "ada@example.com"': [ADA] });
    const entries = pending('ada@example.com', 'nobody@example.com', 'has space');

    expect(loginPassIndexes(entries)).toEqual([0, 1]);
    const next = await runLookupPass(api, entries, 'login', null);

    expect(api.requests).toHaveLength(2);
    expect(next.map((entry) => entry.outcome.kind)).toEqual([
      'resolved',
      'not-found',
      'unsendable',
    ]);
  });

  it('shows a member as already in the group, and does not add them', async () => {
    const api = fakeApi({
      'profile.login eq "ada@example.com"': [ADA],
      'profile.login eq "grace@example.com"': [GRACE],
    });
    const next = await runLookupPass(
      api,
      pending('ada@example.com', 'grace@example.com'),
      'login',
      new Set([ADA.id]),
    );
    expect(next[0].outcome.kind).toBe('member');
    expect(usersToAdd(next)).toEqual([GRACE]);
  });

  it('claims nobody is a member before the roster has loaded', async () => {
    const api = fakeApi({ 'profile.login eq "ada@example.com"': [ADA] });
    const next = await runLookupPass(api, pending('ada@example.com'), 'login', null);
    expect(next[0].outcome.kind).toBe('resolved');
  });

  it('reports a failed request as a failure, never as "no such user"', async () => {
    const api = fakeApi({ 'profile.login eq "ada@example.com"': 'fail' });
    const next = await runLookupPass(api, pending('ada@example.com'), 'login', null);
    expect(next[0].outcome.kind).toBe('failed');
    expect(emailPassIndexes(next)).toEqual([]);
  });

  it('fails a lookup whose row does not validate rather than shrinking the answer', async () => {
    const api = fakeApi({
      'profile.login eq "ada@example.com"': [{ id: 7 } as unknown as OktaUser],
    });
    const next = await runLookupPass(api, pending('ada@example.com'), 'login', null);
    expect(next[0].outcome.kind).toBe('failed');
  });

  it('counts the same person reached by two entries once', async () => {
    const api = fakeApi({
      'profile.login eq "ada@example.com"': [ADA],
      'profile.login eq "ada"': [ADA],
    });
    const next = await runLookupPass(api, pending('ada@example.com', 'ada'), 'login', null);
    expect(next.map((entry) => entry.outcome.kind)).toEqual(['resolved', 'same-person']);
    expect(usersToAdd(next)).toEqual([ADA]);
  });
});

describe('runLookupPass — by email, the separately priced second pass', () => {
  it('offers only login misses shaped like an email, one request each', async () => {
    const api = fakeApi({
      'profile.email eq "grace.h@example.com"': [GRACE],
    });
    const afterLogin: TargetEntry[] = [
      { text: 'grace.h@example.com', outcome: { kind: 'not-found', emailTried: false } },
      { text: 'jdoe', outcome: { kind: 'not-found', emailTried: false } },
      { text: 'ada@example.com', outcome: { kind: 'resolved', user: ADA, via: 'login' } },
    ];

    expect(emailPassIndexes(afterLogin)).toEqual([0]);
    const next = await runLookupPass(api, afterLogin, 'email', null);

    expect(api.requests).toHaveLength(1);
    expect(next[0].outcome).toMatchObject({ kind: 'resolved', via: 'email' });
    expect(next[1].outcome).toEqual({ kind: 'not-found', emailTried: false });
  });

  it('flags an email two people share, and never picks one', async () => {
    const api = fakeApi({ 'profile.email eq "shared@example.com"': [TWIN_A, TWIN_B] });
    const next = await runLookupPass(
      api,
      [{ text: 'shared@example.com', outcome: { kind: 'not-found', emailTried: false } }],
      'email',
      null,
    );
    expect(next[0].outcome.kind).toBe('ambiguous');
    expect(usersToAdd(next)).toEqual([]);
  });

  it('records a second miss as tried by email, so it is not offered again', async () => {
    const api = fakeApi({});
    const next = await runLookupPass(
      api,
      [{ text: 'gone@example.com', outcome: { kind: 'not-found', emailTried: false } }],
      'email',
      null,
    );
    expect(next[0].outcome).toEqual({ kind: 'not-found', emailTried: true });
    expect(emailPassIndexes(next)).toEqual([]);
  });

  it('marks entries a stopped run never reached as not looked up', async () => {
    const api = fakeApi({});
    api.runOperation = (async (_name: string, items: unknown[]) => ({
      results: [],
      total: items.length,
      completed: 0,
      failed: 0,
      skipped: items.length,
      stoppedByError: false,
      cancelled: true,
    })) as unknown as TargetLookupApi['runOperation'];
    const next = await runLookupPass(api, pending('ada@example.com'), 'login', null);
    expect(next[0].outcome.kind).toBe('not-checked');
  });
});
