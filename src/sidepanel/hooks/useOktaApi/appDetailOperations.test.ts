/**
 * Tests for the app detail rung's reads: the three-valued outcome of each, the
 * scope count's walk and plan, and the System Log query — its window, its
 * filter, its id guard and its paging.
 */
import { describe, it, expect, vi } from 'vitest';
import { makeFakeCore } from '@/test/factories/coreApi';
import {
  appActivityFilter,
  createAppDetailOperations,
  SYSTEM_LOG_PAGE_SIZE,
  SYSTEM_LOG_RETENTION_DAYS,
} from './appDetailOperations';

const APP_ID = '0oaFAKEacmecrm';
const NOW = Date.parse('2026-11-04T12:00:00.000Z');

const ok = (data: unknown, link?: string) => ({
  success: true,
  data,
  headers: link ? { link } : {},
});
const refused = { success: false, status: 403, error: 'Forbidden' };
const broken = { success: false, status: 500, error: 'Server error' };

describe('listAppGroupAssignments', () => {
  it('walks every page and keeps priority and profile', async () => {
    const makeApiRequest = vi
      .fn()
      .mockImplementation((url: string) =>
        Promise.resolve(
          url.endsWith('limit=200')
            ? ok(
                [{ id: '00gFAKE1', priority: 0, profile: { role: 'admin' } }],
                `<https://example.okta.com/api/v1/apps/${APP_ID}/groups?after=00gFAKE1>; rel="next"`,
              )
            : ok([{ id: '00gFAKE2', priority: 1 }]),
        ),
      );
    const { listAppGroupAssignments } = createAppDetailOperations(makeFakeCore({ makeApiRequest }));

    const result = await listAppGroupAssignments(APP_ID);

    expect(result).toEqual({
      outcome: 'read',
      value: [
        { id: '00gFAKE1', priority: 0, profile: { role: 'admin' } },
        { id: '00gFAKE2', priority: 1 },
      ],
    });
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
    expect(makeApiRequest.mock.calls[0][0]).toBe(`/api/v1/apps/${APP_ID}/groups?limit=200`);
  });

  it('reads a 403 as forbidden and anything else as failed', async () => {
    const forbidden = createAppDetailOperations(
      makeFakeCore({ makeApiRequest: vi.fn().mockResolvedValue(refused) }),
    );
    expect(await forbidden.listAppGroupAssignments(APP_ID)).toEqual({ outcome: 'forbidden' });

    const failed = createAppDetailOperations(
      makeFakeCore({ makeApiRequest: vi.fn().mockResolvedValue(broken) }),
    );
    expect(await failed.listAppGroupAssignments(APP_ID)).toEqual({ outcome: 'failed' });
  });
});

describe('getAppSigningKeys', () => {
  it('reads the credentials/keys endpoint and keeps only kid and expiresAt', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(
      ok([
        {
          kid: 'FAKEkid1',
          expiresAt: '2027-03-12T00:00:00.000Z',
          kty: 'RSA',
          x5c: ['FAKEcertificate'],
        },
        { kid: 'FAKEkid2' },
      ]),
    );
    const { getAppSigningKeys } = createAppDetailOperations(makeFakeCore({ makeApiRequest }));

    expect(await getAppSigningKeys(APP_ID)).toEqual({
      outcome: 'read',
      value: [
        { kid: 'FAKEkid1', expiresAt: '2027-03-12T00:00:00.000Z' },
        { kid: 'FAKEkid2', expiresAt: undefined },
      ],
    });
    expect(makeApiRequest).toHaveBeenCalledTimes(1);
    expect(makeApiRequest.mock.calls[0][0]).toBe(`/api/v1/apps/${APP_ID}/credentials/keys`);
  });

  it('degrades a malformed date to absent rather than dropping the key', async () => {
    const { getAppSigningKeys } = createAppDetailOperations(
      makeFakeCore({
        makeApiRequest: vi.fn().mockResolvedValue(ok([{ kid: 'FAKEkid1', expiresAt: 42 }])),
      }),
    );
    expect(await getAppSigningKeys(APP_ID)).toEqual({
      outcome: 'read',
      value: [{ kid: 'FAKEkid1', expiresAt: undefined }],
    });
  });

  it('reads a 403 as forbidden, a 500 or a throw as failed', async () => {
    const run = async (respond: () => Promise<unknown>) =>
      createAppDetailOperations(
        makeFakeCore({ makeApiRequest: vi.fn().mockImplementation(respond) }),
      ).getAppSigningKeys(APP_ID);
    expect(await run(async () => refused)).toEqual({ outcome: 'forbidden' });
    expect(await run(async () => broken)).toEqual({ outcome: 'failed' });
    expect(
      await run(async () => {
        throw new Error('port closed');
      }),
    ).toEqual({ outcome: 'failed' });
  });
});

