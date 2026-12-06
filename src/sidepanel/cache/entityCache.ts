/**
 * @module sidepanel/cache/entityCache
 * @description Session-scoped, in-memory entity cache with request de-duplication. Components
 * reach it through `useEntityQuery`.
 *
 * @remarks
 * - A module-level singleton store, so cached entity data survives tab switches and
 *   re-navigation within a panel session. It is in memory by design: it targets
 *   unmount/remount churn, not cross-session persistence.
 * - Each entry carries a TTL and reads report freshness (stale-while-revalidate). Concurrent
 *   `getOrFetch` calls for one key share a single in-flight promise. A pub/sub notifies every
 *   subscriber on a key when it is written or invalidated.
 * - A long walk can publish what it has read so far through the {@link FetchFlight} handed to
 *   its fetcher. That partial entry repaints subscribers page by page, but it is never a hit:
 *   `peek` and `getOrFetch` treat it as a miss, and a second caller joins the walk still in
 *   flight rather than taking a prefix as the answer.
 * - The store holds at most {@link MAX_ENTRIES} entries. Subscribed and in-flight keys are
 *   never evicted.
 *
 * @see docs/state-management.md
 */

import { createLogger } from '../../shared/utils/logger';

const log = createLogger('EntityCache');

/** Default entry lifetime before it is considered stale. */
const DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes

/**
 * Upper bound on retained entries. TTL does not bound the store: expiry is a
 * freshness verdict read at `peek` time, not a deletion, so browsing a few
 * hundred groups would otherwise hold tens of thousands of user objects.
 */
export const MAX_ENTRIES = 500;

/** Separator used to join composite key parts; `\u0000` cannot appear in ids. */
const KEY_SEP = '\u0000';

/**
 * A cache key: either a plain string or a composite tuple (e.g.
 * `['groupMembers', groupId]`). Composite keys enable prefix invalidation.
 */
export type EntityKey = string | ReadonlyArray<string | number>;

/** Options accepted when writing or fetching an entry. */
export interface EntityCacheOptions {
  /** Lifetime in milliseconds before the entry is stale (default: 5 minutes). */
  ttl?: number;
}

/** A cached value read back with its freshness verdict. */
export interface PeekedEntry<T> {
  /** The cached value. */
  data: T;
  /** `true` while the entry is within its TTL. */
  isFresh: boolean;
  /**
   * Epoch millis when this value was fetched from Okta, by whichever consumer
   * fetched it. Use this rather than a per-consumer "when did I last fetch" flag,
   * which stays unset on a cache hit and reports live data as never fetched.
   */
  fetchedAt: number;
  /**
   * `false` while the value is the prefix a walk in flight has read so far (see
   * {@link FetchFlight.setPartial}). A partial value is never fresh, and nothing
   * that states a fact about the whole set may read it as the set.
   */
  complete: boolean;
}

/**
 * Handed to a fetcher by {@link getOrFetch}, for the length of that one fetch.
 */
export interface FetchFlight<T> {
  /**
   * Publish the rows read so far as a partial entry and notify subscribers, so a
   * roster can paint from its first page. A no-op once this fetch is no longer the
   * key's flight (invalidated or superseded by a forced refetch), and while a
   * complete entry is held: a revalidation never shrinks a complete answer to a
   * prefix of a new one. The fetch's own result replaces it as complete; a failed
   * fetch drops it.
   */
  setPartial: (data: T) => void;
}

/** A fetcher for {@link getOrFetch}. Fetchers with nothing to stream ignore the flight. */
export type EntityFetcher<T> = (flight: FetchFlight<T>) => Promise<T>;

interface StoredEntry<T> {
  data: T;
  /** Epoch millis when the entry was written. */
  timestamp: number;
  /** Epoch millis after which the entry is stale. */
  expiresAt: number;
  /** Epoch millis of the most recent read: the LRU signal for eviction. */
  lastRead: number;
  /** `false` for a partial entry published by a walk still in flight. */
  complete: boolean;
}

