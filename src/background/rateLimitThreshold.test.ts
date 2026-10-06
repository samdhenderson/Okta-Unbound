/**
 * Tests for the org rate-limit threshold probe: one request per org per browser
 * session, a 403 leaving the configured default in place, and a memoised answer
 * re-applied after a worker suspension rather than re-asked.
 *
 * `ApiScheduler` is faked to its two used methods so these assert the probe's own
 * decisions rather than the scheduler's queueing.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ensureRateLimitThreshold, resetRateLimitThresholdMemo } from './rateLimitThreshold';
import { WARNING_THRESHOLD_ENDPOINT } from '../shared/scheduler/rateLimitSettings';
import type { ApiScheduler } from '../shared/scheduler/apiScheduler';

const ORIGIN = 'https://example.okta.com';
const TAB_ID = 7;

const scheduleRequest = vi.fn();
const setMinRemainingThreshold = vi.fn();

/** A scheduler stub carrying only what the probe touches. */
const scheduler = () => ({ scheduleRequest, setMinRemainingThreshold }) as unknown as ApiScheduler;

/** `chrome.storage.session` backed by a real Map so the memo actually memoises. */
const session = new Map<string, unknown>();

/** Let the probe's un-awaited async chain settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.clearAllMocks();
  session.clear();
  resetRateLimitThresholdMemo();

  (globalThis as unknown as { chrome: unknown }).chrome = {
    tabs: { get: vi.fn(async () => ({ url: `${ORIGIN}/admin/dashboard` })) },
    storage: {
      session: {
        get: vi.fn(async (keys: string[]) => {
          const out: Record<string, unknown> = {};
          for (const key of keys) if (session.has(key)) out[key] = session.get(key);
          return out;
        }),
        set: vi.fn(async (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) session.set(key, value);
        }),
      },
    },
  };
});

describe('ensureRateLimitThreshold', () => {
  it('resolves only once the answer is applied, so an awaiting walk never runs on the default', async () => {
    scheduleRequest.mockResolvedValue({ success: true, data: { warningThreshold: 60 } });

    // No `settle()`: the promise itself is the signal.
    await ensureRateLimitThreshold(scheduler(), TAB_ID);

    expect(setMinRemainingThreshold).toHaveBeenCalledWith(45);
  });

  it('lets a second caller await the in-flight probe rather than return early', async () => {
    let answer!: (value: unknown) => void;
    scheduleRequest.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    void ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();
    let joinedSettled = false;
    const joined = ensureRateLimitThreshold(scheduler(), TAB_ID).then(() => {
      joinedSettled = true;
    });
    await settle();
    expect(joinedSettled).toBe(false);

    answer({ success: true, data: { warningThreshold: 60 } });
    await joined;
    expect(scheduleRequest).toHaveBeenCalledTimes(1);
    expect(setMinRemainingThreshold).toHaveBeenCalledWith(45);
  });

  it('memoises a 403 once per session even when awaited', async () => {
    scheduleRequest.mockResolvedValue({ success: false, status: 403, error: 'Forbidden' });

    await ensureRateLimitThreshold(scheduler(), TAB_ID);
    await ensureRateLimitThreshold(scheduler(), TAB_ID);

    expect(scheduleRequest).toHaveBeenCalledTimes(1);
    expect(setMinRemainingThreshold).not.toHaveBeenCalled();
  });

  it('reads the org setting and applies the implied cooldown trigger', async () => {
    scheduleRequest.mockResolvedValue({ success: true, data: { warningThreshold: 90 } });

    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();

    expect(scheduleRequest).toHaveBeenCalledTimes(1);
    const [endpoint, method, body, tabId, priority] = scheduleRequest.mock.calls[0];
    expect(endpoint).toBe(WARNING_THRESHOLD_ENDPOINT);
    expect(method).toBe('GET');
    expect(body).toBeUndefined();
    expect(tabId).toBe(TAB_ID);
    // Low priority: this is a refinement of the backoff policy, and must never
    // sit ahead of the work it exists to protect.
    expect(priority).toBe('low');
    // 90% consumed, less the 5-point margin → cool down at 15% remaining.
    expect(setMinRemainingThreshold).toHaveBeenCalledWith(15);
  });

  it('probes once per org however many requests arrive', async () => {
    scheduleRequest.mockResolvedValue({ success: true, data: { warningThreshold: 60 } });

    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();
    ensureRateLimitThreshold(scheduler(), TAB_ID);
    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();

    expect(scheduleRequest).toHaveBeenCalledTimes(1);
  });

  it('leaves the configured default alone on a 403 — and does not re-probe', async () => {
    // The ordinary answer for an admin whose role is not Super Admin.
    scheduleRequest.mockResolvedValue({ success: false, status: 403, error: 'Forbidden' });

    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();

    expect(setMinRemainingThreshold).not.toHaveBeenCalled();

    // The next browser session asks again.
    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();
    expect(scheduleRequest).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an unusable percentage', { success: true, data: { warningThreshold: 0 } }],
    ['a body of the wrong shape', { success: true, data: { threshold: 90 } }],
    ['no body at all', { success: true, data: null }],
  ])('leaves the configured default alone for %s', async (_name, response) => {
    scheduleRequest.mockResolvedValue(response);

    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();

    expect(setMinRemainingThreshold).not.toHaveBeenCalled();
  });

  it('leaves the configured default alone when the probe throws', async () => {
    scheduleRequest.mockRejectedValue(new Error('worker suspended'));

    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();

    expect(setMinRemainingThreshold).not.toHaveBeenCalled();
  });

  it('re-applies a memoised answer without re-asking, for a woken worker', async () => {
    scheduleRequest.mockResolvedValue({ success: true, data: { warningThreshold: 90 } });

    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();
    expect(scheduleRequest).toHaveBeenCalledTimes(1);

    // A worker that suspended and woke has a fresh scheduler holding the
    // configured default — the memo has to re-apply, not merely suppress.
    setMinRemainingThreshold.mockClear();
    resetRateLimitThresholdMemo(); // clears only the in-flight set, not storage
    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();

    expect(scheduleRequest).toHaveBeenCalledTimes(1);
    expect(setMinRemainingThreshold).toHaveBeenCalledWith(15);
  });

  it('issues nothing for a tab that is not on an Okta origin', async () => {
    (globalThis as unknown as { chrome: { tabs: { get: unknown } } }).chrome.tabs.get = vi.fn(
      async () => ({ url: 'https://evil.example.com/admin' }),
    );

    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();

    expect(scheduleRequest).not.toHaveBeenCalled();
  });

  it('issues nothing when the tab is gone', async () => {
    (globalThis as unknown as { chrome: { tabs: { get: unknown } } }).chrome.tabs.get = vi.fn(
      async () => {
        throw new Error('No tab with id: 7');
      },
    );

    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();

    expect(scheduleRequest).not.toHaveBeenCalled();
  });

  it('never rejects, so an inbound request is never failed by it', async () => {
    scheduleRequest.mockRejectedValue(new Error('boom'));

    // The returned promise resolves even though the probe threw, so neither the
    // message handler (which discards it) nor the snapshot walk (which awaits it)
    // can be failed by it.
    await expect(ensureRateLimitThreshold(scheduler(), TAB_ID)).resolves.toBeUndefined();

    // It still recorded the failure, so it will not re-probe this session.
    expect(setMinRemainingThreshold).not.toHaveBeenCalled();
    ensureRateLimitThreshold(scheduler(), TAB_ID);
    await settle();
    expect(scheduleRequest).toHaveBeenCalledTimes(1);
  });
});
