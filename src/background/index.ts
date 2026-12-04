/**
 * @module background/index
 * @description MV3 service worker: owns the global API scheduler, relays its state
 * to the side panel, persists tab state, and runs the retention/cleanup alarms.
 *
 * Security boundary: every message is dropped unless `sender.id` is this
 * extension, and any action that drives authenticated Okta traffic or touches
 * tab state is rejected when it originates from a tab (a content script).
 *
 * @see {@link ApiScheduler}
 * @see {@link TabStateManager}
 */

import { auditStore } from '../shared/storage/auditStore';
import { ApiScheduler } from '../shared/scheduler/apiScheduler';
import { MAX_PACE_PER_MINUTE } from '../shared/scheduler/plan';
import { OperationCancelledError } from '../shared/scheduler/cancellation';
import { TabStateManager } from '../shared/tabState/tabStateManager';
import type { SchedulerStateChangedMessage, UpdateOperationPlanMessage } from '../shared/types';
import { createLogger } from '../shared/utils/logger';
import { isOktaUrl } from '../shared/utils/oktaUrl';
import { createLazyThrottledRelay } from './throttledRelay';
import { reinjectContentScripts } from './reinjectContentScripts';
import { syncSnapshot } from './snapshotBridge';
import { ensureRateLimitThreshold } from './rateLimitThreshold';
import { startSnapshotScheduler } from './snapshotScheduler';
import { crossesMinorVersion } from './guideOnUpdate';
import { openGuide, type GuideEntryChapter } from '../shared/guide';

const log = createLogger('Background');

/** Open a guide chapter without holding up the caller; a failure is logged, not thrown. */
function openGuideInBackground(chapter: GuideEntryChapter): void {
  openGuide(chapter).catch((error) => {
    log.error(`Opening the guide at ${chapter} failed`, error);
  });
}

log.info('Service worker started');

const globalScheduler = new ApiScheduler({
  // Ten seats overall, at most four to any one Okta rate-limit bucket (the only
  // thing Okta meters), so a snapshot fan-out cannot starve a user's click.
  maxConcurrent: 10,
  maxConcurrentPerBucket: 4,
  minRemainingThreshold: 10, // Cooldown at 10% remaining
  cooldownDuration: 30000, // 30 seconds fallback
  retryDelay: 2000,
  maxRetries: 3,
  requestTimeout: 30000,
});

log.info('Global API scheduler initialized');

// Throttled so a burst of settled requests cannot flood the runtime messaging
// channel: status transitions flush immediately, volume-only changes (queue
// length, metrics counters) coalesce into one trailing send per window. Lazy, so
// the state and metrics snapshots are built only for the sends that happen,
// not for every change the window coalesces away.
const relaySchedulerState = createLazyThrottledRelay<SchedulerStateChangedMessage>(
  () => ({
    action: 'schedulerStateChanged',
    state: globalScheduler.getState(),
    metrics: globalScheduler.getMetrics(),
  }),
  (message) => {
    chrome.runtime.sendMessage(message).catch(() => {
      // No listeners when the side panel is closed.
    });
  },
  { isUrgent: (previous) => previous.state.status !== globalScheduler.getStatus() },
);

globalScheduler.onStateDirty(relaySchedulerState);

// A closed tab's session can never answer again: drop any expiry the scheduler
// holds for it, or "signed out" for a tab that no longer exists is published forever.
chrome.tabs.onRemoved.addListener((tabId) => globalScheduler.forgetTab(tabId));

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_PRIORITIES = new Set(['interactive', 'high', 'normal', 'low']);
/** Bounds a `reason` string so a malformed/huge value can't bloat the request audit log. */
const MAX_REASON_LENGTH = 80;

/**
 * Validate a `scheduleApiRequest` message: endpoint must be a same-origin
 * single-`/` path (no absolute or protocol-relative URLs), method and priority
 * must come from the closed allow-lists, `tabId` must be an integer,
 * `reason` must be a short string, and `logQuery` must be a boolean.
 */
