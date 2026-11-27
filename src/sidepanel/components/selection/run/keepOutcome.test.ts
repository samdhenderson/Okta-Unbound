/**
 * @module sidepanel/components/selection/run/keepOutcome.test
 * @description What a finished run leaves in History: ids and codes, never the
 * names the dialog showed.
 */
import { describe, expect, it } from 'vitest';
import { keptOutcomeOf } from './keepOutcome';
import { MAX_KEPT_MISSES } from '../../../../shared/undoTypes';
import type { VerbOutcome } from '../../../selection/verbs/types';

const ran = (overrides: Partial<VerbOutcome> = {}): VerbOutcome => ({
  status: 'partly-done',
  summary: 'Removed 1 of 2 memberships.',
  runId: 'run_1',
  tally: { total: 2, done: 1 },
  misses: [
    {
      subject: { id: '00uFAKE1', label: 'Ada Example' },
      target: { id: '00gFAKE1', label: 'Engineering' },
      reason: 'forbidden',
    },
  ],
  ...overrides,
});

describe('keptOutcomeOf', () => {
  it('keeps ids and codes, and drops every name the dialog showed', () => {
    const kept = keptOutcomeOf(ran());
    expect(kept).toEqual({
      status: 'partly-done',
      total: 2,
      done: 1,
      misses: [{ subject: '00uFAKE1', target: '00gFAKE1', reason: 'forbidden' }],
      notKept: 0,
    });
    expect(JSON.stringify(kept)).not.toMatch(/Ada|Engineering|Removed/);
  });

  it('keeps at most the bound, and counts the rest', () => {
    const misses = Array.from({ length: MAX_KEPT_MISSES + 7 }, (_, index) => ({
      subject: { id: `00u${index}` },
      reason: 'stopped' as const,
    }));
    const kept = keptOutcomeOf(ran({ misses, tally: { total: 200, done: 0 } }));
    expect(kept?.misses).toHaveLength(MAX_KEPT_MISSES);
    expect(kept?.notKept).toBe(7);
  });

  it('keeps nothing for a run that recorded no History entry', () => {
    expect(keptOutcomeOf(ran({ runId: undefined }))).toBeNull();
    expect(keptOutcomeOf(ran({ status: 'refused' }))).toBeNull();
  });
});
