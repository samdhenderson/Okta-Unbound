/**
 * @module sidepanel/components/apps/detail/useAppRead
 * @description One cached, gated read for the app detail rung, kept as one of the three
 * outcomes a read can give: `read`, `forbidden` or `failed`.
 *
 * @remarks
 * - `useEntityQuery` flattens a failure to a message string, which cannot carry a 403, and a
 *   refusal must not be cached or shown as an error. This hook keeps the outcome whole.
 * - A `read` value is written to the entity cache and served from it on the next mount. A
 *   `forbidden` or `failed` outcome lives in state only, and a later reload asks again.
 *
 * @see docs/claims.md
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { peek, setEntry, type EntityKey } from '../../../cache/entityCache';
import { useOwedLoad } from '../../../hooks/useOwedLoad';
import type { AppReadOutcome } from '../../../hooks/useOktaApi/appDetailOperations';

/** Where one read stands. */
export type AppReadState<T> =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'read'; value: T }
  | { kind: 'forbidden' }
  | { kind: 'failed' };

/** Options for {@link useAppRead}. */
export interface UseAppReadOptions<T> {
  /**
   * The entity-cache key the `read` value lives under, or `null` while there is
   * nothing to read, which also resets the state to `idle`.
   */
  cacheKey: EntityKey | null;
  /** Issues the read. Read through a ref, so an inline closure is fine. */
  read: () => Promise<AppReadOutcome<T>>;
  /**
   * Whether the read may run now: the tab is visible, the pane that needs it
   * is open, a tab is connected. A cached value is served whatever this says.
   */
  ready: boolean;
  /** Cache lifetime for a `read` value. */
  ttl?: number;
}

/** What {@link useAppRead} exposes. */
export interface UseAppReadResult<T> {
  state: AppReadState<T>;
  /** Ask again, bypassing the cache. A no-op while `cacheKey` is `null`. */
  reload: () => void;
}

/**
 * Read once per key, while ready, serving the cache first.
 */
export function useAppRead<T>({
  cacheKey,
  read,
  ready,
  ttl,
}: UseAppReadOptions<T>): UseAppReadResult<T> {
  const serialized = cacheKey === null ? null : JSON.stringify(cacheKey);
  const readRef = useRef(read);
  const keyRef = useRef(cacheKey);
  // Layout effects run before the passive effects that call `run`, so a read
  // always sees this render's closure and key.
  useLayoutEffect(() => {
    readRef.current = read;
    keyRef.current = cacheKey;
  });

  const [state, setState] = useState<{ key: string | null; value: AppReadState<T> }>(() => {
    const cached = cacheKey === null ? null : peek<T>(cacheKey);
    return {
      key: serialized,
      value: cached === null ? { kind: 'idle' } : { kind: 'read', value: cached },
    };
  });

  const [generation, setGeneration] = useState(0);

  // A key change re-seeds from the cache during render, so one app's answer is
  // never drawn under another's name for a frame.
  if (state.key !== serialized) {
    setGeneration(0);
    const cached = cacheKey === null ? null : peek<T>(cacheKey);
    setState({
      key: serialized,
      value: cached === null ? { kind: 'idle' } : { kind: 'read', value: cached },
    });
  }

  const run = useCallback(
    (force: boolean) => {
      const key = keyRef.current;
      if (key === null) return;
      const id = JSON.stringify(key);
      if (!force) {
        const cached = peek<T>(key);
        if (cached !== null) {
          setState({ key: id, value: { kind: 'read', value: cached } });
          return;
        }
      }
      setState({ key: id, value: { kind: 'loading' } });
      void readRef.current().then((outcome) => {
        if (outcome.outcome === 'read') setEntry(key, outcome.value, { ttl });
        setState((prev) =>
          prev.key !== id
            ? prev
            : {
                key: id,
                value:
                  outcome.outcome === 'read'
                    ? { kind: 'read', value: outcome.value }
                    : outcome.outcome === 'forbidden'
                      ? { kind: 'forbidden' }
                      : { kind: 'failed' },
              },
        );
      });
    },
    [ttl],
  );

  // A reload bumps the latch's generation, so one asked for while hidden is owed
  // like the first read, and only the first read of a key may serve the cache.
  const reload = useCallback(() => setGeneration((n) => n + 1), []);
  useOwedLoad(serialized === null ? null : `${serialized}#${generation}`, ready, () =>
    run(generation > 0),
  );

  return { state: state.key === serialized ? state.value : { kind: 'idle' }, reload };
}