function isValidScheduleRequest(request: {
  endpoint?: unknown;
  tabId?: unknown;
  method?: unknown;
  priority?: unknown;
  reason?: unknown;
  logQuery?: unknown;
}): boolean {
  if (
    typeof request.endpoint !== 'string' ||
    !request.endpoint.startsWith('/') ||
    request.endpoint.startsWith('//')
  ) {
    return false;
  }
  if (typeof request.tabId !== 'number' || !Number.isInteger(request.tabId)) {
    return false;
  }
  if (request.method !== undefined && !ALLOWED_METHODS.has(String(request.method).toUpperCase())) {
    return false;
  }
  if (request.priority !== undefined && !ALLOWED_PRIORITIES.has(String(request.priority))) {
    return false;
  }
  if (
    request.reason !== undefined &&
    (typeof request.reason !== 'string' || request.reason.length > MAX_REASON_LENGTH)
  ) {
    return false;
  }
  if (request.logQuery !== undefined && typeof request.logQuery !== 'boolean') {
    return false;
  }
  return true;
}

/** Bounds a plan `name` the same way `reason` is bounded, and for the same reason. */
const MAX_PLAN_NAME_LENGTH = 80;
/** Bounds an opaque plan id, which is only ever compared, never parsed. */
const MAX_PLAN_ID_LENGTH = 64;
/** Mirrors `MAX_LEGS_PER_PLAN`; rejected here so an oversized message is never even unpacked. */
const MAX_PLAN_LEGS = 16;
const PLAN_OPS = new Set(['declare', 'refine', 'complete', 'cancel']);
const ESTIMATE_KINDS = new Set(['exact', 'atLeast', 'unknown']);

/** Structural check for one declared or refined estimate. */
function isValidPlanEstimate(estimate: unknown): boolean {
  if (typeof estimate !== 'object' || estimate === null) return false;
  const { kind, requests } = estimate as { kind?: unknown; requests?: unknown };
  if (typeof kind !== 'string' || !ESTIMATE_KINDS.has(kind)) return false;
  if (kind === 'unknown') return true;
  return typeof requests === 'number' && Number.isFinite(requests) && requests >= 0;
}

/** Structural check for a leg's declared pace cap (`PlanLegInput.maxPerMinute`). */
function isValidPace(maxPerMinute: unknown): boolean {
  return (
    typeof maxPerMinute === 'number' &&
    Number.isInteger(maxPerMinute) &&
    maxPerMinute >= 1 &&
    maxPerMinute <= MAX_PACE_PER_MINUTE
  );
}

/**
 * Validate an `updateOperationPlan` message. Every string is length-capped and
 * every leg endpoint is held to the same same-origin single-`/` shape
 * `isValidScheduleRequest` enforces.
 */
function isValidPlanUpdate(request: {
  op?: unknown;
  planId?: unknown;
  name?: unknown;
  tabId?: unknown;
  legs?: unknown;
  endpoint?: unknown;
  estimate?: unknown;
}): request is UpdateOperationPlanMessage {
  if (typeof request.op !== 'string' || !PLAN_OPS.has(request.op)) return false;
  if (
    typeof request.planId !== 'string' ||
    request.planId.length === 0 ||
    request.planId.length > MAX_PLAN_ID_LENGTH
  ) {
    return false;
  }

  const isPlainPath = (value: unknown): boolean =>
    typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');

  if (request.op === 'declare') {
    if (
      typeof request.name !== 'string' ||
      request.name.length === 0 ||
      request.name.length > MAX_PLAN_NAME_LENGTH
    ) {
      return false;
    }
    if (typeof request.tabId !== 'number' || !Number.isInteger(request.tabId)) return false;
    if (!Array.isArray(request.legs) || request.legs.length === 0) return false;
    if (request.legs.length > MAX_PLAN_LEGS) return false;

    return request.legs.every((leg: unknown) => {
      if (typeof leg !== 'object' || leg === null) return false;
      const { endpoint, method, estimate, maxPerMinute } = leg as {
        endpoint?: unknown;
        method?: unknown;
        estimate?: unknown;
        maxPerMinute?: unknown;
      };
      if (!isPlainPath(endpoint)) return false;
      if (method !== undefined && !ALLOWED_METHODS.has(String(method).toUpperCase())) return false;
      if (maxPerMinute !== undefined && !isValidPace(maxPerMinute)) return false;
      return isValidPlanEstimate(estimate);
    });
  }

  if (request.op === 'refine') {
    return isPlainPath(request.endpoint) && isValidPlanEstimate(request.estimate);
  }

  // 'complete' and 'cancel' need nothing beyond a plan id.
  return true;
}

