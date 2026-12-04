/**
 * Tests for the app detail rung's reads: the three-valued outcome of each, the
 * scope count's walk and plan.
 */
import { describe, it, expect, vi } from 'vitest';
import { makeFakeCore } from '@/test/factories/coreApi';
import { createAppDetailOperations } from './appDetailOperations';

const APP_ID = '0oaFAKEacmecrm';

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

describe('listAppAssignees', () => {
  it('keeps each person’s id, app username and scope across pages, under a plan', async () => {
    const makeApiRequest = vi
      .fn()
      .mockImplementation((url: string) =>
        Promise.resolve(
          url.endsWith('limit=200')
            ? ok(
                [{ id: '00uFAKE1', scope: 'USER', credentials: { userName: 'one@example.com' } }],
                `<https://example.okta.com/api/v1/apps/${APP_ID}/users?after=00uFAKE1>; rel="next"`,
              )
            : ok([{ id: '00uFAKE2', scope: 'GROUP' }]),
        ),
      );
    const withPlan = vi.fn(
      async (_name: string, _legs: unknown, run: (handle: unknown) => Promise<unknown>) =>
        run({ planId: 'fake-plan', refine: vi.fn() }),
    );
    const { listAppAssignees } = createAppDetailOperations(
      makeFakeCore({ makeApiRequest, withPlan }),
    );
    expect(await listAppAssignees(APP_ID)).toEqual({
      outcome: 'read',
      value: [
        { id: '00uFAKE1', userName: 'one@example.com', scope: 'USER' },
        { id: '00uFAKE2', userName: null, scope: 'GROUP' },
      ],
    });
    for (const call of makeApiRequest.mock.calls) {
      expect(call[1]).toMatchObject({ planId: 'fake-plan' });
    }
  });

  it('returns no partial list when a page is refused', async () => {
    const makeApiRequest = vi
      .fn()
      .mockResolvedValueOnce(
        ok(
          [{ id: '00uFAKE1', scope: 'USER' }],
          `<https://example.okta.com/api/v1/apps/${APP_ID}/users?after=00uFAKE1>; rel="next"`,
        ),
      )
      .mockResolvedValueOnce(refused);
    const { listAppAssignees } = createAppDetailOperations(makeFakeCore({ makeApiRequest }));
    expect(await listAppAssignees(APP_ID)).toEqual({ outcome: 'forbidden' });
  });
});
