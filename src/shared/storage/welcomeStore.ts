/**
 * @module shared/storage/welcomeStore
 * @description Whether the side panel's first-run welcome has been dismissed.
 *
 * One boolean under one `chrome.storage.local` key. It is written only by an
 * explicit button (`docs/guide.md`): closing the panel, or connecting to an org,
 * does not count as having read it. The ⌘K "Show the welcome screen again"
 * command clears it.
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
  } catch (error) {
    log.error('Failed to read welcome flag', error);
    return false;
  }
}

/** Record that the reader dismissed the welcome. */
export async function markWelcomeSeen(): Promise<void> {
  try {
    await chrome.storage.local.set({ [WELCOME_SEEN_STORAGE_KEY]: true });
  } catch (error) {
    log.error('Failed to write welcome flag', error);
  }
}

/** Forget the dismissal, so the welcome shows on the panel's next mount. */
export async function resetWelcomeSeen(): Promise<void> {
  try {
    await chrome.storage.local.remove(WELCOME_SEEN_STORAGE_KEY);
  } catch (error) {
    log.error('Failed to clear welcome flag', error);
  }
}