/**
 * Validate a `syncSnapshot` message before it can drive a walk of the org. The
 * origin must be a parsed Okta host (`shared/utils/oktaUrl`) because it scopes
 * the IndexedDB rows; `tabId` selects the content script that performs the fetches.
 */
function isValidSyncSnapshotRequest(request: {
  origin?: unknown;
  tabId?: unknown;
  force?: unknown;
}): boolean {
  if (typeof request.origin !== 'string' || !isOktaUrl(request.origin)) return false;
  if (request.force !== undefined && typeof request.force !== 'boolean') return false;
  return typeof request.tabId === 'number' && Number.isInteger(request.tabId);
}

/**
 * Drop an action that must come from an extension page (the side panel) rather
 * than a tab; extension pages have no `sender.tab`, a content script always does.
 *
 * @returns `true` when the message came from a tab and was answered with an
 * error, so the caller can `return true` to close the channel.
 */
function rejectIfFromTab(
  sender: chrome.runtime.MessageSender,
  action: string,
  sendResponse: (response: { success: false; error: string }) => void,
): boolean {
  if (sender.tab) {
    sendResponse({ success: false, error: `${action} not allowed from tabs` });
    return true;
  }
  return false;
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Only this extension's own contexts are trusted senders.
  if (sender.id !== chrome.runtime.id) {
    log.warn('Ignoring message from foreign sender');
    return false;
  }

  log.debug('Received message', { action: request.action });

  switch (request.action) {
    case 'scheduleApiRequest':
      // A content script must never be able to drive authenticated Okta calls.
      if (rejectIfFromTab(sender, 'scheduleApiRequest', sendResponse)) {
        return true;
      }

      if (!request.endpoint || !request.tabId) {
        sendResponse({ success: false, error: 'Missing endpoint or tabId' });
        return true;
      }

      if (!isValidScheduleRequest(request)) {
        sendResponse({ success: false, error: 'Invalid scheduleApiRequest message' });
        return true;
      }

      // Once per org per browser session. Not awaited: this request must not
      // wait on, or be failed by, an optional refinement of the backoff policy.
      void ensureRateLimitThreshold(globalScheduler, request.tabId);

      globalScheduler
        .scheduleRequest(
          request.endpoint,
          request.method || 'GET',
          request.body,
          request.tabId,
          request.priority || 'normal',
          request.reason,
          typeof request.planId === 'string' ? request.planId : undefined,
          request.logQuery,
        )
        .then((result) => {
          sendResponse(result);
        })
        .catch((error) => {
          sendResponse({
            success: false,
            error: error.message || 'Request failed',
            // A stop, typed, so the panel never reads it off the message.
            ...(error instanceof OperationCancelledError ? { cancelled: true } : {}),
          });
        });

      return true; // Keep message channel open for async response

    case 'updateOperationPlan': {
      // Same sender posture as `scheduleApiRequest`.
      if (rejectIfFromTab(sender, 'updateOperationPlan', sendResponse)) {
        return true;
      }

      if (!isValidPlanUpdate(request)) {
        sendResponse({ success: false, error: 'Invalid updateOperationPlan message' });
        return true;
      }

      switch (request.op) {
        case 'declare':
          sendResponse({
            success: globalScheduler.declarePlan({
              id: request.planId,
              name: request.name,
              tabId: request.tabId,
              legs: request.legs,
            }),
          });
          break;
        case 'refine':
          globalScheduler.refinePlan(request.planId, request.endpoint, request.estimate);
          sendResponse({ success: true });
          break;
        case 'complete':
          globalScheduler.completePlan(request.planId);
          sendResponse({ success: true });
          break;
        default:
          sendResponse({ success: true, dropped: globalScheduler.cancelPlan(request.planId) });
          break;
      }

      return true;
    }

    case 'syncSnapshot':
      // Same sender posture as `scheduleApiRequest`: this drives authenticated
      // Okta traffic.
      if (rejectIfFromTab(sender, 'syncSnapshot', sendResponse)) {
        return true;
      }

      if (!isValidSyncSnapshotRequest(request)) {
        sendResponse({ success: false, error: 'Invalid syncSnapshot message' });
        return true;
      }

      syncSnapshot(
        globalScheduler,
        request.origin,
        request.tabId,
        Date.now(),
        request.force === true,
      )
        .then((outcomes) => {
          // A walk that failed mid-way resolves rather than throwing, so
          // "did every collection finish" is the success verdict.
          const failed = outcomes.find((outcome) => !outcome.complete);
          sendResponse({
            success: !failed,
            // Okta's own error summary: shown, never logged.
            error: failed?.error,
            // Counts and completion flags only — the rows themselves are read
            // back from IndexedDB by the panel, never messaged.
            outcomes: outcomes.map((outcome) => ({
              collection: outcome.collection,
              mode: outcome.mode,
              complete: outcome.complete,
              written: outcome.written,
              // Relayed so a 401/403 can be told apart from any other
              // failure (D-068, D-166). `null` when the walk succeeded.
              status: outcome.status ?? null,
            })),
          });
        })
        .catch((error) => {
          sendResponse({ success: false, error: error?.message || 'Snapshot sync failed' });
        });

      return true; // Keep message channel open for async response

    case 'getSchedulerState':
      sendResponse({ success: true, state: globalScheduler.getState() });
      return true;

    case 'getSchedulerMetrics':
      sendResponse({ success: true, metrics: globalScheduler.getMetrics() });
      return true;

    case 'pauseScheduler':
      // Scheduler control is side-panel-only.
      if (rejectIfFromTab(sender, 'pauseScheduler', sendResponse)) {
        return true;
      }
      globalScheduler.pause();
      sendResponse({ success: true });
      return true;

    case 'resumeScheduler':
      // Scheduler control is side-panel-only.
      if (rejectIfFromTab(sender, 'resumeScheduler', sendResponse)) {
        return true;
      }
      globalScheduler.resume();
      sendResponse({ success: true });
      return true;

    case 'clearSchedulerQueue':
      // Scheduler control is side-panel-only.
      if (rejectIfFromTab(sender, 'clearSchedulerQueue', sendResponse)) {
        return true;
      }
      globalScheduler.clearQueue();
      sendResponse({ success: true });
      return true;

    case 'saveTabState':
      // Tab-state persistence is side-panel-only: a content script must not be
      // able to read or write another tab's UI state.
      if (rejectIfFromTab(sender, 'saveTabState', sendResponse)) {
        return true;
      }
      if (!request.tabName || !request.state) {
        sendResponse({ success: false, error: 'Missing tabName or state' });
        return true;
      }

      TabStateManager.saveTabState(request.tabName, request.state, request.options)
        .then(() => {
          sendResponse({ success: true });
        })
        .catch((error) => {
          sendResponse({ success: false, error: error.message });
        });

      return true;

    case 'loadTabState':
      // Tab-state persistence is side-panel-only.
      if (rejectIfFromTab(sender, 'loadTabState', sendResponse)) {
        return true;
      }
      if (!request.tabName) {
        sendResponse({ success: false, error: 'Missing tabName' });
        return true;
      }

      TabStateManager.loadTabState(request.tabName)
        .then((state) => {
          sendResponse({ success: true, state });
        })
        .catch((error) => {
          sendResponse({ success: false, error: error.message });
        });

      return true;

    case 'clearTabState':
      // Tab-state persistence is side-panel-only.
      if (rejectIfFromTab(sender, 'clearTabState', sendResponse)) {
        return true;
      }
      if (!request.tabName) {
        sendResponse({ success: false, error: 'Missing tabName' });
        return true;
      }

      TabStateManager.clearTabState(request.tabName)
        .then(() => {
          sendResponse({ success: true });
        })
        .catch((error) => {
          sendResponse({ success: false, error: error.message });
        });

      return true;

    default:
      return false;
  }
});

