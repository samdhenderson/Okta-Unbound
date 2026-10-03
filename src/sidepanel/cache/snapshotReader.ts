/**
 * @module sidepanel/cache/snapshotReader
 * @description One shared, module-level reader per `(origin, collection)` of the
 * background-owned org snapshot, so every {@link module:sidepanel/cache/useOrgSnapshot}
 * mount of one collection shares a single IndexedDB read.
 *
 * Without it, each hook instance re-read the whole collection on mount and on
 * every `snapshotUpdated` broadcast — ten instances meant ten `getAllFromIndex`
 * calls per streamed page. Here:
 *
 * - one `chrome.runtime.onMessage` listener serves every reader, installed with
 *   the first and removed with the last;
 * - a broadcast marks its reader dirty; the read runs on the next animation
 *   frame, at most one is in flight, and a broadcast that lands mid-read queues
 *   exactly one trailing read — so a burst of pages costs one read per frame;
 * - readers are ref-counted by subscriber and torn down at zero, and a read that
 *   resolves after teardown is dropped rather than published.
 *
 * Holds no React: the hook subscribes with `useSyncExternalStore`.
 */

import { orgSnapshotStore } from '../../shared/snapshot/orgSnapshotStore';
import type { SnapshotCollection, SnapshotRecord } from '../../shared/snapshot/types';
import { createLogger } from '../../shared/utils/logger';

const log = createLogger('snapshotReader');

/** What one reader publishes: the stored rows plus the collection's sync meta. */
export interface SnapshotReadState<T = unknown> {
  /** The stored records, envelope included. */
  records: SnapshotRecord<T>[];
  /** {@link records} unwrapped, derived once per read so every subscriber shares it. */
  rows: T[];
  /** Whether a read for this `(origin, collection)` has resolved yet. */
  hasRead: boolean;
  /** Whether the last walk for this collection finished. */
  complete: boolean;
  /** Epoch millis of the last completed full walk, or `null` when never. */
  lastFullWalkAt: number | null;
  /** HTTP status of the collection's most recent sync attempt, or `null`. */
  status: number | null;
  /** Increments with every published read. */
  version: number;
}

/** Before any read: nothing on screen, and the read still owed. */
const UNREAD: SnapshotReadState = {
  records: [],
  rows: [],
  hasRead: false,
  complete: false,
  lastFullWalkAt: null,
  status: null,
  version: 0,
};

/**
 * The state for "no org": nothing to read, and nothing pending. Returned to a
 * caller with no origin, so it never shows as loading forever.
 */
export const NO_ORIGIN_STATE: SnapshotReadState = { ...UNREAD, hasRead: true };

interface ReaderEntry {
  collection: SnapshotCollection;
  origin: string;
  state: SnapshotReadState;
  subscribers: Set<() => void>;
  /** A read is owed: a broadcast or a caller asked after the last one started. */
  dirty: boolean;
  inFlight: boolean;
  /** Cancels the pending frame-scheduled read, when one is queued. */
  cancelFrame: (() => void) | null;
  /** Callers awaiting a read that starts after they asked. */
  waiters: Array<() => void>;
  disposed: boolean;
}

const entries = new Map<string, ReaderEntry>();

const keyFor = (collection: SnapshotCollection, origin: string): string =>
  `${origin}\u0000${collection}`;

/** The background's per-page progress broadcast. */
interface SnapshotUpdatedBroadcast {
  action?: unknown;
  origin?: unknown;
  collection?: unknown;
}

/**
 * The one listener every reader shares. The broadcast carries counts only, so
 * it marks a reader dirty and the rows are re-read from the store.
 *
 * Sender posture matches the background's own listener: only this extension's
 * contexts are trusted. `snapshotUpdated` originates in the background alone,
 * so a tab-originated copy (which carries `sender.tab`) is dropped as well.
 */
function onBroadcast(
  message: SnapshotUpdatedBroadcast,
  sender?: chrome.runtime.MessageSender,
): void {
  if (sender?.id !== chrome.runtime.id || sender?.tab) return;
  if (message?.action !== 'snapshotUpdated') return;
  if (typeof message.origin !== 'string' || typeof message.collection !== 'string') return;
  const entry = entries.get(keyFor(message.collection as SnapshotCollection, message.origin));
  if (!entry) return;
  entry.dirty = true;
  scheduleFrame(entry);
}

/** Run `callback` on the next animation frame, or the next task where there is none. */
function onNextFrame(callback: () => void): () => void {
  const frames = globalThis as {
    requestAnimationFrame?: (callback: () => void) => number;
    cancelAnimationFrame?: (handle: number) => void;
  };
  if (frames.requestAnimationFrame && frames.cancelAnimationFrame) {
    const cancel = frames.cancelAnimationFrame;
    const handle = frames.requestAnimationFrame(callback);
    return () => cancel(handle);
  }
  const handle = setTimeout(callback, 0);
  return () => clearTimeout(handle);
}

