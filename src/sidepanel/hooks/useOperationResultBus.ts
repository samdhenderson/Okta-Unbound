/**
 * @module sidepanel/hooks/useOperationResultBus
 * @description One `onResult` channel for a rung that owns a single
 * {@link module:sidepanel/hooks/useOktaApi.useOktaApi} client, so more than one surface can
 * listen to the client's operation results.
 *
 * @remarks
 * - `useOktaApi` takes exactly one `onResult` and memoises every operation it returns on that
 *   callback's identity. A rung with several interested surfaces therefore cannot hand each its
 *   own callback, and must not mount a second client to give it one: a second client is a second
 *   `wrapOperation` island, and the ActivityBar's single cancel control could then target the
 *   wrong operation.
 * - The rung hands {@link OperationResultBus.onResult} to its one client, and each interested
 *   surface subscribes. The handler identity never changes, so the client's memoisation is
 *   preserved whatever the listeners do.
 * - Listeners are notified in subscription order and are not filtered: the channel carries every
 *   operation the client runs. A surface that wants only its own operation's results subscribes
 *   for the length of that run rather than for the length of its own life.
 */
import { useCallback, useRef } from 'react';
import type { OperationResult } from './useOktaApi/types';

/** A listener on the rung's operation-result channel. */
export type OperationResultListener = (result: OperationResult) => void;

/** What {@link useOperationResultBus} hands the rung. */
export interface OperationResultBus {
  /**
   * The rung's `onResult`, for its one `useOktaApi` call. Stable for the life
   * of the rung; `useOktaApi` lists it in the deps of the memo that builds
   * every operation it returns.
   */
  onResult: OperationResultListener;
  /**
   * Adds a listener and returns its removal. Stable, so it is safe in a
   * `useCallback` dependency list.
   */
  subscribe: (listener: OperationResultListener) => () => void;
}

/**
 * Creates the rung's single operation-result channel.
 *
 * @returns A stable `onResult` to pass to `useOktaApi`, and a stable `subscribe`
 *   for the surfaces that read results off it.
 */
export function useOperationResultBus(): OperationResultBus {
  // A ref, not state: a bulk operation reports once per item, and putting that
  // stream through `useState` would re-render the whole rung hundreds of times
  // for messages most of it never reads.
  const listeners = useRef(new Set<OperationResultListener>());

  const onResult = useCallback((result: OperationResult) => {
    // Copied before iterating: a listener may unsubscribe itself while being
    // notified (a run settling on its own final message).
    for (const listener of [...listeners.current]) listener(result);
  }, []);

  const subscribe = useCallback((listener: OperationResultListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  return { onResult, subscribe };
}
