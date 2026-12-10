/**
 * Tests for the Activity read: its bounded window, its per-scope filter and
 * reason, its id guard, its refusal ladder, its paging as one declared walk,
 * how a walk ends (window covered, cap, stop, failure, pause), and its
 * three-valued outcome.
 *
 * Retargeted from the one-page `getEntityActivityPage` and the ten-page
 * `readRemainingActivity` suites, assertion by assertion, onto `readActivity`:
 * a first-page assertion now reads one page through the walk; a 400 that
 * returned `rejected` to the caller is now the walk moving down the ladder; the
 * ten-page cap is now `ACTIVITY_READ_PAGES`.
 */
import { describe, it, expect, vi, type Mock } from 'vitest';
import { makeFakeCore, sequentialRunOperation } from '@/test/factories/coreApi';
import { activityFilter } from '../../activity/activityScope';
import { activityReadAttempts, kindClause } from '../../activity/activityReadPlan';
import {
  ACTIVITY_READ_PAGES,
  createActivityOperations,
  SYSTEM_LOG_PAGE_SIZE,
  type ActivityPage,
} from './activityOperations';

const APP = { by: 'app', id: '0oaFAKEacmecrm' } as const;
const WINDOW = { since: '2026-08-06T12:00:00.000Z', until: '2026-11-04T12:00:00.000Z' };

const ok = (data: unknown, link?: string) => ({
  success: true,
  data,
  headers: link ? { link } : {},
});
const refused = { success: false, status: 403, error: 'Forbidden' };
const broken = { success: false, status: 500, error: 'Server error' };
const unparsed = { success: false, status: 400, error: 'Invalid filter' };
const stoppedByBar = { success: false, status: 0, error: 'Operation cancelled', cancelled: true };

/** One walk over a fake core, collecting every page it hands back. */
async function walk(
  makeApiRequest: Mock,
  options: Partial<Parameters<ReturnType<typeof createActivityOperations>['readActivity']>[0]> & {
    checkCancelled?: Mock;
  } = {},
) {
  const { checkCancelled, ...request } = options;
  const core = makeFakeCore({ makeApiRequest, ...(checkCancelled ? { checkCancelled } : {}) });
  const pages: ActivityPage[] = [];
  const result = await createActivityOperations(core).readActivity({
    scope: APP,
    window: WINDOW,
    cursor: null,
    attempts: activityReadAttempts(APP, null, null),
    maxPages: ACTIVITY_READ_PAGES,
    onPage: (page) => pages.push(page),
    ...request,
  });
  return { result, pages, core };
}

const filterOf = (call: unknown[]) =>
  new URL(call[0] as string, 'https://example.okta.com').searchParams.get('filter');

