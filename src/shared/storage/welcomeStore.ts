/**
 * @module shared/storage/welcomeStore
 * @description Whether the reader has answered Home's invitation to the user
 * guide — the welcome a new reader sees above Home's tasks.
 *
 * One boolean under one `chrome.storage.local` key. It is written only by an
 * explicit button (`docs/guide.md`): closing the panel, or connecting to an org,
 * does not count as having read it. The ⌘K "Replay the welcome" command clears
 * it. The key predates Home's invitation — it was the full-panel welcome screen's —
 * and is kept so a reader who dismissed that screen is not invited again.
 */
import { createLogger } from '../utils/logger';

const log = createLogger('WelcomeStore');

/** `chrome.storage.local` key holding the dismissed flag. */
export const WELCOME_SEEN_STORAGE_KEY = 'okta_unbound_welcome_seen';

/** Whether the welcome has been dismissed. A read failure counts as not seen. */
export async function readWelcomeSeen(): Promise<boolean> {
  try {
    const stored = await chrome.storage.local.get(WELCOME_SEEN_STORAGE_KEY);
    return stored[WELCOME_SEEN_STORAGE_KEY] === true;
  } catch {
    // Throws: chrome.storage.local failures only. Fixed string only (D-187).
    log.error('Failed to read welcome flag');
    return false;
  }
}

/** Record that the reader dismissed the welcome. */
export async function markWelcomeSeen(): Promise<void> {
  try {
    await chrome.storage.local.set({ [WELCOME_SEEN_STORAGE_KEY]: true });
  } catch {
    // Throws: chrome.storage.local failures only. Fixed string only (D-187).
    log.error('Failed to write welcome flag');
  }
}

/** Forget the dismissal, so the welcome shows on the panel's next mount. */
export async function resetWelcomeSeen(): Promise<void> {
  try {
    await chrome.storage.local.remove(WELCOME_SEEN_STORAGE_KEY);
  } catch {
    // Throws: chrome.storage.local failures only. Fixed string only (D-187).
    log.error('Failed to clear welcome flag');
  }
}
