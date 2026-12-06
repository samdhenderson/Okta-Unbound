/**
 * @module sidepanel/contexts/ProgressContext
 * @description Centralized progress tracking for bulk operations: operation name,
 * counts, API-call tally, and the shared cancellation token operation loops check
 * between iterations.
 *
 * @remarks
 * - There is one cancellation token per provider. The control callbacks keep stable
 *   identities, so `throwIfCancelled` can be threaded into a memoized transport.
 * - {@link useProgress} throws outside a provider. {@link useProgressOptional} returns
 *   `undefined` instead, for code that only optionally takes part in global progress.
 */

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from 'react';
import { createCancellation } from '../../shared/scheduler/cancellation';
import type { BatchProgress } from '../../shared/scheduler/runBatch';

/** The current state of an ongoing operation. */
export interface ProgressState {
  isLoading: boolean;
  /** Items processed so far. */
  current: number;
  total: number;
  /** Human-readable status message. */
  message: string;
  /** e.g. "Removing Users". */
  operationName?: string;
  /** API calls made during the operation. */
  apiCalls?: number;
  /** Epoch millis the operation started, for the duration readout. */
  startTime?: number;
  /** Whether the user may cancel. */
  canCancel?: boolean;
  /** True from the moment the user cancels until the operation unwinds. */
  isCancelling?: boolean;
  /** Items settled successfully in the current batch operation. */
  completed?: number;
  /** Items currently in flight in the current batch operation. */
  active?: number;
  /** Items settled with an error in the current batch operation. */
  failed?: number;
}

/** Progress state plus the controls that drive it. */
interface ProgressContextType {
  progress: ProgressState;
  /** Begin a new progress-tracked operation, resetting any prior cancellation. */
  startProgress: (
    operationName: string,
    message: string,
    total?: number,
    canCancel?: boolean,
  ) => void;
  /** Update the current operation's counts and message. */
  updateProgress: (current: number, total?: number, message?: string, apiCalls?: number) => void;
  /**
   * Report a batch operation's live counts (total / completed / active / failed).
   * Rolls `current` up to `completed + failed` so the progress bar stays correct.
   */
  updateBatch: (progress: BatchProgress, message?: string) => void;
  incrementApiCalls: () => void;
  /** Mark the operation complete and reset state. */
  completeProgress: () => void;
  /**
   * Trip the shared cancellation token, so operation loops stop between iterations
   * via {@link ProgressContextType.throwIfCancelled}, and flag `isCancelling` for
   * the UI. Callers that own the request queue drain it separately.
   */
  cancel: () => void;
  /**
   * Throw {@link OperationCancelledError} if the current operation was cancelled.
   * Stable identity across renders, so it is safe to thread into memoized transports.
   */
  throwIfCancelled: () => void;
  /**
   * Clear a prior cancel so the next operation runs. `startProgress` and
   * `completeProgress` already reset; call this from operation entry points that
   * do not drive the global progress bar.
   */
  resetCancellation: () => void;
  /** Whether the current operation has been cancelled. */
  isCancelled: boolean;
}

const ProgressContext = createContext<ProgressContextType | undefined>(undefined);

/** Provides progress tracking state and controls to the subtree. */
export const ProgressProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [progress, setProgress] = useState<ProgressState>({
    isLoading: false,
    current: 0,
    total: 100,
    message: '',
  });

  // One cancellation token per provider, held in a ref so the control callbacks
  // keep stable identities — `useOktaApi` threads `throwIfCancelled` into a
  // memoized transport.
  const cancellationRef = useRef(createCancellation());
  const [isCancelled, setIsCancelled] = useState(false);

  const startProgress = useCallback(
    (operationName: string, message: string, total: number = 100, canCancel: boolean = true) => {
      cancellationRef.current.reset();
      setIsCancelled(false);
      setProgress({
        isLoading: true,
        current: 0,
        total,
        message,
        operationName,
        apiCalls: 0,
        startTime: Date.now(),
        canCancel,
        isCancelling: false,
        completed: 0,
        active: 0,
        failed: 0,
      });
    },
    [],
  );

  const updateBatch = useCallback((batch: BatchProgress, message?: string) => {
    setProgress((prev) => ({
      ...prev,
      isLoading: true,
      total: batch.total,
      completed: batch.completed,
      active: batch.active,
      failed: batch.failed,
      current: batch.completed + batch.failed,
      message: message ?? prev.message,
    }));
  }, []);

  const updateProgress = useCallback(
    (current: number, total?: number, message?: string, apiCalls?: number) => {
      setProgress((prev) => ({
        ...prev,
        isLoading: true,
        current,
        total: total ?? prev.total,
        message: message ?? prev.message,
        apiCalls: apiCalls ?? prev.apiCalls,
      }));
    },
    [],
  );

  const incrementApiCalls = useCallback(() => {
    setProgress((prev) => ({
      ...prev,
      apiCalls: (prev.apiCalls || 0) + 1,
    }));
  }, []);

  const completeProgress = useCallback(() => {
    cancellationRef.current.reset();
    setIsCancelled(false);
    setProgress({
      isLoading: false,
      current: 0,
      total: 100,
      message: '',
      completed: 0,
      active: 0,
      failed: 0,
    });
  }, []);

  const cancel = useCallback(() => {
    cancellationRef.current.cancel();
    setIsCancelled(true);
    setProgress((prev) => ({ ...prev, isCancelling: true }));
  }, []);

  const throwIfCancelled = useCallback(() => {
    cancellationRef.current.throwIfCancelled();
  }, []);

  const resetCancellation = useCallback(() => {
    cancellationRef.current.reset();
    setIsCancelled(false);
    setProgress((prev) => (prev.isCancelling ? { ...prev, isCancelling: false } : prev));
  }, []);

  const contextValue = useMemo(
    () => ({
      progress,
      startProgress,
      updateProgress,
      updateBatch,
      incrementApiCalls,
      completeProgress,
      cancel,
      throwIfCancelled,
      resetCancellation,
      isCancelled,
    }),
    [
      progress,
      startProgress,
      updateProgress,
      updateBatch,
      incrementApiCalls,
      completeProgress,
      cancel,
      throwIfCancelled,
      resetCancellation,
      isCancelled,
    ],
  );

  return <ProgressContext.Provider value={contextValue}>{children}</ProgressContext.Provider>;
};

/**
 * Access progress state and controls.
 *
 * @throws If called outside a {@link ProgressProvider}.
 */
export const useProgress = (): ProgressContextType => {
  const context = useContext(ProgressContext);
  if (!context) {
    throw new Error('useProgress must be used within a ProgressProvider');
  }
  return context;
};

/**
 * Access the progress context if one is mounted, else `undefined`. Never throws,
 * so utilities that only optionally participate in global progress can call it
 * outside a provider. `useOktaApi` falls back to a local cancellation token.
 */
export const useProgressOptional = (): ProgressContextType | undefined =>
  useContext(ProgressContext);
