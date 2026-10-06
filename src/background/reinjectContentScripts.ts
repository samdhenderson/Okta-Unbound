/**
 * @module background/reinjectContentScripts
 * @description Re-inject the manifest-declared content scripts into already-open
 * Okta tabs after an install or update, which Chrome does not do on its own.
 *
 * Files and match patterns are read back from `chrome.runtime.getManifest()`, so
 * injection uses the built script paths and can never reach beyond the tabs the
 * manifest already matches.
 *
 * @see `src/content/index.ts` for the matching double-injection guard
 */

import { createLogger } from '../shared/utils/logger';

const log = createLogger('Background');

/**
 * Re-inject every manifest-declared content script into the open tabs it matches.
 *
 * Per-tab failures are non-fatal: a discarded or mid-navigation tab is skipped
 * without affecting the others, and no matching tabs is a clean no-op. Only tab
 * ids and outcomes are logged, never URLs or page content.
 *
 * @returns Resolves once every matched tab has been attempted.
 */
export async function reinjectContentScripts(): Promise<void> {
  const entries = chrome.runtime.getManifest().content_scripts ?? [];

  if (entries.length === 0) {
    log.debug('No content scripts declared; nothing to re-inject');
    return;
  }

  for (const entry of entries) {
    const files = entry.js ?? [];
    const matches = entry.matches ?? [];

    if (files.length === 0 || matches.length === 0) {
      log.debug('Skipping content script entry with no files or matches');
      continue;
    }

    let tabs: chrome.tabs.Tab[];
    try {
      tabs = await chrome.tabs.query({ url: matches });
    } catch {
      // Throws: chrome.tabs.query failures only. Fixed string only (D-187).
      log.warn('Tab query for content script re-injection failed');
      continue;
    }

    for (const tab of tabs) {
      const tabId = tab.id;
      if (typeof tabId !== 'number') continue;

      try {
        await chrome.scripting.executeScript({ target: { tabId }, files });
        log.debug('Re-injected content script', { tabId });
      } catch {
        // Expected for discarded tabs, tabs mid-navigation, and pages Chrome
        // refuses to script. Tab id only — never the URL.
        log.debug('Content script re-injection skipped for tab', { tabId });
      }
    }
  }
}
