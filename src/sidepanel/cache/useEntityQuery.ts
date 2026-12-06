/**
 * @module sidepanel/cache/useEntityQuery
 * @description React binding over {@link module:sidepanel/cache/entityCache}: a
 * React-Query-shaped hook that serves a fresh cache hit synchronously (no loading
 * flash, no refetch on remount), revalidates stale data in the background,
 * de-duplicates concurrent fetches, and stays in sync with other consumers of the
 * same key through the cache's pub/sub.
 *
 * @see docs/state-management.md
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { OperationCancelledError } from '../../shared/scheduler/cancellation';
import { readFailureOf, type ReadFailure } from '../../shared/readFailure';
import {
  getOrFetch,
  peek,
  peekEntry,
  serializeKey,
  subscribe,
  type EntityKey,
} from './entityCache';

/** Options for {@link useEntityQuery}. */
export interface UseEntityQueryOptions {
  /** Entry lifetime in milliseconds (default: cache default of 5 minutes). */
  ttl?: number;
  /**
   * When `false`, no fetch is issued. Cached data for the **current** key is
   * still served, and `data` still tracks the key: a key change while disabled
   * re-reads the cache rather than leaving the previous key's value in place.
   * Defaults to `true`.
   */
  enabled?: boolean;
}

/** Result of {@link useEntityQuery}. */
export interface UseEntityQueryResult<T> {
  /** The cached/fetched value, or `null` before the first successful load. */
  data: T | null;
  /** `true` while a fetch is in flight with no data yet to show. */
  isLoading: boolean;
  /** Error message from the last failed fetch, or `null`. For logs and tests; render {@link failure}. */
  error: string | null;
  /** Why the last fetch failed, as a reason code, or `null`. What a surface renders. */
  failure: ReadFailure | null;
  /** `true` when showing cached data that has passed its TTL and is revalidating. */
  isStale: boolean;
  /** Force a fresh fetch, bypassing the cache and any in-flight de-dup. */
  refetch: () => Promise<void>;
}

/**
 * Cache-backed data fetching keyed by an {@link EntityKey}.
 *
 * On mount or key change: a fresh cache hit is served with no fetch; a stale hit
 * is shown immediately while a background revalidation runs; a miss triggers a
 * fetch. The `fetcher` may be an inline closure: it is read through a ref, so
 * only the key (and `enabled`/`ttl`) drive refetching.
 */
export function useEntityQuery<T>(
  key: EntityKey,
  fetcher: () => Promise<T>,
  options: UseEntityQueryOptions = {},
): UseEntityQueryResult<T> {
  const { ttl, enabled = true } = options;
  const serialized = serializeKey(key);

  // Read fetcher + key through refs so an inline fetcher / fresh array literal
  // doesn't re-run the effect — only the serialized key / enabled / ttl do.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const keyRef = useRef(key);
  keyRef.current = key;

  const [data, setData] = useState<T | null>(() => peek<T>(key));
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<ReadFailure | null>(null);
  const [isStale, setIsStale] = useState(false);
  // Bumped by the cache subscription to re-run the load effect on external writes.
  const [revalidateTick, setRevalidateTick] = useState(0);

  useEffect(() => {
    const unsubscribe = subscribe(keyRef.current, () => setRevalidateTick((t) => t + 1));
    return unsubscribe;
  }, [serialized]);

  useEffect(() => {
    let cancelled = false;

    // Resync to the current key before considering whether to fetch. Returning
    // early on `!enabled` would leave the previous key's data in state — group A's
    // members rendering under group B's heading — since `data` is only seeded in
    // the `useState` initializer.
    //
    // A partial entry (a walk still publishing pages) is a miss here: `data` is
    // the whole value or nothing, so a caller of this hook can never render a
    // prefix as the answer. The fetch below joins that walk's flight.
    const peeked = peekEntry<T>(keyRef.current);
    const entry = peeked?.complete ? peeked : null;

    if (entry?.isFresh) {
      // Served synchronously whether or not this query is enabled.
      setData(entry.data);
      setIsStale(false);
      setIsLoading(false);
      setError(null);
      setFailure(null);
      return;
    }

    // Stale-while-revalidate: show stale data (if any) and refetch; only show the
    // loading state when there is nothing cached to display. `error` clears here
    // because it described a fetch of a key we may no longer be asking about.
    setData(entry ? entry.data : null);
    setIsStale(Boolean(entry));
    setError(null);
    setFailure(null);

    if (!enabled) {
      // No fetch, but the state above now describes the current key.
      setIsLoading(false);
      return;
    }

    setIsLoading(!entry);

    getOrFetch<T>(keyRef.current, () => fetcherRef.current(), { ttl })
      .then((fetched) => {
        if (cancelled) return;
        setData(fetched);
        setIsStale(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // Cancelling is a user decision, not a failure: no error banner, and
        // whatever is on screen stays.
        if (err instanceof OperationCancelledError) return;
        setError(err instanceof Error ? err.message : 'Failed to load');
        setFailure(readFailureOf(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [serialized, enabled, ttl, revalidateTick]);

  const refetch = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setFailure(null);
    try {
      const fetched = await getOrFetch<T>(keyRef.current, () => fetcherRef.current(), {
        ttl,
        force: true,
      });
      setData(fetched);
      setIsStale(false);
    } catch (err: unknown) {
      // Same carve-out as the load effect: a cancelled refresh is not an error.
      if (!(err instanceof OperationCancelledError)) {
        setError(err instanceof Error ? err.message : 'Failed to load');
        setFailure(readFailureOf(err));
      }
    } finally {
      setIsLoading(false);
    }
  }, [ttl]);

  return { data, isLoading, error, failure, isStale, refetch };
}