// Module-level singletons — shared across every component in the panel session.
const store = new Map<string, StoredEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();
const subscribers = new Map<string, Set<() => void>>();

/**
 * Source key prefix → the derived prefixes computed from it.
 *
 * See {@link registerDerived}. Kept separate from the store so a registration
 * survives {@link resetEntityCache}: registrations are module wiring done at
 * import time, not session state.
 */
const derivedOf = new Map<string, Set<string>>();

/**
 * Serialize an {@link EntityKey} to its canonical string form. Composite keys are
 * joined with a control-character separator so that `['a', 'b']` and `['ab']`
 * never collide.
 *
 * @param key - The key to serialize.
 * @returns The stable string form used internally as the map key.
 */
export function serializeKey(key: EntityKey): string {
  return typeof key === 'string' ? key : key.map(String).join(KEY_SEP);
}

/** Notify every subscriber registered for a serialized key. */
function notify(serialized: string): void {
  const subs = subscribers.get(serialized);
  if (!subs) return;
  for (const cb of subs) cb();
}

/**
 * Read an entry along with its freshness and completeness, without fetching or
 * evicting. This is the one read that returns a partial entry; callers that render
 * it check `complete`.
 *
 * @returns The value plus `isFresh` and `complete` flags, or `null` when nothing is cached.
 */
export function peekEntry<T>(key: EntityKey): PeekedEntry<T> | null {
  const entry = store.get(serializeKey(key)) as StoredEntry<T> | undefined;
  if (!entry) return null;
  const now = Date.now();
  // Reads feed the LRU ordering used by eviction. A stale read still counts as
  // interest: stale-while-revalidate renders that value, so it is in use.
  entry.lastRead = now;
  return {
    data: entry.data,
    isFresh: entry.complete && now <= entry.expiresAt,
    fetchedAt: entry.timestamp,
    complete: entry.complete,
  };
}

/**
 * When a key's value was last written. Does not stamp `lastRead`: a metadata read
 * must not defend an entry against eviction, or a status line would keep dead
 * data alive.
 *
 * @returns Epoch millis of the write, or `null` on a miss or a partial entry
 *   (a walk still in flight has not fetched the value yet).
 */
export function peekFetchedAt(key: EntityKey): number | null {
  const entry = store.get(serializeKey(key));
  return entry?.complete ? entry.timestamp : null;
}

/**
 * Read a cached value only if it is fresh and complete.
 *
 * @returns The fresh value, or `null` on miss, expiry, or a partial entry.
 */
export function peek<T>(key: EntityKey): T | null {
  const peeked = peekEntry<T>(key);
  return peeked && peeked.isFresh ? peeked.data : null;
}

/** Write a value into the cache and notify subscribers. */
export function setEntry<T>(key: EntityKey, data: T, options: EntityCacheOptions = {}): void {
  const serialized = serializeKey(key);
  const now = Date.now();
  store.set(serialized, {
    data,
    timestamp: now,
    expiresAt: now + (options.ttl ?? DEFAULT_TTL),
    lastRead: now,
    complete: true,
  });
  log.debug('Set entry', { key: serialized });
  evictIfOverCapacity();
  notify(serialized);
}

/**
 * Store a partial entry and notify subscribers. Born expired, so eviction ranks it
 * with stale data once its flight is gone; while the flight runs, the in-flight
 * guard protects it.
 */
function writePartial(serialized: string, data: unknown): void {
  const now = Date.now();
  store.set(serialized, { data, timestamp: now, expiresAt: now, lastRead: now, complete: false });
  notify(serialized);
}

/** Drop a partial entry left by a failed flight, so no reader mistakes it for an answer. */
function dropPartial(serialized: string): void {
  if (store.get(serialized)?.complete !== false) return;
  store.delete(serialized);
  notify(serialized);
}