chrome.runtime.onInstalled.addListener((details) => {
  const version = chrome.runtime.getManifest().version;

  if (details.reason === 'install') {
    log.info('Extension installed successfully');

    chrome.storage.sync.set({
      version,
      operationDelay: 100,
    });

    setupAuditRetentionAlarm();
    openGuideInBackground('welcome');
  }

  if (details.reason === 'update') {
    const previousVersion = details.previousVersion;
    log.info(`Extension updated from ${previousVersion} to ${version}`);

    setupAuditRetentionAlarm();
    // Only a minor or major release has something new to read on the roadmap.
    if (crossesMinorVersion(previousVersion, version)) {
      openGuideInBackground('roadmap');
    }
  }

  // An install or update orphans the content script in every already-open Okta
  // tab without injecting the new one, so the panel reads "Disconnected" until
  // the tab is reloaded. `chrome_update` / `shared_module_update` don't replace
  // our scripts, so they are skipped.
  if (details.reason === 'install' || details.reason === 'update') {
    reinjectContentScripts().catch((error) => {
      log.error('Content script re-injection failed', error);
    });
  }

  chrome.contextMenus.create({
    id: 'openSidebar',
    title: 'Open Unbound for Okta',
    contexts: ['page'],
    documentUrlPatterns: [
      'https://*.okta.com/*',
      'https://*.oktapreview.com/*',
      'https://*.okta-emea.com/*',
    ],
  });
});