describe('readActivity: the first page', () => {
  it('asks for the bounded window, newest first, at the maximum page size', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));

    const { result, pages } = await walk(makeApiRequest);

    expect(result).toMatchObject({ outcome: 'read', value: { pages: 1, next: null, end: 'end' } });
    expect(pages).toEqual([{ events: [], next: null }]);
    const url = new URL(makeApiRequest.mock.calls[0][0] as string, 'https://example.okta.com');
    expect(url.pathname).toBe('/api/v1/logs');
    expect(url.searchParams.get('since')).toBe(WINDOW.since);
    expect(url.searchParams.get('until')).toBe(WINDOW.until);
    expect(url.searchParams.get('filter')).toBe(activityFilter(APP));
    expect(url.searchParams.get('sortOrder')).toBe('DESCENDING');
    expect(url.searchParams.get('limit')).toBe(String(SYSTEM_LOG_PAGE_SIZE));
  });

  it('logs the read under the scope’s reason', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));
    const scope = { by: 'user-signins', id: '00uFAKE1' } as const;
    await walk(makeApiRequest, { scope, attempts: activityReadAttempts(scope, null, null) });
    expect(makeApiRequest.mock.calls[0][1]).toMatchObject({
      method: 'GET',
      reason: 'Read user sign-ins',
    });
  });

  it('withholds the filter from the request log, on the first page and every cursor page', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce(
        ok(
          [{ uuid: 'FAKEuuid1', published: '2026-11-03T10:00:00.000Z', eventType: 'x' }],
          '<https://example.okta.com/api/v1/logs?after=FAKEcursor>; rel="next"',
        ),
      )
      .mockResolvedValueOnce(ok([]));
    await walk(makeApiRequest);
    expect(makeApiRequest.mock.calls[0][1]).toMatchObject({ logQuery: false });
    expect(makeApiRequest.mock.calls[1][1]).toMatchObject({ logQuery: false });
  });

  it('refuses an id that could escape the filter, without a request', async () => {
    const makeApiRequest = vi.fn();
    const scope = { by: 'app', id: '0oaFAKE" or target.id pr' } as const;
    const { result } = await walk(makeApiRequest, {
      scope,
      attempts: activityReadAttempts(scope, null, null),
    });
    expect(result).toEqual({ outcome: 'failed' });
    expect(makeApiRequest).not.toHaveBeenCalled();
  });

  it('returns the next cursor, and follows a given cursor verbatim', async () => {
    const event = {
      uuid: 'FAKEuuid1',
      published: '2026-11-03T10:00:00.000Z',
      eventType: 'application.lifecycle.update',
    };
    const makeApiRequest = vi
      .fn()
      .mockResolvedValue(
        ok([event], '<https://example.okta.com/api/v1/logs?after=FAKEcursor>; rel="next"'),
      );

    const first = await walk(makeApiRequest, { maxPages: 1 });
    expect(first.result.outcome).toBe('read');
    const next = first.result.outcome === 'read' ? first.result.value.next : null;
    expect(next).not.toBeNull();
    expect(first.pages[0].events).toEqual([event]);

    await walk(makeApiRequest, { cursor: next, maxPages: 1 });
    expect(makeApiRequest.mock.calls[1][0]).toBe(next);
  });

  it('drops an event that fails validation and keeps the rest', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const good = {
      uuid: 'FAKEuuid1',
      published: '2026-11-03T10:00:00.000Z',
      eventType: 'application.lifecycle.update',
    };
    const { pages } = await walk(vi.fn().mockResolvedValue(ok([good, { uuid: 'FAKEuuid2' }])));
    expect(pages[0].events.map((e) => e.uuid)).toEqual(['FAKEuuid1']);
  });

  it('reads a 403 as forbidden and a 500 as failed', async () => {
    expect((await walk(vi.fn().mockResolvedValue(refused))).result).toEqual({
      outcome: 'forbidden',
    });
    expect((await walk(vi.fn().mockResolvedValue(broken))).result).toMatchObject({
      outcome: 'failed',
      failure: { code: 'server' },
    });
  });

  it('answers a 400 by moving down the ladder, and says which rung answered', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce(unparsed).mockResolvedValueOnce(ok([]));
    const attempts = activityReadAttempts(APP, { requestUri: false }, null);

    const { result } = await walk(makeApiRequest, { attempts });

    expect(makeApiRequest).toHaveBeenCalledTimes(2);
    expect(filterOf(makeApiRequest.mock.calls[1])).toBe(activityFilter(APP));
    expect(result).toMatchObject({ outcome: 'read', value: { answered: { step: 'plain' } } });
  });

  it('fails when Okta refuses every rung', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(unparsed);
    const attempts = activityReadAttempts(APP, { requestUri: false }, null);
    const { result } = await walk(makeApiRequest, { attempts });
    expect(makeApiRequest).toHaveBeenCalledTimes(attempts.length);
    expect(result).toEqual({ outcome: 'failed', failure: { code: 'refused', status: 400 } });
  });

  it('sends the category as its event types', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));
    await walk(makeApiRequest, { attempts: activityReadAttempts(APP, null, 'access') });
    expect(filterOf(makeApiRequest.mock.calls[0])).toBe(
      `(${activityFilter(APP)}) and ${kindClause('access')}`,
    );
  });
});

describe('readLogQueries', () => {
  const QUERY = {
    key: 'latest-failure',
    reason: 'Read the latest failed sign-in',
    filter: 'actor.id eq "00uFAKE1" and outcome.result eq "FAILURE"',
    window: WINDOW,
    limit: 1,
  };

  it('asks each question once, as one declared operation, with its own limit', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));
    const runOperation = sequentialRunOperation();
    const { readLogQueries } = createActivityOperations(
      makeFakeCore({ makeApiRequest, runOperation }),
    );

    const answers = await readLogQueries('Summarise background checks', [
      QUERY,
      { ...QUERY, key: 'checks', limit: 200 },
    ]);

    expect(runOperation.mock.calls[0][0]).toBe('Summarise background checks');
    expect(runOperation.mock.calls[0][3]).toMatchObject({ plan: { endpoint: '/api/v1/logs' } });
    const urls = makeApiRequest.mock.calls.map(
      (call) => new URL(call[0] as string, 'https://example.okta.com'),
    );
    expect(urls.map((url) => url.searchParams.get('limit'))).toEqual(['1', '200']);
    expect(urls[0].searchParams.get('filter')).toBe(QUERY.filter);
    expect(makeApiRequest.mock.calls[0][1]).toMatchObject({
      reason: QUERY.reason,
      logQuery: false,
      planId: 'fake-plan',
    });
    expect(answers).toEqual([
      { key: 'latest-failure', answer: { outcome: 'read', value: { events: [], next: null } } },
      { key: 'checks', answer: { outcome: 'read', value: { events: [], next: null } } },
    ]);
  });

  it('answers each question on its own: one refused filter does not sink the others', async () => {
    const makeApiRequest = vi.fn().mockResolvedValueOnce(unparsed).mockResolvedValueOnce(ok([]));
    const { readLogQueries } = createActivityOperations(
      makeFakeCore({ makeApiRequest, runOperation: sequentialRunOperation() }),
    );
    const answers = await readLogQueries('Op', [QUERY, { ...QUERY, key: 'second' }]);
    expect(answers.map((a) => a.answer.outcome)).toEqual(['rejected', 'read']);
  });

  it('clamps a limit to what the System Log serves', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));
    const { readLogQueries } = createActivityOperations(
      makeFakeCore({ makeApiRequest, runOperation: sequentialRunOperation() }),
    );
    await readLogQueries('Op', [{ ...QUERY, limit: 5000 }]);
    const url = new URL(makeApiRequest.mock.calls[0][0] as string, 'https://example.okta.com');
    expect(url.searchParams.get('limit')).toBe(String(SYSTEM_LOG_PAGE_SIZE));
  });

  it('asks nothing when there is nothing to ask', async () => {
    const runOperation = vi.fn();
    const { readLogQueries } = createActivityOperations(makeFakeCore({ runOperation }));
    expect(await readLogQueries('Op', [])).toEqual([]);
    expect(runOperation).not.toHaveBeenCalled();
  });
});