describe('countAppAssignmentScopes', () => {
  it('counts every record and the USER-scoped ones across pages, under a plan', async () => {
    const makeApiRequest = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(
        url.endsWith('limit=200')
          ? ok(
              [
                { id: '00uFAKE1', scope: 'USER' },
                { id: '00uFAKE2', scope: 'GROUP' },
              ],
              `<https://example.okta.com/api/v1/apps/${APP_ID}/users?after=00uFAKE2>; rel="next"`,
            )
          : ok([{ id: '00uFAKE3', scope: 'USER' }]),
      ),
    );
    const refine = vi.fn();
    const withPlan = vi.fn(
      async (_name: string, _legs: unknown, run: (handle: unknown) => Promise<unknown>) =>
        run({ planId: 'fake-plan', refine }),
    );
    const { countAppAssignmentScopes } = createAppDetailOperations(
      makeFakeCore({ makeApiRequest, withPlan }),
    );

    expect(await countAppAssignmentScopes(APP_ID, 3)).toEqual({
      outcome: 'read',
      value: { people: 3, individual: 2 },
    });
    expect(withPlan).toHaveBeenCalledTimes(1);
    expect(withPlan.mock.calls[0][0]).toBe('Count app assignments');
    expect(makeApiRequest).toHaveBeenCalledTimes(2);
    for (const call of makeApiRequest.mock.calls) {
      expect(call[1]).toMatchObject({ planId: 'fake-plan', reason: 'Count app assignments' });
    }
    expect(refine).toHaveBeenCalled();
  });

  it('returns no partial count when a page is refused', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce(
        ok(
          [{ id: '00uFAKE1', scope: 'USER' }],
          `<https://example.okta.com/api/v1/apps/${APP_ID}/users?after=00uFAKE1>; rel="next"`,
        ),
      )
      .mockResolvedValueOnce(refused);
    const { countAppAssignmentScopes } = createAppDetailOperations(
      makeFakeCore({ makeApiRequest }),
    );
    expect(await countAppAssignmentScopes(APP_ID)).toEqual({ outcome: 'forbidden' });
  });
});

describe('getAppActivityPage', () => {
  it('asks for 90 days of the app’s changes, newest first, at the maximum page size', async () => {
    const makeApiRequest = vi.fn().mockResolvedValue(ok([]));
    const { getAppActivityPage } = createAppDetailOperations(makeFakeCore({ makeApiRequest }));

    const result = await getAppActivityPage(APP_ID, null, NOW);

    const since = new Date(NOW - SYSTEM_LOG_RETENTION_DAYS * 86_400_000).toISOString();
    expect(result).toEqual({ outcome: 'read', value: { events: [], next: null, since } });
    const url = new URL(makeApiRequest.mock.calls[0][0] as string, 'https://example.okta.com');
    expect(url.pathname).toBe('/api/v1/logs');
    expect(url.searchParams.get('since')).toBe(since);
    expect(url.searchParams.get('until')).toBe(new Date(NOW).toISOString());
    expect(url.searchParams.get('filter')).toBe(appActivityFilter(APP_ID));
    expect(url.searchParams.get('sortOrder')).toBe('DESCENDING');
    expect(url.searchParams.get('limit')).toBe(String(SYSTEM_LOG_PAGE_SIZE));
  });

  it('filters to the app and to change events, leaving sign-ins out', () => {
    expect(appActivityFilter(APP_ID)).toBe(
      `target.id eq "${APP_ID}" and (eventType sw "application." or eventType sw "group.application_assignment.")`,
    );
  });

  it('refuses an id that could escape the filter, without a request', async () => {
    const makeApiRequest = vi.fn();
    const { getAppActivityPage } = createAppDetailOperations(makeFakeCore({ makeApiRequest }));
    expect(await getAppActivityPage('0oaFAKE" or target.id pr', null, NOW)).toEqual({
      outcome: 'failed',
    });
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
    const { getAppActivityPage } = createAppDetailOperations(makeFakeCore({ makeApiRequest }));

    const first = await getAppActivityPage(APP_ID, null, NOW);
    expect(first.outcome).toBe('read');
    const next = first.outcome === 'read' ? first.value.next : null;
    expect(next).not.toBeNull();
    expect(first.outcome === 'read' && first.value.events).toEqual([event]);

    await getAppActivityPage(APP_ID, next, NOW);
    expect(makeApiRequest.mock.calls[1][0]).toBe(next);
  });

  it('drops an event that fails validation and keeps the rest', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const good = {
      uuid: 'FAKEuuid1',
      published: '2026-11-03T10:00:00.000Z',
      eventType: 'application.lifecycle.update',
    };
    const { getAppActivityPage } = createAppDetailOperations(
      makeFakeCore({
        makeApiRequest: vi.fn().mockResolvedValue(ok([good, { uuid: 'FAKEuuid2' }])),
      }),
    );
    const result = await getAppActivityPage(APP_ID, null, NOW);
    expect(result.outcome === 'read' && result.value.events.map((e) => e.uuid)).toEqual([
      'FAKEuuid1',
    ]);
  });

  it('reads a 403 as forbidden and a 500 as failed', async () => {
    const run = async (response: unknown) =>
      createAppDetailOperations(
        makeFakeCore({ makeApiRequest: vi.fn().mockResolvedValue(response) }),
      ).getAppActivityPage(APP_ID, null, NOW);
    expect(await run(refused)).toEqual({ outcome: 'forbidden' });
    expect(await run(broken)).toEqual({ outcome: 'failed' });
  });
});
