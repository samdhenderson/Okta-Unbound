/**
 * @module sidepanel/hooks/useSessionRecheck
 * @description When a page probe lands while the Okta tab is held as signed out,
 * ask the scheduler once whether its session is answering again.
 *
 * The scheduler clears a tab's expired session only when a later request for that
 * tab succeeds (`docs/scheduler.md`). Signing back in reloads the tab and re-probes
 * the page, but a probe talks to the content script, not to Okta, and a signed-out
 * panel sends no Okta request of its own — so without this, nothing would ever
 * succeed and "Signed out" would stay up. This hook supplies that one request: a
 * cheap authenticated read through the ordinary scheduled path, whose success the
 * scheduler's existing logic turns into "resumed". A 401 leaves the tab expired.
 *
 * It fires only when a probe **lands** (the tab reloaded or navigated and answered),
 * never when the expiry first appears, so a dead session is not re-asked on its own.
 * It reads the page-context engine's landed-probe count rather than registering a
 * tab listener of its own: the engine is the panel's one tab listener.
 */

import { useEffect, useRef } from 'react';
import { useOktaApi } from './useOktaApi';
import { useSessionExpiry } from './useSessionExpiry';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('useSessionRecheck');

/** The page-context fields this hook reads. */
export interface SessionRecheckInput {
  /** The Okta tab the panel is driving, or `null`. */
  targetTabId: number | null;
  /** The engine's count of probes that have landed since mount. */
  landedProbes: number;
}

/**
 * Send one scheduled authenticated read each time a page probe lands while the
 * target tab's session is held as expired.
 *
 * @param input - The page context's tab and landed-probe count.
 */
export function useSessionRecheck({ targetTabId, landedProbes }: SessionRecheckInput): void {
  const expired = useSessionExpiry(targetTabId);
  const { makeApiRequest } = useOktaApi({ targetTabId });
  const seen = useRef(landedProbes);

  useEffect(() => {
    if (landedProbes === seen.current) return;
    seen.current = landedProbes;
    if (!expired) return;

    // Settled, not thrown, on a 401: the scheduler reads the outcome itself.
    makeApiRequest('/api/v1/users/me', {
      reason: 'Check the Okta session after the tab answered again',
      priority: 'high',
    }).catch(() => {
      // Throws: a chrome.runtime.sendMessage to the background; no Okta text. Fixed string only.
      log.debug('Session recheck could not be scheduled');
    });
  }, [landedProbes, expired, makeApiRequest]);
}
