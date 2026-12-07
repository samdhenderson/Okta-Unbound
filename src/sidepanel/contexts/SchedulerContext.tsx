/**
 * @module sidepanel/contexts/SchedulerContext
 * @description Read-through view of the background `ApiScheduler`: mirrors
 * {@link SchedulerState} and {@link SchedulerMetrics} into the side panel and
 * exposes pause/resume/clear controls.
 *
 * @remarks
 * - State is fetched once on mount and then kept current by the background's
 *   `schedulerStateChanged` push messages. There is no polling.
 * - Cooldown countdowns tick locally in `useActivityBar` off the absolute
 *   `cooldownEndsAt` timestamp.
 *
 * @see docs/scheduler.md
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  ReactNode,
} from 'react';
import type { SchedulerState, SchedulerMetrics } from '../../shared/scheduler/types';
import type { SchedulerStateChangedMessage } from '../../shared/types';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('SchedulerContext');

/**
 * Value exposed by {@link SchedulerContext}: the latest scheduler snapshot plus
 * controls for the background queue.
 */
interface SchedulerContextType {
  /** Latest scheduler state (queue, cooldown, pause flag), or `null` before the first fetch. */
  state: SchedulerState | null;
  /** Latest throughput/rate-limit metrics, or `null` before the first fetch. */
  metrics: SchedulerMetrics | null;
  /** Ask the background scheduler to pause processing, then re-read state. */
  pause: () => Promise<void>;
  /** Ask the background scheduler to resume processing, then re-read state. */
  resume: () => Promise<void>;
  /** Drop all queued requests in the background scheduler, then re-read state. */
  clearQueue: () => Promise<void>;
  /**
   * Cancel one declared operation: drop only the queued requests carrying that
   * `planId` and refuse any more, leaving every other operation running.
   */
  cancelPlan: (planId: string) => Promise<void>;
  /** Force an immediate re-fetch of {@link SchedulerContextType.state}. */
  refreshState: () => Promise<void>;
  /** Force an immediate re-fetch of {@link SchedulerContextType.metrics}. */
  refreshMetrics: () => Promise<void>;
}

const SchedulerContext = createContext<SchedulerContextType | undefined>(undefined);

/**
 * Provides scheduler state and controls to the side panel: one fetch on mount,
 * then `schedulerStateChanged` push messages keep queue depth and cooldown current.
 */
export const SchedulerProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<SchedulerState | null>(null);
  const [metrics, setMetrics] = useState<SchedulerMetrics | null>(null);

  const refreshState = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'getSchedulerState',
      });

      if (response.success) {
        setState(response.state);
      }
    } catch {
      // Throws: a chrome.runtime.sendMessage to the background (and the state refresh after it); no Okta text. Fixed string only.
      log.error('Failed to fetch scheduler state');
    }
  }, []);

  const refreshMetrics = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'getSchedulerMetrics',
      });

      if (response.success) {
        setMetrics(response.metrics);
      }
    } catch {
      // Throws: a chrome.runtime.sendMessage to the background (and the state refresh after it); no Okta text. Fixed string only.
      log.error('Failed to fetch scheduler metrics');
    }
  }, []);

  // One fetch on mount; live updates arrive via the push listener below.
  useEffect(() => {
    // An async IIFE, to avoid the setState-in-effect warning.
    (async () => {
      await refreshState();
      await refreshMetrics();
    })();
  }, [refreshState, refreshMetrics]);

  // The broadcast carries a metrics snapshot alongside the state, so the
  // failed/coalesced counters stay live rather than freezing at mount time.
  useEffect(() => {
    const listener = (
      message: Partial<SchedulerStateChangedMessage> & { action?: string },
      sender: chrome.runtime.MessageSender,
    ) => {
      // Only the extension's own background broadcasts this; a tab never does.
      if (sender?.id !== chrome.runtime.id || sender?.tab) return;
      if (message.action === 'schedulerStateChanged') {
        setState(message.state ?? null);
        if (message.metrics) {
          setMetrics(message.metrics);
        }
      }
    };

    chrome.runtime.onMessage.addListener(listener);

    return () => {
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, []);

  const pause = useCallback(async () => {
    try {
      await chrome.runtime.sendMessage({ action: 'pauseScheduler' });
      await refreshState();
    } catch {
      // Throws: a chrome.runtime.sendMessage to the background (and the state refresh after it); no Okta text. Fixed string only.
      log.error('Failed to pause scheduler');
    }
  }, [refreshState]);

  const resume = useCallback(async () => {
    try {
      await chrome.runtime.sendMessage({ action: 'resumeScheduler' });
      await refreshState();
    } catch {
      // Throws: a chrome.runtime.sendMessage to the background (and the state refresh after it); no Okta text. Fixed string only.
      log.error('Failed to resume scheduler');
    }
  }, [refreshState]);

  const clearQueue = useCallback(async () => {
    try {
      await chrome.runtime.sendMessage({ action: 'clearSchedulerQueue' });
      await refreshState();
    } catch {
      // Throws: a chrome.runtime.sendMessage to the background (and the state refresh after it); no Okta text. Fixed string only.
      log.error('Failed to clear queue');
    }
  }, [refreshState]);

  const cancelPlan = useCallback(
    async (planId: string) => {
      try {
        await chrome.runtime.sendMessage({
          action: 'updateOperationPlan',
          op: 'cancel',
          planId,
        });
        await refreshState();
      } catch {
        // Throws: a chrome.runtime.sendMessage to the background (and the state refresh after it); no Okta text. Fixed string only.
        log.error('Failed to cancel operation');
      }
    },
    [refreshState],
  );

  // Every callback above is `useCallback`-stable, so a parent re-render does not
  // mint a fresh context object.
  const contextValue = useMemo(
    () => ({
      state,
      metrics,
      pause,
      resume,
      clearQueue,
      cancelPlan,
      refreshState,
      refreshMetrics,
    }),
    [state, metrics, pause, resume, clearQueue, cancelPlan, refreshState, refreshMetrics],
  );

  return <SchedulerContext.Provider value={contextValue}>{children}</SchedulerContext.Provider>;
};

/**
 * Access the scheduler state and controls.
 *
 * @returns The `SchedulerContextType` value from the nearest {@link SchedulerProvider}.
 * @throws If called outside a {@link SchedulerProvider}.
 */
export const useScheduler = (): SchedulerContextType => {
  const context = useContext(SchedulerContext);
  if (!context) {
    throw new Error('useScheduler must be used within a SchedulerProvider');
  }
  return context;
};

/**
 * The scheduler's published state, or `null` outside a {@link SchedulerProvider}.
 *
 * For a leaf hook that only reacts to scheduler state (the after-sign-in reload)
 * and must not make every surface that hosts it (a story, a test, the guide)
 * mount a provider. A caller that drives the scheduler uses {@link useScheduler}.
 */
export const useSchedulerStateIfMounted = (): SchedulerState | null =>
  useContext(SchedulerContext)?.state ?? null;
