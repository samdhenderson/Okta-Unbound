/**
 * @module sidepanel/activity/systemLogCapabilities
 * @description What each org's System Log has shown it accepts, learned from the reads
 * themselves: whether a filter on `debugContext.debugData.requestUri` is applied, so
 * token-endpoint traffic (a desktop agent's background checks, token refreshes) can be left
 * out at the source instead of fetched and folded.
 *
 * @remarks
 * - Okta documents `co` on that field as refused and says nothing of `eq`/`ne`, so the first
 *   Sign-ins read sends the clause and the answer decides (see {@link RequestUriSupport}).
 * - Session-only: a module-level map keyed by Okta origin, never persisted or logged,
 *   discarded when the panel closes, like `recordedRequestIds`.
 *
 * @see docs/activity.md
 */

/**
 * What an org has shown about the `requestUri` clause.
 *
 * - `accepted`: the read came back with no token-endpoint events in it.
 * - `rejected`: Okta answered 400; the read is sent again without the clause.
 * - `ignored`: Okta answered 200 but token-endpoint events came back anyway.
 */
export type RequestUriSupport = 'unknown' | 'accepted' | 'rejected' | 'ignored';

/** One org's learned capabilities. */
export interface SystemLogCapabilities {
  requestUri: RequestUriSupport;
}

/** Before anything is learned: the clause is tried. */
export const UNKNOWN_CAPABILITIES: SystemLogCapabilities = { requestUri: 'unknown' };

let byOrigin: ReadonlyMap<string, SystemLogCapabilities> = new Map();
const listeners = new Set<() => void>();

/**
 * Whether the reads for these capabilities should send the `requestUri` clause.
 *
 * @param capabilities - What the org has shown.
 */
export function triesRequestUri(capabilities: SystemLogCapabilities): boolean {
  return capabilities.requestUri === 'unknown' || capabilities.requestUri === 'accepted';
}

/**
 * The capabilities learned for one org.
 *
 * @param origin - The Okta origin, e.g. `https://example.okta.com`.
 */
export function getSystemLogCapabilities(origin: string | null): SystemLogCapabilities {
  return (origin && byOrigin.get(origin)) || UNKNOWN_CAPABILITIES;
}

/**
 * Record what a read showed. A settled answer (`rejected`, `ignored`) is never
 * overwritten by a later `accepted`, so a fallback, once taken, holds for the session.
 *
 * @param origin - The Okta origin.
 * @param requestUri - What the read showed.
 */
export function learnRequestUri(origin: string | null, requestUri: RequestUriSupport): void {
  if (!origin || requestUri === 'unknown') return;
  const current = getSystemLogCapabilities(origin).requestUri;
  if (current === requestUri || current === 'rejected' || current === 'ignored') return;
  const next = new Map(byOrigin);
  next.set(origin, { requestUri });
  byOrigin = next;
  for (const listener of listeners) listener();
}

/**
 * Listen for a change.
 *
 * @param listener - Called after each change.
 * @returns Unsubscribe.
 */
export function subscribeSystemLogCapabilities(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Forget everything. For tests. */
export function resetSystemLogCapabilities(): void {
  byOrigin = new Map();
  for (const listener of listeners) listener();
}
