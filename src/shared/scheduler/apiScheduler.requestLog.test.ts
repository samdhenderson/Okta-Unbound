/**
 * Tests for what the scheduler hands the persisted request log
 * (`shared/requestLog`) when a request settles: the caller's `logQuery` flag
 * travels with the request, so a query the caller asked to withhold never
 * reaches `recordRequest` without that instruction.
 *
 * `recordRequest` is mocked so the assertion is on the scheduler's hand-off,
 * not on storage; `requestLog.test.ts` pins what the log does with the flag.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { recordRequest } from '../requestLog';
import { ApiScheduler } from './apiScheduler';

vi.mock('../requestLog', () => ({
  recordRequest: vi.fn(),
  flushAllPending: vi.fn(async () => {}),
}));

let scheduler: ApiScheduler;
const sendMessage = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  (chrome as unknown as { tabs: { sendMessage: typeof sendMessage } }).tabs = { sendMessage };
  sendMessage.mockResolvedValue({ success: true, data: [] });
});

afterEach(() => {
  scheduler?.stop();
});

describe('ApiScheduler request-log hand-off', () => {
  it('passes logQuery: false through to recordRequest', async () => {
    scheduler = new ApiScheduler();

    await scheduler.scheduleRequest(
      '/api/v1/users?search=profile.department%20eq%20%22Finance%22',
      'GET',
      undefined,
      1,
      'normal',
      'Preview a group rule',
      undefined,
      false,
    );

    expect(recordRequest).toHaveBeenCalledTimes(1);
    expect(vi.mocked(recordRequest).mock.calls[0][0]).toMatchObject({
      endpoint: '/api/v1/users?search=profile.department%20eq%20%22Finance%22',
      logQuery: false,
    });
  });

  it('leaves logQuery absent when the caller did not set it', async () => {
    scheduler = new ApiScheduler();

    await scheduler.scheduleRequest('/api/v1/groups?limit=200', 'GET', undefined, 1);

    expect(vi.mocked(recordRequest).mock.calls[0][0].logQuery).toBeUndefined();
  });

  it('withholds the query when a withheld caller joins an unflagged in-flight GET', async () => {
    scheduler = new ApiScheduler();
    let release: (v: unknown) => void = () => {};
    sendMessage.mockImplementationOnce(
      () => new Promise((resolve) => (release = () => resolve({ success: true, data: [] }))),
    );
    const endpoint = '/api/v1/users?search=profile.department%20eq%20%22Finance%22';

    const leader = scheduler.scheduleRequest(endpoint, 'GET', undefined, 1);
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
    const joiner = scheduler.scheduleRequest(
      endpoint,
      'GET',
      undefined,
      1,
      'normal',
      'Preview a group rule',
      undefined,
      false,
    );
    release(undefined);
    await Promise.all([leader, joiner]);

    expect(recordRequest).toHaveBeenCalledTimes(1);
    expect(vi.mocked(recordRequest).mock.calls[0][0].logQuery).toBe(false);
  });
});