/**
 * Drop entries until the store is back within {@link MAX_ENTRIES}.
 *
 * Subscribed and in-flight keys are never evicted: a live subscriber means a
 * mounted component is rendering that entry, and evicting it sends the component
 * straight back to Okta. Among the rest, expired entries go first
 * (soonest-expired first), then the least recently read. If every entry is
 * protected the store is allowed to exceed the bound.
 */
function evictIfOverCapacity(): void {
  if (store.size <= MAX_ENTRIES) return;

  const now = Date.now();
  const candidates: Array<{ serialized: string; expired: boolean; entry: StoredEntry<unknown> }> =
    [];
  for (const [serialized, entry] of store) {
    if (subscribers.has(serialized) || inFlight.has(serialized)) continue;
    candidates.push({ serialized, expired: now > entry.expiresAt, entry });
  }

  candidates.sort((a, b) => {
    if (a.expired !== b.expired) return a.expired ? -1 : 1;
    if (a.expired) return a.entry.expiresAt - b.entry.expiresAt;
    return a.entry.lastRead - b.entry.lastRead;
  });

  let evicted = 0;
  for (const { serialized } of candidates) {
    if (store.size <= MAX_ENTRIES) break;
    store.delete(serialized);
    evicted++;
  }

  if (evicted > 0) log.debug('Evicted entries', { count: evicted, size: store.size });
  if (store.size > MAX_ENTRIES) {
    log.debug('Over capacity with nothing evictable', { size: store.size });
  }
}

/**
 * Remove an entry and every entry nested beneath it, then notify affected
 * subscribers. Passing an exact key (`['groupMembers', id]`) drops just that
 * entry; passing a prefix (`['groupMembers']`) drops all group-member entries.
 *
 * @param key - The exact key or prefix to invalidate.
 */
export function invalidate(key: EntityKey): void {
  invalidateSerialized(serializeKey(key), new Set());
}

/**
 * Declare that one key family is computed from another, so invalidating the source
 * also drops the derived value. A derived value outliving its source is a wrong
 * answer on screen, not merely a stale one.
 *
 * Requires the scope tail to match: the cascade rewrites only the leading segment,
 * so `['memberSource', X]` is dropped for `['groupMembers', X]`. Call at import
 * time, once; registrations survive {@link resetEntityCache}.
 *
 * @param derivedPrefix - Leading segment of the computed family, e.g. `memberSource`.
 * @param sourcePrefix - Leading segment it is computed from, e.g. `groupMembers`.
 */
export function registerDerived(derivedPrefix: string, sourcePrefix: string): void {
  let set = derivedOf.get(sourcePrefix);
  if (!set) {
    set = new Set();
    derivedOf.set(sourcePrefix, set);
  }
  set.add(derivedPrefix);
}

/**
 * Invalidate one serialized key plus everything nested beneath it, then cascade
 * to any registered derived families.
 *
 * @param target - The serialized key or prefix to drop.
 * @param seen - Guards against a registration cycle (A derived from B derived
 *   from A) recursing forever.
 */
function invalidateSerialized(target: string, seen: Set<string>): void {
  if (seen.has(target)) return;
  seen.add(target);

  const childPrefix = target + KEY_SEP;
  const removed: string[] = [];
  for (const serialized of store.keys()) {
    if (serialized === target || serialized.startsWith(childPrefix)) {
      removed.push(serialized);
    }
  }
  for (const serialized of removed) {
    store.delete(serialized);
    inFlight.delete(serialized);
    notify(serialized);
  }
  if (removed.length) log.debug('Invalidated', { key: target, count: removed.length });
  // A flight with nothing stored yet is dropped too: its result predates the
  // invalidation and must not land (see `fetchAndStore`).
  for (const serialized of [...inFlight.keys()]) {
    if (serialized === target || serialized.startsWith(childPrefix)) inFlight.delete(serialized);
  }

  // Cascade on the requested key, not only on what was present: the derived entry
  // can be cached while its source is not.
  const [prefix, ...scope] = target.split(KEY_SEP);
  const derived = derivedOf.get(prefix);
  if (!derived) return;
  for (const derivedPrefix of derived) {
    invalidateSerialized([derivedPrefix, ...scope].join(KEY_SEP), seen);
  }
}

