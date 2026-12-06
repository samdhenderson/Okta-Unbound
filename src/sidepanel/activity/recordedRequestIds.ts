/**
 * @module sidepanel/activity/recordedRequestIds
 * @description The `X-Okta-Request-Id`s of writes this panel made this session, so the
 * Activity panes can attribute those events to Unbound exactly. The System Log records
 * the same id as the event's `transaction.id`.
 *
 * @remarks
 * - Session-only: a module-level set in the side panel's memory, never persisted or
 *   logged, discarded when the panel closes.
 * - Capped, so a long session cannot grow it without bound. The oldest ids leave first.
 *
 * @see docs/security.md
 */

/** The most ids held. */
export const RECORDED_REQUEST_ID_CAP = 5000;

let ids: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

/**
 * Record the request id of a write this panel made.
 *
 * @param requestId - The response's `X-Okta-Request-Id`.
 */
export function recordRequestId(requestId: string): void {
  if (!requestId || ids.has(requestId)) return;
  const next = [...ids, requestId];
  ids = new Set(
    next.length > RECORDED_REQUEST_ID_CAP ? next.slice(-RECORDED_REQUEST_ID_CAP) : next,
  );
  for (const listener of listeners) listener();
}

/** The ids recorded so far. A new set after every change, for `useSyncExternalStore`. */
export function getRecordedRequestIds(): ReadonlySet<string> {
  return ids;
}

/**
 * Listen for a new recorded id.
 *
 * @param listener - Called after each change.
 * @returns Unsubscribe.
 */
export function subscribeRecordedRequestIds(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Forget every id. For tests. */
export function resetRecordedRequestIds(): void {
  ids = new Set();
  for (const listener of listeners) listener();
}