describe('readActivity: the walk', () => {
  const event = (n: number) => ({
    uuid: `e${n}`,
    published: '2026-11-01T00:00:00.000Z',
    eventType: 'group.user_membership.add',
  });
  const page = (n: number, more: boolean) =>
    ok(
      [event(n)],
      more ? `<https://example.okta.com/api/v1/logs?after=FAKE${n + 1}>; rel="next"` : undefined,
    );

  it('reads page after page until the window ends, under one declared plan', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce(page(1, true))
      .mockResolvedValueOnce(page(2, false));

    const { result, pages, core } = await walk(makeApiRequest, {
      cursor: '/api/v1/logs?after=FAKE1',
    });

    expect(result).toMatchObject({ outcome: 'read', value: { next: null, end: 'end', pages: 2 } });
    expect(pages.flatMap((p) => p.events.map((e) => e.uuid))).toEqual(['e1', 'e2']);
    expect(makeApiRequest.mock.calls[0][0]).toBe('/api/v1/logs?after=FAKE1');
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
    expect(core.withPlan).toHaveBeenCalledTimes(1);
    expect(makeApiRequest.mock.calls[1][1]).toMatchObject({ planId: 'fake-plan' });
  });

  it('opens with at most 3 pages, and stops sooner once the window is covered', async () => {
    let n = 0;
    const endless = vi.fn().mockImplementation(async () => page(++n, true));
    const capped = await walk(endless);
    expect(endless).toHaveBeenCalledTimes(ACTIVITY_READ_PAGES);
    expect(capped.result).toMatchObject({ outcome: 'read', value: { end: 'cap', pages: 3 } });
    expect(capped.result.outcome === 'read' && capped.result.value.next).not.toBeNull();

    const covered = vi
      .fn()
      .mockResolvedValueOnce(page(1, true))
      .mockResolvedValueOnce(page(2, false));
    const short = await walk(covered);
    expect(covered).toHaveBeenCalledTimes(2);
    expect(short.result).toMatchObject({ outcome: 'read', value: { end: 'end', next: null } });
  });

  it('keeps what it read when a later page fails, and says it failed', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce(page(1, true))
      .mockResolvedValueOnce(broken);

    const { result, pages } = await walk(makeApiRequest, { cursor: '/api/v1/logs?after=FAKE1' });

    expect(result).toMatchObject({ outcome: 'read', value: { end: 'failed', pages: 1 } });
    expect(pages).toHaveLength(1);
  });

  it('answers a first-page refusal as forbidden', async () => {
    const { result } = await walk(vi.fn().mockResolvedValue(refused), {
      cursor: '/api/v1/logs?after=FAKE1',
    });
    expect(result).toEqual({ outcome: 'forbidden' });
  });

  it('stops when cancelled, keeping what it read', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(page(1, true));
    const checkCancelled = vi
      .fn()
      .mockImplementationOnce(() => undefined)
      .mockImplementation(() => {
        throw new Error('cancelled');
      });

    const { result } = await walk(makeApiRequest, {
      cursor: '/api/v1/logs?after=FAKE1',
      checkCancelled,
    });

    expect(makeApiRequest).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ outcome: 'read', value: { end: 'cancelled' } });
  });

  it('tells a stop from the activity bar from a failed page', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce(page(1, true))
      .mockResolvedValueOnce(stoppedByBar);
    const { result, pages } = await walk(makeApiRequest);
    expect(result).toMatchObject({ outcome: 'read', value: { end: 'cancelled', pages: 1 } });
    expect(pages).toHaveLength(1);
  });

  it('answers a stop before any page as cancelled', async () => {
    const { result } = await walk(vi.fn().mockResolvedValue(stoppedByBar));
    expect(result).toEqual({ outcome: 'cancelled' });
  });

  it('pauses between pages when told to, and says where', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(page(1, true));
    const { result } = await walk(makeApiRequest, { proceed: () => false });
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ outcome: 'read', value: { end: 'paused', pages: 1 } });
    expect(result.outcome === 'read' && result.value.next).toBe('/api/v1/logs?after=FAKE2');
  });
});