chrome.action.onClicked.addListener((tab) => {
  log.debug('Extension icon clicked', { tabId: tab.id });

  if (tab.url && isOktaUrl(tab.url)) {
    chrome.sidePanel.open({ windowId: tab.windowId });
    log.debug('Side panel opened');
  } else {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: '/assets/icons/icon128.png',
      title: 'Unbound for Okta',
      message: 'Please navigate to an Okta page to use this extension.',
    });
    log.debug('Notification shown - not on Okta page');
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'openSidebar' && tab?.windowId) {
    chrome.sidePanel.open({ windowId: tab.windowId });
    log.debug('Side panel opened from context menu');
  }
});

/** Daily alarm that prunes audit logs past the configured retention window. */
function setupAuditRetentionAlarm(): void {
  chrome.alarms.create('auditRetentionCleanup', {
    periodInMinutes: 24 * 60, // Every 24 hours
    when: getNextMidnight(),
  });
  log.debug('Audit retention alarm created');
}

function getNextMidnight(): number {
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return tomorrow.getTime();
}

/**
 * Create the hourly alarm that prunes expired persisted tab states. An alarm
 * (rather than `setInterval`) lets the MV3 service worker suspend between runs.
 */
function setupTabStateCleanupAlarm(): void {
  chrome.alarms.create('tabStateCleanup', { periodInMinutes: 60 });
  log.debug('Tab state cleanup alarm created');
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'auditRetentionCleanup') {
    log.debug('Running audit retention cleanup');

    try {
      const settings = await auditStore.getSettings();
      const retentionDays = settings.retentionDays || 90;

      await auditStore.clearOldLogs(retentionDays);

      log.debug('Audit retention cleanup completed', { retentionDays });
    } catch (error) {
      log.error('Audit retention cleanup failed', error);
    }
  }

  if (alarm.name === 'tabStateCleanup') {
    log.debug('Running tab state cleanup');

    try {
      await TabStateManager.cleanupExpiredStates();
      log.debug('Tab state cleanup completed');
    } catch (error) {
      log.error('Failed to cleanup expired tab states', error);
    }
  }
});

setupAuditRetentionAlarm();
setupTabStateCleanupAlarm();

// Opportunistic: the background cannot fetch Okta, so this only notices when a
// live Okta tab makes a sync possible.
startSnapshotScheduler(globalScheduler);
