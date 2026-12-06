/**
 * @module background/rateLimitThreshold
 * @description Learns each connected org's rate-limit warning threshold once and hands it to the
 * global `ApiScheduler`, so the cooldown trigger is the number the org chose rather than a
 * hardcoded default.
 *
 * @remarks
 * - Costs at most one request per org per browser session. The result, including a failure, is
 *   memoised in `chrome.storage.session`, which survives worker suspension and dies with the
 *   browser. A 403 is a stable answer because Rate Limit Settings is a Super Admin surface.
 * - The probe goes through `scheduleRequest` like every other Okta call.
 * - Nothing here logs a response body.
 *
 * @see docs/scheduler.md
 */

import type { ApiScheduler } from '../shared/scheduler/apiScheduler';
import {
  WARNING_THRESHOLD_ENDPOINT,
  minRemainingFromWarningThreshold,
  parseWarningThreshold,
} from '../shared/scheduler/rateLimitSettings';
import { createLogger } from '../shared/utils/logger';
import { oktaOriginOf } from '../shared/utils/oktaUrl';

const log = createLogger('RateLimitThreshold');

/** `chrome.storage.session` key holding one org's resolved threshold. */
function storageKey(origin: string): string {
  return `rateLimitThreshold:${origin}`;
}

/**
 * What a completed probe recorded for an org: the percentage-remaining to cool
 * down at, or `null` when the org did not give a usable answer.
 */
type MemoisedThreshold = { minRemaining: number | null };

/**
 * Probes in flight per origin, so a burst against a cold org issues one probe and
 * a second caller (a snapshot sync arriving behind an interactive request) can
 * await the same answer rather than start work on the default.
 */
const inFlight = new Map<string, Promise<void>>();

/**
 * Resolve the Okta origin a tab is on, parsed and validated by `oktaOriginOf` so a
 * tab that navigated elsewhere can never key an entry.
 *
 * @returns The origin, or `null` when the tab is gone or is not an Okta tab.
 */
async function originOfTab(tabId: number): Promise<string | null> {
  try {
    const tab = await chrome.tabs.get(tabId);
    return oktaOriginOf(tab.url);
  } catch {
    return null;
  }
}

/** Read this org's memoised probe result, or `null` when it has not run. */
async function readMemo(origin: string): Promise<MemoisedThreshold | null> {
  try {
    const key = storageKey(origin);
    const stored = await chrome.storage.session.get([key]);
    const value = stored[key] as MemoisedThreshold | undefined;
    if (!value || typeof value !== 'object') return null;
    const { minRemaining } = value;
    if (minRemaining === null) return { minRemaining: null };
    return typeof minRemaining === 'number' ? { minRemaining } : null;
  } catch {
    // Session storage being unavailable is not worth failing a request over;
    // it just means the probe runs again.
    return null;
  }
}

/** Record this org's probe result for the rest of the browser session. */
async function writeMemo(origin: string, memo: MemoisedThreshold): Promise<void> {
  try {
    await chrome.storage.session.set({ [storageKey(origin)]: memo });
  } catch {
    // Same: a memo we could not write costs a repeat probe, nothing more.
  }
}

/** Ask the org for its warning threshold and apply the implied cooldown trigger. */
async function probe(scheduler: ApiScheduler, origin: string, tabId: number): Promise<void> {
  let minRemaining: number | null = null;
  let code = 'rate_limit_threshold_unusable';

  try {
    const result = await scheduler.scheduleRequest(
      WARNING_THRESHOLD_ENDPOINT,
      'GET',
      undefined,
      tabId,
      'low',
      'Read org rate-limit threshold',
    );

    if (!result.success) {
      // 403 is the expected answer for an admin who is not a Super Admin, and
      // is not an error: the default threshold simply stands.
      code = 'rate_limit_threshold_unavailable';
      log.info('Org rate-limit threshold not readable', { code, status: result.status });
    } else {
      const warningThreshold = parseWarningThreshold(result.data);
      if (warningThreshold === null) {
        log.warn('Org rate-limit threshold was not usable', { code });
      } else {
        minRemaining = minRemainingFromWarningThreshold(warningThreshold);
        code = 'rate_limit_threshold_applied';
        log.info('Org rate-limit threshold applied', { code, warningThreshold, minRemaining });
      }
    }
  } catch {
    // A transport failure says nothing about the setting, so it is memoised the
    // same as any other unusable answer.
    code = 'rate_limit_threshold_failed';
    log.warn('Org rate-limit threshold probe failed', { code });
  }

  if (minRemaining !== null) scheduler.setMinRemainingThreshold(minRemaining);
  await writeMemo(origin, { minRemaining });
}

/**
 * Make sure the scheduler is using this org's threshold, probing for it once.
 *
 * Safe to call on every inbound request: a memoised org re-applies its stored
 * value, and an in-flight probe is joined rather than duplicated. An interactive
 * request must not wait on it, so `scheduleApiRequest` discards the promise: a request
 * must not be failed or delayed by an optional refinement of the backoff policy. The
 * background snapshot walk, with no user waiting, awaits it so its first fan-out never
 * dispatches on the default threshold.
 *
 * @returns A promise that **never rejects** and settles once the org's answer (or its
 * absence) is applied.
 */
export function ensureRateLimitThreshold(scheduler: ApiScheduler, tabId: number): Promise<void> {
  return (async () => {
    const origin = await originOfTab(tabId);
    if (origin === null) return;

    const memo = await readMemo(origin);
    if (memo !== null) {
      // Re-applied, not assumed: a worker that suspended and woke has a fresh
      // scheduler holding the configured default again.
      if (memo.minRemaining !== null) scheduler.setMinRemainingThreshold(memo.minRemaining);
      return;
    }

    const running = inFlight.get(origin);
    if (running) return running;
    const run = probe(scheduler, origin, tabId).finally(() => {
      inFlight.delete(origin);
    });
    inFlight.set(origin, run);
    return run;
  })().catch(() => undefined);
}

/**
 * Test seam: clears the in-flight probes. Production never needs it, because
 * `chrome.storage.session` is per browser session.
 */
export function resetRateLimitThresholdMemo(): void {
  inFlight.clear();
}
