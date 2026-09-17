/**
 * @module sidepanel/components/groups/detail/useRemoveDeprovisioned.test
 * @description Tests for the group-detail rung's bulk-cleanup run state.
 *
 * The removal itself belongs to `useOktaApi/groupCleanup` and has its own suite,
 * and is passed in here as a stub operation — the hook no longer mounts a client
 * of its own, it is handed the rung's one. Under test are this hook's three
 * jobs: the in-flight flag, the error captured off the rung's result channel,
 * and `onDone` running on the failure path too — that last is the roster
 * refresh, without which a half-failed run leaves members Okta has already
 * dropped on screen.
 *
 * The rung's channel carries every operation the shared client runs, so the
 * fourth job is the subscription window: results are this verb's error only
 * while this verb's run is in flight.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useRemoveDeprovisioned } from './useRemoveDeprovisioned';
import type { OperationResult } from '../../../hooks/useOktaApi/types';
import type { OperationResultListener } from '../../../hooks/useOperationResultBus';

const removeDeprovisioned = vi.fn<(groupId: string) => Promise<void>>();

/**
 * A stand-in for the rung's result bus, so a test can play a line back down the
 * channel the shared client reports on.
 */
const listeners = new Set<OperationResultListener>();
const subscribeToResults = (listener: OperationResultListener): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const emit = (result: OperationResult): void => {
  for (const listener of [...listeners]) listener(result);
};

const GROUP_ID = '00gFAKEgroup00001';

function mount(onDone: () => void = vi.fn()) {
  return renderHook(() =>
    useRemoveDeprovisioned({
      groupId: GROUP_ID,
      api: { removeDeprovisioned },
      subscribeToResults,
      onDone,
    }),
  );
}

describe('useRemoveDeprovisioned', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listeners.clear();
  });

  it('calls the facade operation with the group id and clears the flag when it settles', async () => {
    let release!: () => void;
    removeDeprovisioned.mockReturnValue(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const onDone = vi.fn();
    const { result } = mount(onDone);

    expect(result.current.isRemoving).toBe(false);

    act(() => result.current.run());
    expect(removeDeprovisioned).toHaveBeenCalledWith(GROUP_ID);
    expect(result.current.isRemoving).toBe(true);
    expect(onDone).not.toHaveBeenCalled();

    await act(async () => {
      release();
    });

    expect(result.current.isRemoving).toBe(false);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  /*
    A rejection has to be caught, not merely `void`-ed: `.finally()` re-raises,
    so leaving it uncaught is an unhandled rejection in the panel. And since a
    throw never reached the result channel, the confirm modal would otherwise
    show no reason at all — hence the fallback line.
  */
  it('still refreshes the roster when the operation rejects, and says so', async () => {
    removeDeprovisioned.mockRejectedValue(new Error('network died'));
    const onDone = vi.fn();
    const { result } = mount(onDone);

    act(() => result.current.run());

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(result.current.isRemoving).toBe(false);
    expect(result.current.error).toMatch(/Removal failed/);
  });

  it("keeps the operation's error line, and ignores its non-error chatter", async () => {
    let release!: () => void;
    removeDeprovisioned.mockReturnValue(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const { result } = mount();

    act(() => result.current.run());

    act(() => {
      emit({ message: 'Found 3 deprovisioned users', type: 'warning' });
      emit({ message: 'Removed: ada@example.com', type: 'success' });
    });
    expect(result.current.error).toBeNull();

    act(() => {
      emit({ message: '403 Forbidden: grace@example.com', type: 'error' });
    });
    expect(result.current.error).toBe('403 Forbidden: grace@example.com');

    await act(async () => {
      release();
    });

    // A fresh run starts from a clean slate rather than showing the last one's failure.
    await act(async () => {
      result.current.run();
    });
    expect(result.current.error).toBeNull();
  });

  /*
    The rung has one client, so this channel also carries the bulk profile
    verb's failures, the membership proof's, and the comparison's. Listening
    outside its own run would let one of those be reported as "the removal
    failed" — which the private client this hook used to mount made impossible.
  */
  it('ignores results reported while its own run is not in flight', async () => {
    removeDeprovisioned.mockResolvedValue(undefined);
    const { result } = mount();

    act(() => {
      emit({ message: 'A different operation failed', type: 'error' });
    });
    expect(result.current.error).toBeNull();

    await act(async () => {
      result.current.run();
    });

    act(() => {
      emit({ message: 'A later, unrelated failure', type: 'error' });
    });
    expect(result.current.error).toBeNull();
  });
});