/**
 * Run the fetcher, store the result, and clear the in-flight slot when settled.
 * The fetcher's {@link FetchFlight} writes partial entries only while this fetch
 * is still the key's flight.
 */
function fetchAndStore<T>(
  serialized: string,
  key: EntityKey,
  fetcher: EntityFetcher<T>,
  options: EntityCacheOptions,
): Promise<T> {
  // Assigned below, before any callback can run: the fetcher starts a microtask later.
  let promise: Promise<T> | undefined;
  const isCurrent = (): boolean => promise !== undefined && inFlight.get(serialized) === promise;
  const flight: FetchFlight<T> = {
    setPartial: (data) => {
      if (!isCurrent() || store.get(serialized)?.complete) return;
      writePartial(serialized, data);
    },
  };

  const settled = Promise.resolve()
    .then(() => fetcher(flight))
    .then((data) => {
      // Stored only while this is still the key's flight. An invalidation (a
      // write) or a forced refetch mid-walk means this result may predate what
      // the cache now holds; its callers still get it, the cache does not.
      if (isCurrent()) setEntry(key, data, options);
      return data;
    })
    .catch((err: unknown) => {
      if (isCurrent()) dropPartial(serialized);
      throw err;
    })
    .finally(() => {
      if (inFlight.get(serialized) === settled) inFlight.delete(serialized);
    });
  promise = settled;
  inFlight.set(serialized, settled);
  return settled;
}

/** Options accepted by {@link getOrFetch}. */
export interface GetOrFetchOptions extends EntityCacheOptions {
  /** Bypass both the cache and the de-dup and start a fresh fetch (manual refresh). */
  force?: boolean;
}

/**
 * Return the cached value if fresh and complete; otherwise fetch it, coalescing
 * concurrent requests for the same key onto one in-flight promise. A partial entry
 * is a miss: the caller joins the flight that is publishing it. Rejections are not
 * cached, so a failed fetch can be retried immediately.
 *
 * @param fetcher - Loads the value. It receives the {@link FetchFlight} for this
 *   fetch, through which a long walk can publish the rows it has read so far.
 * @param options - Optional TTL and `force` (manual refresh); see
 *   {@link GetOrFetchOptions}.
 */
export function getOrFetch<T>(
  key: EntityKey,
  fetcher: EntityFetcher<T>,
  options: GetOrFetchOptions = {},
): Promise<T> {
  const serialized = serializeKey(key);
  const { force, ...cacheOptions } = options;

  if (!force) {
    const entry = peekEntry<T>(key);
    if (entry?.isFresh) return Promise.resolve(entry.data);

    const existing = inFlight.get(serialized) as Promise<T> | undefined;
    if (existing) return existing;
  }

  return fetchAndStore(serialized, key, fetcher, cacheOptions);
}

/**
 * Subscribe to writes and invalidations for a key.
 *
 * @returns An unsubscribe function.
 */
export function subscribe(key: EntityKey, callback: () => void): () => void {
  const serialized = serializeKey(key);
  let subs = subscribers.get(serialized);
  if (!subs) {
    subs = new Set();
    subscribers.set(serialized, subs);
  }
  subs.add(callback);
  return () => {
    const set = subscribers.get(serialized);
    if (!set) return;
    set.delete(callback);
    if (set.size === 0) subscribers.delete(serialized);
  };
}

/**
 * Clear the store, in-flight promises, and subscriber registry. Test isolation
 * only. {@link registerDerived} registrations are not cleared: they are
 * import-time wiring, and resetting them would silently stop exercising the cascade.
 */
export function resetEntityCache(): void {
  store.clear();
  inFlight.clear();
  subscribers.clear();
}
