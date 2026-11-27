/**
 * @module sidepanel/components/groups/detail/useRemoveDeprovisioned.test
 * @description Tests for the group-detail rung's bulk cleanup on the shared
 * write flow.
 *
 * Retargeted from the hook it replaced (an in-flight flag plus an error line
 * read off the rung's result bus) case by case:
 *
 * - "calls the facade operation with the group id and clears the flag" → the
 *   flow measures, confirms, runs the removal for this group, and settles.
 * - "still refreshes the roster when the operation rejects, and says so" →
 *   unchanged in substance: `onDone` runs and the error is stated.
 * - "keeps the operation's error line, and ignores its non-error chatter" → a
 *   refusal is a typed miss on the outcome; successes are not misses.
 * - "ignores results reported while its own run is not in flight" → removed:
 *   its subject, the result-bus subscription, no longer exists; the outcome is
 *   the verb's own return value, so no other operation can be read as it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useRemoveDeprovisioned } from './useRemoveDeprovisioned';
import { resetRunDock } from '../../selection/run/runDock';
import { RUN_FAILURE_COPY } from '../../selection/run/useVerbRun';
import { RemovalRefused } from '../../../hooks/useOktaApi/groupCleanup';
import type { VerbApi } from '../../../selection/verbs/types';
import type { OktaUser } from '../../../../shared/types';

const GROUP = { id: '00gFAKEgroup00001', name: 'Engineering - All' };
const ACTOR = { kind: 'resolved' as const, email: 'admin@example.com' };

const user = (id: string): OktaUser =>
  ({
    id,
    status: 'DEPROVISIONED',
    profile: {
      login: `${id}@example.com`,
      email: `${id}@example.com`,
      firstName: 'U',
      lastName: id,
    },
  }) as OktaUser;

const measureDeprovisioned = vi.fn();
const removeDeprovisionedMembers = vi.fn();

function mount(onDone: () => void = vi.fn()) {
  const api = { measureDeprovisioned, removeDeprovisionedMembers } as unknown as VerbApi;
  return renderHook(() => useRemoveDeprovisioned({ group: GROUP, api, onDone }));
}

beforeEach(() => {
  vi.clearAllMocks();
  resetRunDock();
  measureDeprovisioned.mockResolvedValue({
    kind: 'measured',
    groupName: GROUP.name,
    users: [user('00u1'), user('00u2'), user('00u3')],
    actor: ACTOR,
  });
});

describe('useRemoveDeprovisioned', () => {
  it('measures, confirms, removes for this group, and refreshes the roster once', async () => {
    removeDeprovisionedMembers.mockResolvedValue({
      results: ['00u1', '00u2', '00u3'].map((id, index) => ({
        item: user(id),
        index,
        status: 'fulfilled',
        value: user(id),
      })),
      cancelled: false,
      stoppedByError: false,
    });
    const onDone = vi.fn();
    const { result } = mount(onDone);

    act(() => result.current.start());
    await waitFor(() => expect(result.current.run.stage).toBe('confirm'));
    // The confirm quotes what the measurement counted.
    expect(result.current.run.preflight?.cost).toEqual({ requests: 3, writes: 3 });
    expect(removeDeprovisionedMembers).not.toHaveBeenCalled();

    act(() => result.current.run.confirm());
    await waitFor(() => expect(result.current.run.stage).toBe('results'));

    expect(removeDeprovisionedMembers.mock.calls[0]?.[0]).toBe(GROUP.id);
    expect(result.current.run.outcome?.status).toBe('done');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('still refreshes the roster when the operation rejects, and says so', async () => {
    removeDeprovisionedMembers.mockRejectedValue(new Error('network died'));
    const onDone = vi.fn();
    const { result } = mount(onDone);

    act(() => result.current.start());
    await waitFor(() => expect(result.current.run.stage).toBe('confirm'));
    act(() => result.current.run.confirm());
    await waitFor(() => expect(result.current.run.stage).toBe('results'));

    // A fixed sentence for the stage, never the thrown text.
    expect(result.current.run.error).toBe(RUN_FAILURE_COPY.running);
    expect(result.current.run.failedAt).toBe('running');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('lists a 403 by reason, the members after it as not sent, and offers no retry', async () => {
    removeDeprovisionedMembers.mockResolvedValue({
      results: [
        { item: user('00u1'), index: 0, status: 'fulfilled', value: user('00u1') },
        {
          item: user('00u2'),
          index: 1,
          status: 'rejected',
          error: new RemovalRefused({ success: false, status: 403, error: 'Forbidden' }),
        },
        { item: user('00u3'), index: 2, status: 'skipped' },
      ],
      cancelled: false,
      stoppedByError: true,
    });
    const { result } = mount();

    act(() => result.current.start());
    await waitFor(() => expect(result.current.run.stage).toBe('confirm'));
    act(() => result.current.run.confirm());
    await waitFor(() => expect(result.current.run.stage).toBe('results'));

    const outcome = result.current.run.outcome;
    expect(outcome?.summary).toBe('Removed 1 of 3. Stopped at a 403, so 1 was not sent.');
    expect(outcome?.misses?.map((miss) => [miss.subject.id, miss.reason])).toEqual([
      ['00u2', 'forbidden'],
      ['00u3', 'halted'],
    ]);
    // Past a permissions wall a retry hits the same wall.
    expect(outcome?.retryNotSent).toBeUndefined();
    expect(outcome?.detail?.rows).toHaveLength(3);
  });

  it('refuses an app group at the confirm, offering nothing to run', async () => {
    measureDeprovisioned.mockResolvedValue({ kind: 'app-group', groupName: 'Salesforce Users' });
    const { result } = mount();

    act(() => result.current.start());
    await waitFor(() => expect(result.current.run.stage).toBe('confirm'));

    expect(result.current.run.preflight?.refusal?.code).toBe('not-allowed');
    expect(result.current.run.preflight?.items).toBe(0);
  });

  it('blocks the write and offers a retry when the measurement fails', async () => {
    measureDeprovisioned.mockRejectedValueOnce(new Error('Failed to fetch group members'));
    const { result } = mount();

    act(() => result.current.start());
    await waitFor(() => expect(result.current.run.failedAt).toBe('measuring'));
    act(() => result.current.run.retry());
    await waitFor(() => expect(result.current.run.stage).toBe('confirm'));
    expect(removeDeprovisionedMembers).not.toHaveBeenCalled();
  });
});
