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

/** Insertion-ordered, so the oldest id is the first one and leaves in O(1). */
const held = new Set<string>();

/** A read-only view of `held`: a fresh object per change is the snapshot identity. */
class Snapshot implements ReadonlySet<string> {
  get size(): number {
    return held.size;
  }
  has = (id: string): boolean => held.has(id);
  forEach = (fn: (value: string, key: string, set: ReadonlySet<string>) => void): void =>
    held.forEach((id) => fn(id, id, this));
  entries = () => held.entries();
  keys = () => held.keys();
  values = () => held.values();
  [Symbol.iterator] = () => held.values();
}

let ids: ReadonlySet<string> = new Snapshot();
const listeners = new Set<() => void>();

/**
 * Record the request id of a write this panel made. O(1): the set is changed in place
 * and only the small view handed to `useSyncExternalStore` is replaced.
 *
 * @param requestId - The response's `X-Okta-Request-Id`.
 */
export function recordRequestId(requestId: string): void {
  if (!requestId || held.has(requestId)) return;
  held.add(requestId);
  if (held.size > RECORDED_REQUEST_ID_CAP) {
    const oldest = held.values().next();
    if (!oldest.done) held.delete(oldest.value);
  }
  ids = new Snapshot();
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
  held.clear();
  ids = new Snapshot();
  for (const listener of listeners) listener();
}
