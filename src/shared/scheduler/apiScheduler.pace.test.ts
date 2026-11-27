/**
 * Tests for a plan leg's pace cap (`PlanLegInput.maxPerMinute`).
 *
 * A paced plan holds its own requests to the cap per rolling minute in the
 * leg's bucket, and nothing else: other plans and unplanned requests in the
 * same bucket keep draining, and holding never reads as a rate-limit cooldown.
 *
 * Runs under fake timers so a minute can pass without waiting for it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ApiScheduler } from './apiScheduler';
import { PACE_WINDOW_MS } from './plan';

let scheduler: ApiScheduler;
const sendMessage = vi.fn();

/** Endpoints dispatched to the content script, in order. */
function dispatchedEndpoints(): string[] {
  return sendMessage.mock.calls
    .filter((c) => c[1]?.action === 'makeApiRequest')
    .map((c) => c[1].endpoint as string);
}

/** How many dispatched endpoints carry this marker. */
function dispatchedWith(marker: string): number {
  return dispatchedEndpoints().filter((endpoint) => endpoint.includes(marker)).length;
}

/** A transport that answers at once, with plenty of the bucket left. */
function respondHealthy() {
  return vi.fn(async (_tabId: number, msg: { endpoint: string }) => ({
    success: true,
    data: msg.endpoint,
    headers: {
      'x-rate-limit-limit': '100000',
      'x-rate-limit-remaining': '99999',
      'x-rate-limit-reset': String(Math.floor(Date.now() / 1000) + 60),
    },
  }));
}

/** Declare a plan with one apps leg paced at `cap` a minute. */
function declarePaced(id: string, cap: number, requests: number): void {
  scheduler.declarePlan({
    id,
    name: 'Scan assignment profiles',
    tabId: 1,
    legs: [{ endpoint: '/api/v1/apps', estimate: { kind: 'exact', requests }, maxPerMinute: cap }],
  });
}

/** Queue `count` requests for a plan, each a distinct apps page. */
function queuePaced(planId: string, count: number, priority: 'low' | 'interactive' = 'low') {
  for (let i = 0; i < count; i++) {
    void scheduler
      .scheduleRequest(
        `/api/v1/apps/0oaFAKE/users?after=${planId}-${i}`,
        'GET',
        undefined,
        1,
        priority,
        'Scan assignment profiles',
        planId,
      )
      .catch(() => {});
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  (chrome as unknown as { tabs: { sendMessage: typeof sendMessage } }).tabs = { sendMessage };
  sendMessage.mockImplementation(respondHealthy());
});

afterEach(() => {
  scheduler?.stop();
  vi.useRealTimers();
});

describe('ApiScheduler plan pace cap', () => {
  it('holds a paced plan to its cap per rolling minute', async () => {
    scheduler = new ApiScheduler();
    declarePaced('plan-pace', 40, 100);
    queuePaced('plan-pace', 100);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(dispatchedWith('plan-pace')).toBe(40);

    // Still inside the window opened by the first dispatch.
    await vi.advanceTimersByTimeAsync(PACE_WINDOW_MS - 2_000);
    expect(dispatchedWith('plan-pace')).toBe(40);

    // The first minute's dispatches age out; the next forty go.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(dispatchedWith('plan-pace')).toBe(80);

    await vi.advanceTimersByTimeAsync(PACE_WINDOW_MS);
    expect(dispatchedWith('plan-pace')).toBe(100);
  });

  it('lets other plans and unplanned requests in the same bucket keep draining', async () => {
    scheduler = new ApiScheduler();
    declarePaced('plan-pace', 2, 10);
    queuePaced('plan-pace', 10);

    // Queued behind the held plan, in the same bucket.
    for (let i = 0; i < 5; i++) {
      void scheduler
        .scheduleRequest(`/api/v1/apps/0oaFAKE${i}`, 'GET', undefined, 1, 'low')
        .catch(() => {});
    }

    await vi.advanceTimersByTimeAsync(1_000);
    expect(dispatchedWith('plan-pace')).toBe(2);
    expect(dispatchedEndpoints().filter((e) => !e.includes('plan-pace'))).toHaveLength(5);
  });

  it('holds an interactive request of the paced plan too', async () => {
    scheduler = new ApiScheduler();
    declarePaced('plan-pace', 3, 5);
    queuePaced('plan-pace', 5, 'interactive');

    await vi.advanceTimersByTimeAsync(1_000);
    expect(dispatchedWith('plan-pace')).toBe(3);
  });

  it('does not read as a rate-limit cooldown while holding', async () => {
    scheduler = new ApiScheduler();
    declarePaced('plan-pace', 2, 5);
    queuePaced('plan-pace', 5);

    await vi.advanceTimersByTimeAsync(1_000);
    const state = scheduler.getState();

    expect(state.status).not.toBe('cooldown');
    expect(state.cooldownEndsAt).toBeNull();
    expect(state.queueLength).toBe(3);
  });

  it('publishes when the held plan may next dispatch', async () => {
    scheduler = new ApiScheduler();
    declarePaced('plan-pace', 2, 5);
    const start = Date.now();
    queuePaced('plan-pace', 5);

    await vi.advanceTimersByTimeAsync(1_000);
    const [plan] = scheduler.getState().plans;

    expect(plan.legs[0].maxPerMinute).toBe(2);
    expect(plan.pacedUntil).not.toBeNull();
    expect(plan.pacedUntil! - start).toBeGreaterThanOrEqual(PACE_WINDOW_MS);
    expect(plan.pacedUntil! - start).toBeLessThan(PACE_WINDOW_MS + 1_000);
  });

  it('runs a plan that declared no cap unpaced', async () => {
    scheduler = new ApiScheduler();
    scheduler.declarePlan({
      id: 'plan-free',
      name: 'Count app assignments',
      tabId: 1,
      legs: [{ endpoint: '/api/v1/apps', estimate: { kind: 'exact', requests: 30 } }],
    });
    queuePaced('plan-free', 30);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(dispatchedWith('plan-free')).toBe(30);
  });
});
