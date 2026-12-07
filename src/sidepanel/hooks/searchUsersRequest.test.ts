/**
 * Tests for the multi-strategy scheduler-routed user search.
 *
 * Pins the strategy preference: `q=` first, then a SCIM `search=` expression
 * (not the bare query, which Okta rejects as a malformed filter), then an email
 * `filter=` only when the query looks like an email and nothing matched. The
 * first two are issued concurrently — a `q=` miss is answered in one round-trip
 * window — while `q=` rows still win. Every request runs at `interactive` priority.
 *
 * Also pins `truncated`: one page is fetched, so whether Okta held rows back is
 * read off the **winning** response's `Link` header and never inferred from the
 * row count — the fact the count line needs in order not to publish a page as a
 * total (D-C).
 */
import { describe, it, expect, vi } from 'vitest';
import { searchUsersRequest } from './searchUsersRequest';
import type { RequestResult } from '../../shared/scheduler/types';

const ok = (data: unknown): RequestResult => ({ success: true, data });

/** A successful page Okta says has more behind it. */
const okWithNext = (data: unknown): RequestResult => ({
  success: true,
  data,
  headers: { link: '<https://example.okta.com/api/v1/users?after=00uFAKE0002>; rel="next"' },
});

/** A successful page whose only `Link` is `self` — Okta saying this is all of them. */
const okSelfOnly = (data: unknown): RequestResult => ({
  success: true,
  data,
  headers: { link: '<https://example.okta.com/api/v1/users?q=ada>; rel="self"' },
});

function user(id: string) {
  return { id, status: 'ACTIVE', profile: { email: `${id}@x.com`, login: `${id}@x.com` } };
}

