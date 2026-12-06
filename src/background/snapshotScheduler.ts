/**
 * @module background/snapshotScheduler
 * @description Decides when the org snapshot is topped up. Reach for it to change the triggers
 * or the throttle on background sync attempts.
 *
 * @remarks
 * - The background cannot fetch Okta, so this only notices that a sync is possible and takes
 *   the chance: an Okta tab finishing a navigation, or a periodic `chrome.alarms` tick (which
 *   survives service-worker suspension).
 * - How much to sync is the freshness ladder's decision, not this module's. Its only job is to
 *   keep attempts rare enough that browsing the admin console is not one request per page view.
 *
 * @see {@link module:background/snapshotBridge} for the transport and the origin
 * verification every attempt passes through.
 */

import type { ApiScheduler } from '../shared/scheduler/apiScheduler';
import { syncSnapshot } from './snapshotBridge';
import { oktaOriginOf } from '../shared/utils/oktaUrl';
import { createLogger } from '../shared/utils/logger';

const log = createLogger('SnapshotScheduler');

/** Periodic alarm that re-arms an attempt for any open Okta tab. */
export const SNAPSHOT_SYNC_ALARM = 'snapshotSync';

/**
 * How long an Okta tab must sit still before an attempt is made; one navigation
 * fires several `onUpdated` events, and waiting collapses them into one attempt.
 */
export const TAB_SETTLE_DEBOUNCE_MS = 3_000;

/**
 * The floor between two attempts for the same org; without it every admin-console
 * page view would resolve to a delta and cost a request.
 */
export const MIN_ATTEMPT_INTERVAL_MS = 60_000;

/** How often the alarm re-arms; matches the drift-check cadence. */
export const SNAPSHOT_ALARM_PERIOD_MINUTES = 15;

/** Injected seams, so the policy is testable without Chrome timers. */
export interface SnapshotSchedulerDeps {
  /** The background scheduler every request is routed through. */
  scheduler: ApiScheduler;
  /** Overridden in tests; defaults to the real bridge. */
  sync?: typeof syncSnapshot;
  /** Overridden in tests; defaults to `Date.now`. */
  now?: () => number;
  /** Debounce window; overridden in tests to keep them fast. */
  debounceMs?: number;
}

/** What {@link createSnapshotScheduler} exposes. */
export interface SnapshotSchedulerHandlers {
  /** `chrome.tabs.onUpdated` handler. */
  onTabUpdated: (
    tabId: number,
    changeInfo: chrome.tabs.OnUpdatedInfo,
    tab: chrome.tabs.Tab,
  ) => void;
  /** `chrome.alarms.onAlarm` handler. */
  onAlarm: (alarm: chrome.alarms.Alarm) => Promise<void>;
}

/**
 * Build the trigger policy.
 *
 * @returns Handlers to register, kept separate from registration so a test can
 * drive them directly.
 */
export function createSnapshotScheduler(deps: SnapshotSchedulerDeps): SnapshotSchedulerHandlers {
  const { scheduler } = deps;
  const sync = deps.sync ?? syncSnapshot;
  const now = deps.now ?? (() => Date.now());
  const debounceMs = deps.debounceMs ?? TAB_SETTLE_DEBOUNCE_MS;

  /** Debounce timer per origin, so a burst of navigations collapses into one. */
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** When each origin was last attempted, for the interval floor. */
  const lastAttemptAt = new Map<string, number>();

  /** Take the chance, if it is still a chance and not too soon. */
  async function attempt(origin: string, tabId: number): Promise<void> {
    const at = now();
    const last = lastAttemptAt.get(origin);
    if (last !== undefined && at - last < MIN_ATTEMPT_INTERVAL_MS) return;
    // Stamped before the await, not after: two navigations landing inside the
    // same tick would otherwise both read a stale `last` and both attempt.
    lastAttemptAt.set(origin, at);

    try {
      // Never forced. A background top-up takes the cheapest mode the freshness
      // ladder allows; only a person pressing Refresh gets a full walk.
      await sync(scheduler, origin, tabId, at, false);
    } catch (error) {
      // Routine: the tab may have navigated away between the debounce firing and
      // the origin check, which `syncSnapshot` rejects. Identifiers and outcome
      // codes only — never the tab's URL, which carries the tenant identifier.
      log.debug('Opportunistic snapshot sync did not run', {
        code: 'snapshot_attempt_skipped',
        tabId,
        reason: error instanceof Error ? error.message : 'unknown',
      });
    }
  }

  /** Schedule an attempt for an Okta tab that just settled. */
  function scheduleAttempt(origin: string, tabId: number): void {
    const existing = timers.get(origin);
    if (existing !== undefined) clearTimeout(existing);
    timers.set(
      origin,
      setTimeout(() => {
        timers.delete(origin);
        // Not re-checked here: `syncSnapshot` verifies the tab is still on this
        // origin before issuing anything.
        void attempt(origin, tabId);
      }, debounceMs),
    );
  }

  return {
    onTabUpdated: (tabId, changeInfo, tab) => {
      if (changeInfo.status !== 'complete') return;
      // Hostname-parsed, never substring-matched. A tab with no host permission
      // reports no URL, which is also not an Okta origin.
      const origin = oktaOriginOf(tab.url);
      if (!origin) return;
      scheduleAttempt(origin, tabId);
    },

    onAlarm: async (alarm) => {
      if (alarm.name !== SNAPSHOT_SYNC_ALARM) return;
      const tabs = await chrome.tabs.query({});
      // One attempt per origin, not per tab: several tabs on the same org are
      // routes to the same inventory.
      const byOrigin = new Map<string, number>();
      for (const tab of tabs) {
        const origin = oktaOriginOf(tab.url);
        if (origin && tab.id !== undefined && !byOrigin.has(origin)) {
          byOrigin.set(origin, tab.id);
        }
      }
      if (byOrigin.size === 0) return;
      log.debug('Alarm re-arming snapshot attempts', { origins: byOrigin.size });
      await Promise.all([...byOrigin].map(([origin, tabId]) => attempt(origin, tabId)));
    },
  };
}

/** Register the trigger policy against the real Chrome surfaces. */
export function startSnapshotScheduler(scheduler: ApiScheduler): void {
  const handlers = createSnapshotScheduler({ scheduler });
  chrome.tabs.onUpdated.addListener(handlers.onTabUpdated);
  chrome.alarms.onAlarm.addListener((alarm) => void handlers.onAlarm(alarm));
  chrome.alarms.create(SNAPSHOT_SYNC_ALARM, {
    periodInMinutes: SNAPSHOT_ALARM_PERIOD_MINUTES,
  });
  log.debug('Snapshot scheduler started');
}
