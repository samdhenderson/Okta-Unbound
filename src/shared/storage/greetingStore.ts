/**
 * @module shared/storage/greetingStore
 * @description Whether the first-run show — the panel top's intro — has played.
 *
 * One boolean under one `chrome.storage.local` key, written when the intro ends or
 * is skipped (ADR-0012: once, then never again unless asked). The ⌘K "Replay the
 * welcome" command clears it. The key and this module's name date from when the
 * show ended in Home's typed greeting (retired 2026-11-28); they are kept so a
 * reader who has seen the show is not shown it again. Separate from
 * {@link module:shared/storage/welcomeStore}, which records an explicit choice
 * about the guide invitation rather than something the panel did.
 */
import { createLogger } from '../utils/logger';

const log = createLogger('GreetingStore');

/** `chrome.storage.local` key holding the played flag. */
export const GREETING_PLAYED_STORAGE_KEY = 'okta_unbound_greeting_played';

/** Whether the intro has played. A read failure counts as not played. */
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

/** Record that the intro has played. */
export async function markGreetingPlayed(): Promise<void> {
  try {
    await chrome.storage.local.set({ [GREETING_PLAYED_STORAGE_KEY]: true });
  } catch {
    // Throws: chrome.storage.local failures only. Fixed string only (D-187).
    log.error('Failed to write greeting flag');
  }
}

/** Forget that it played, so it plays again on the panel's next open. */
export async function resetGreetingPlayed(): Promise<void> {
  try {
    await chrome.storage.local.remove(GREETING_PLAYED_STORAGE_KEY);
  } catch {
    // Throws: chrome.storage.local failures only. Fixed string only (D-187).
    log.error('Failed to clear greeting flag');
  }
}