describe('searchUsersRequest', () => {
  it('uses the q= result, and goes no further than search=, when strategy 1 returns matches', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([user('u1')]));

    const result = await searchUsersRequest(makeApiRequest, 'ada');

    expect(result).toEqual({ success: true, data: [user('u1')], truncated: false });
    // q= and search= are issued together; the email filter is never reached.
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
    expect(makeApiRequest).toHaveBeenNthCalledWith(1, '/api/v1/users?q=ada&limit=20', {
      method: 'GET',
      priority: 'interactive',
      reason: 'Search users',
    });
  });

  describe('concurrent q= and search=', () => {
    /** A promise the test settles by hand, to observe what is in flight when. */
    function deferred<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    }

    it('answers a q= miss with both requests in flight at once', async () => {
      const q = deferred<RequestResult>();
      const search = deferred<RequestResult>();
      const makeApiRequest = vi
        .fn()
        .mockReturnValueOnce(q.promise)
        .mockReturnValueOnce(search.promise);

      const pending = searchUsersRequest(makeApiRequest, 'ada');

      // Neither response has arrived, and both requests are already issued.
      expect(makeApiRequest).toHaveBeenCalledTimes(2);
      expect(makeApiRequest.mock.calls[0][0]).toContain('?q=ada');
      expect(makeApiRequest.mock.calls[1][0]).toContain('?search=');

      // search= answering first does not settle the result: q= is preferred.
      search.resolve(ok([user('u2')]));
      q.resolve(ok([]));

      expect(await pending).toEqual({ success: true, data: [user('u2')], truncated: false });
      expect(makeApiRequest).toHaveBeenCalledTimes(2);
    });

    it('prefers the q= rows when both strategies return rows', async () => {
      const makeApiRequest = vi
        .fn()
        .mockResolvedValueOnce(ok([user('u1')])) // q=
        .mockResolvedValueOnce(okWithNext([user('u2')])); // search=

      const result = await searchUsersRequest(makeApiRequest, 'ada');

      expect(result).toEqual({ success: true, data: [user('u1')], truncated: false });
    });

    it('does not fail a q= hit because the unneeded search= rejected', async () => {
      const makeApiRequest = vi
        .fn()
        .mockResolvedValueOnce(ok([user('u1')])) // q=
        .mockRejectedValueOnce(new Error('search down')); // search=

      const result = await searchUsersRequest(makeApiRequest, 'ada');

      expect(result).toEqual({ success: true, data: [user('u1')], truncated: false });
    });

    it('reports the search= failure when q= missed and search= rejected', async () => {
      const makeApiRequest = vi
        .fn()
        .mockResolvedValueOnce(ok([])) // q=
        .mockRejectedValueOnce(new Error('search down')); // search=

      const result = await searchUsersRequest(makeApiRequest, 'ada');

      expect(result).toEqual({ success: false, truncated: false, error: 'search down' });
    });
  });

  /** The decoded `search=` expression from the nth call, for readable assertions. */
  function searchExpression(makeApiRequest: ReturnType<typeof vi.fn>, nth: number): string {
    const url = makeApiRequest.mock.calls[nth - 1][0] as string;
    const value = /[?&]search=([^&]*)/.exec(url)?.[1] ?? '';
    return decodeURIComponent(value);
  }

  it('falls back to a SCIM search= expression when q= returns no rows', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce(ok([])) // q=
      .mockResolvedValueOnce(ok([user('u2')])); // search=

    const result = await searchUsersRequest(makeApiRequest, 'ada');

    expect(result.data).toEqual([user('u2')]);
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
    expect(searchExpression(makeApiRequest, 2)).toBe(
      'profile.firstName sw "ada" or profile.lastName sw "ada" or ' +
        'profile.login sw "ada" or profile.email sw "ada"',
    );
    expect(makeApiRequest.mock.calls[1][1]).toEqual({
      method: 'GET',
      priority: 'interactive',
      reason: 'Search users',
    });
  });

  it('adds a first/last name pair for a multi-word query', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));

    await searchUsersRequest(makeApiRequest, 'Ada Lovelace');

    expect(searchExpression(makeApiRequest, 2)).toContain(
      '(profile.firstName sw "Ada" and profile.lastName sw "Lovelace")',
    );
  });

  it('pairs the first and last token of a three-part name, not the middle one', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));

    await searchUsersRequest(makeApiRequest, 'Ada Byron Lovelace');

    expect(searchExpression(makeApiRequest, 2)).toContain(
      '(profile.firstName sw "Ada" and profile.lastName sw "Lovelace")',
    );
  });

  it('escapes quotes and backslashes so a typed " cannot break the expression', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));

    await searchUsersRequest(makeApiRequest, 'a" or profile.login pr or "');

    const expression = searchExpression(makeApiRequest, 2);
    expect(expression).toContain('profile.firstName sw "a\\" or profile.login pr or \\""');
    expect(expression).not.toContain('sw "a" or profile.login pr or ""');
  });

  it('URL-encodes the search expression', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));

    await searchUsersRequest(makeApiRequest, 'ada');

    const url = makeApiRequest.mock.calls[1][0] as string;
    expect(url).not.toMatch(/[ "]/);
    expect(url).toContain('search=profile.firstName%20sw%20%22ada%22');
  });

  it('tries the email filter only when the query has @ and nothing matched yet', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce(ok([])) // q=
      .mockResolvedValueOnce(ok([])) // search=
      .mockResolvedValueOnce(ok([user('ada')])); // filter=

    const result = await searchUsersRequest(makeApiRequest, 'ada@x.com');

    expect(result.data).toEqual([user('ada')]);
    expect(makeApiRequest).toHaveBeenCalledTimes(3);
    expect(makeApiRequest).toHaveBeenNthCalledWith(
      3,
      `/api/v1/users?filter=${encodeURIComponent('profile.email eq "ada@x.com"')}&limit=20`,
      {
        method: 'GET',
        priority: 'interactive',
        reason: 'Search users',
      },
    );
  });

  it('quote-escapes and URL-encodes a hostile email query in the filter fallback', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce(ok([])) // q=
      .mockResolvedValueOnce(ok([])) // search=
      .mockResolvedValueOnce(ok([])); // filter=

    await searchUsersRequest(makeApiRequest, 'a"b&c@x.com');

    expect(makeApiRequest).toHaveBeenNthCalledWith(
      3,
      '/api/v1/users?filter=profile.email%20eq%20%22a%5C%22b%26c%40x.com%22&limit=20',
      { method: 'GET', priority: 'interactive', reason: 'Search users' },
    );
  });

  it('does NOT try the email filter for a non-email query that finds nothing', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));

    const result = await searchUsersRequest(makeApiRequest, 'ada');

    expect(result).toEqual({ success: true, data: [], truncated: false });
    expect(makeApiRequest).toHaveBeenCalledTimes(2); // q= then search=, no filter
  });

  it('trims the query and URL-encodes it', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([user('u1')]));

    await searchUsersRequest(makeApiRequest, '  a b  ');

    expect(makeApiRequest).toHaveBeenCalledWith('/api/v1/users?q=a%20b&limit=20', {
      method: 'GET',
      priority: 'interactive',
      reason: 'Search users',
    });
  });

  it('reports a failure (does not throw) when a request rejects', async () => {
    const makeApiRequest = vi.fn().mockRejectedValue(new Error('scheduler down'));

    const result = await searchUsersRequest(makeApiRequest, 'ada');

    expect(result).toEqual({ success: false, truncated: false, error: 'scheduler down' });
  });

  describe('truncated (D-C)', () => {
    it('is true when the winning page carries a rel="next" link', async () => {
      const makeApiRequest = vi.fn().mockResolvedValue(okWithNext([user('u1')]));

      const result = await searchUsersRequest(makeApiRequest, 'ada');

      expect(result.truncated).toBe(true);
    });

    it('is false when the only link is rel="self"', async () => {
      const makeApiRequest = vi.fn().mockResolvedValue(okSelfOnly([user('u1')]));

      expect((await searchUsersRequest(makeApiRequest, 'ada')).truncated).toBe(false);
    });

    it('is false when the response carries no headers at all', async () => {
      const makeApiRequest = vi.fn().mockResolvedValue(ok([user('u1')]));

      expect((await searchUsersRequest(makeApiRequest, 'ada')).truncated).toBe(false);
    });

    /*
      The reason `winningHeaders` is assigned beside `users` rather than after the
      chain: strategy 1 returning a truncated *empty* page must not leave its
      `next` link standing over strategy 2's rows.
    */
    it('reads the headers of the strategy that returned the rows, not an earlier one', async () => {
      const makeApiRequest = vi
        .fn()
        .mockResolvedValueOnce(okWithNext([])) // q= — no rows, so not the winner
        .mockResolvedValueOnce(ok([user('u2')])); // search= — the winner, complete

      const result = await searchUsersRequest(makeApiRequest, 'ada');

      expect(result.data).toEqual([user('u2')]);
      expect(result.truncated).toBe(false);
    });

    it('does not inherit a losing strategy\u2019s next link when no later one supplies headers', async () => {
      const makeApiRequest = vi
        .fn()
        .mockResolvedValueOnce(okWithNext([])) // q= — a truncated *empty* page
        .mockResolvedValueOnce({ success: false, error: 'boom' } as RequestResult); // search= fails

      const result = await searchUsersRequest(makeApiRequest, 'ada');

      // No rows were returned, so there is nothing for a truncation to be of.
      expect(result.data).toEqual([]);
      expect(result.truncated).toBe(false);
    });

    it('carries a later strategy\u2019s truncation forward', async () => {
      const makeApiRequest = vi
        .fn()
        .mockResolvedValueOnce(ok([])) // q=
        .mockResolvedValueOnce(okWithNext([user('u2')])); // search= wins, truncated

      expect((await searchUsersRequest(makeApiRequest, 'ada')).truncated).toBe(true);
    });

    it('reads the email filter\u2019s headers when strategy 3 wins', async () => {
      const makeApiRequest = vi
        .fn()
        .mockResolvedValueOnce(ok([])) // q=
        .mockResolvedValueOnce(ok([])) // search=
        .mockResolvedValueOnce(okWithNext([user('ada')])); // filter=

      expect((await searchUsersRequest(makeApiRequest, 'ada@x.com')).truncated).toBe(true);
    });
  });

  it('drops a row that is not a user, and reads past it to the next strategy', async () => {
    const makeApiRequest = vi
      .fn()
      // q= answers with rows, none of them a user.
      .mockResolvedValueOnce(ok([{ profile: { email: 'no-id@example.com' } }, 'not-an-object']))
      .mockResolvedValueOnce(ok([user('u1'), { id: 7 }]));

    const result = await searchUsersRequest(makeApiRequest, 'ada');

    expect(result.data).toEqual([user('u1')]);
  });
});
