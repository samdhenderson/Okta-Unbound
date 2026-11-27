/**
 * @module sidepanel/selection/verbs/misses.test
 * @description Why an item was not changed, from status codes and batch state
 * only — and which of those reasons a retry may send again.
 */
import { describe, expect, it } from 'vitest';
import { OperationCancelledError } from '../../../shared/scheduler/cancellation';
import { MISS_RETRYABLE, missReasonOfItem, missReasonOfResult } from './misses';
import type { MissReason } from './types';

const failure = (status: number) => ({ success: false as const, status, error: 'any text' });

describe('missReasonOfResult', () => {
  it('reads the reason from the status, never the sentence', () => {
    expect(missReasonOfResult(failure(403))).toBe('forbidden');
    expect(missReasonOfResult(failure(404))).toBe('not-found');
    expect(missReasonOfResult(failure(410))).toBe('not-found');
    expect(missReasonOfResult(failure(401))).toBe('session-expired');
    // Held by the scheduler at a known-ended session: never sent (ADR-0028).
    expect(missReasonOfResult({ ...failure(401), notSent: true })).toBe('signed-out');
    expect(missReasonOfResult(failure(429))).toBe('rate-limited');
    expect(missReasonOfResult(failure(0))).toBe('no-answer');
    expect(missReasonOfResult(failure(500))).toBe('okta-error');
  });
});

describe('missReasonOfItem', () => {
  const item = { item: 'x', index: 0 };

  it('calls a skipped item stopped in a stopped batch, and halted otherwise', () => {
    expect(missReasonOfItem({ ...item, status: 'skipped' }, true)).toBe('stopped');
    expect(missReasonOfItem({ ...item, status: 'skipped' }, false)).toBe('halted');
  });

  // Inverted: a cancellation can reject a request woken from retry backoff
  // after its first attempt was sent, so it is never "not sent" and never
  // offered for retry.
  it('calls any thrown request unknown — a cancellation included, which may follow a send', () => {
    const cancelled = {
      ...item,
      status: 'rejected' as const,
      error: new OperationCancelledError(),
    };
    expect(missReasonOfItem(cancelled, true)).toBe('no-answer');
    const thrown = { ...item, status: 'rejected' as const, error: new Error('port closed') };
    expect(missReasonOfItem(thrown, false)).toBe('no-answer');
  });

  it('is null for an item Okta confirmed', () => {
    const done = {
      ...item,
      status: 'fulfilled' as const,
      value: { success: true as const, status: 204 },
    };
    expect(missReasonOfItem(done as never, false)).toBeNull();
  });
});

describe('MISS_RETRYABLE', () => {
  it('offers again only what was provably never sent: a stop, or a held request', () => {
    const retryable = (Object.keys(MISS_RETRYABLE) as MissReason[]).filter(
      (reason) => MISS_RETRYABLE[reason],
    );
    expect(retryable.sort()).toEqual(['signed-out', 'stopped']);
  });
});