function scheduleFrame(entry: ReaderEntry): void {
  if (entry.cancelFrame || entry.disposed) return;
  entry.cancelFrame = onNextFrame(() => {
    entry.cancelFrame = null;
    pump(entry);
  });
}

/** Start a read if one is owed and none is in flight. */
function pump(entry: ReaderEntry): void {
  if (entry.disposed || entry.inFlight || !entry.dirty) return;
  entry.dirty = false;
  entry.inFlight = true;
  const waiters = entry.waiters;
  entry.waiters = [];
  void read(entry).finally(() => {
    entry.inFlight = false;
    for (const resolve of waiters) resolve();
    if (!entry.dirty) return;
    // A caller awaiting the trailing read is not held to the frame; a
    // broadcast-only trailing read is, so a burst stays one read per frame.
    if (entry.waiters.length > 0) pump(entry);
    else scheduleFrame(entry);
  });
}

async function read(entry: ReaderEntry): Promise<void> {
  const { collection, origin } = entry;
  try {
    const [records, meta] = await Promise.all([
      orgSnapshotStore.getRecords(collection, origin),
      orgSnapshotStore.getMeta(collection, origin),
    ]);
    if (entry.disposed) return;
    publish(entry, {
      records,
      rows: records.map((record) => record.entity),
      hasRead: true,
      complete: meta.complete,
      lastFullWalkAt: meta.lastFullWalkAt,
      status: meta.status,
      version: entry.state.version + 1,
    });
  } catch {
    // The store already logs and degrades; this guards the publish alone.
    log.error('Snapshot read failed', { code: 'snapshot_reader_failed', collection });
    if (!entry.disposed && !entry.state.hasRead) {
      publish(entry, { ...entry.state, hasRead: true, version: entry.state.version + 1 });
    }
  }
}

function publish(entry: ReaderEntry, state: SnapshotReadState): void {
  entry.state = state;
  for (const notify of [...entry.subscribers]) notify();
}

function dispose(entry: ReaderEntry): void {
  entry.disposed = true;
  entry.cancelFrame?.();
  entry.cancelFrame = null;
  for (const resolve of entry.waiters) resolve();
  entry.waiters = [];
  entries.delete(keyFor(entry.collection, entry.origin));
  if (entries.size === 0) chrome.runtime.onMessage.removeListener(onBroadcast);
}

/**
 * Subscribe to one collection of one org's snapshot. The first subscriber
 * creates the reader and starts its first read at once; the last one to leave
 * tears it down.
 *
 * @param onChange - Called after every published read.
 * @returns The unsubscribe function.
 */
export function subscribeSnapshot(
  collection: SnapshotCollection,
  origin: string,
  onChange: () => void,
): () => void {
  const key = keyFor(collection, origin);
  let entry = entries.get(key);
  if (!entry) {
    if (entries.size === 0) chrome.runtime.onMessage.addListener(onBroadcast);
    entry = {
      collection,
      origin,
      state: UNREAD,
      subscribers: new Set(),
      dirty: true,
      inFlight: false,
      cancelFrame: null,
      waiters: [],
      disposed: false,
    };
    entries.set(key, entry);
    pump(entry);
  }
  const owned = entry;
  // A wrapper per subscription, so two subscribers passing one callback still
  // count twice.
  const subscriber = (): void => onChange();
  owned.subscribers.add(subscriber);
  return () => {
    owned.subscribers.delete(subscriber);
    if (owned.subscribers.size === 0 && !owned.disposed) dispose(owned);
  };
}

/**
 * The current state for one collection of one org.
 *
 * @returns The last published read; an unread state when no reader exists yet.
 * Stable between publishes, as `useSyncExternalStore` requires.
 */
export function getSnapshotState(
  collection: SnapshotCollection,
  origin: string,
): SnapshotReadState {
  return entries.get(keyFor(collection, origin))?.state ?? UNREAD;
}

/**
 * Re-read one collection now, skipping the frame wait — what a caller awaiting
 * its own sync needs, since it reads the result straight after.
 *
 * @returns Resolves once a read that started after this call has published, or
 * at once when no one is subscribed.
 */
export function refreshSnapshot(collection: SnapshotCollection, origin: string): Promise<void> {
  const entry = entries.get(keyFor(collection, origin));
  if (!entry) return Promise.resolve();
  return new Promise<void>((resolve) => {
    entry.waiters.push(resolve);
    entry.dirty = true;
    entry.cancelFrame?.();
    entry.cancelFrame = null;
    pump(entry);
  });
}
