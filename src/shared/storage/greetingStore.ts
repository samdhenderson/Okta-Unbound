/**
 * @module shared/storage/greetingStore
 * @description Whether the first-run show — the panel top's intro, then the
 * concierge's typed greeting — has played.
 *
 * One boolean under one `chrome.storage.local` key for both halves, written
 * when the greeting ends or is skipped (ADR-0012: once, then never again unless asked). The ⌘K
 * "Replay the welcome" command clears it. Separate from
 * {@link module:shared/storage/welcomeStore}, which records an explicit choice
 * about the guide invitation rather than something the panel did.
 */
import { createLogger } from '../utils/logger';

const log = createLogger('GreetingStore');

/** `chrome.storage.local` key holding the played flag. */
export const GREETING_PLAYED_STORAGE_KEY = 'okta_unbound_greeting_played';

/** Whether the greeting has played. A read failure counts as not played. */
export async function readGreetingPlayed(): Promise<boolean> {
  try {
    const stored = await chrome.storage.local.get(GREETING_PLAYED_STORAGE_KEY);
    return stored[GREETING_PLAYED_STORAGE_KEY] === true;
  } catch {
    // Throws: chrome.storage.local failures only. Fixed string only (D-187).
    log.error('Failed to read greeting flag');
    return false;
  }
}

/** Record that the greeting has played. */
export async function markGreetingPlayed(): Promise<void> {
  try {
    await chrome.storage.local.set({ [GREETING_PLAYED_STORAGE_KEY]: true });
  } catch {
    // Throws: chrome.storage.local failures only. Fixed string only (D-187).
    log.error('Failed to write greeting flag');
  }
}

/** Forget that it played, so it plays again on Home's next appearance. */
export async function resetGreetingPlayed(): Promise<void> {
  try {
    await chrome.storage.local.remove(GREETING_PLAYED_STORAGE_KEY);
  } catch {
    // Throws: chrome.storage.local failures only. Fixed string only (D-187).
    log.error('Failed to clear greeting flag');
  }
}
