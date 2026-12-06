/**
 * @module background/throttledRelay
 * @description A leading-edge and trailing-flush throttle for high-frequency relays.
 *
 * @remarks
 * - The first value after a quiet period sends immediately.
 * - Values arriving inside the window coalesce, so only the latest is sent by a trailing flush.
 * - A value the caller marks urgent always sends immediately and restarts the window.
 * - {@link createLazyThrottledRelay} is the same throttle for a value that is costly to build:
 *   it is told only that the source changed, and builds the value for the sends it makes.
 */

/** Options for {@link createThrottledRelay}. */
export interface ThrottledRelayOptions<T> {
  /** Throttle window in milliseconds. Defaults to 150. */
  intervalMs?: number;
  /**
   * Marks `next` as urgent relative to `previous` (the last value actually sent);
   * urgent values flush immediately even mid-window.
   */
  isUrgent?: (previous: T, next: T) => boolean;
}

const DEFAULT_INTERVAL_MS = 150;

/** Options for {@link createLazyThrottledRelay}. */
export interface LazyThrottledRelayOptions<T> {
  /** Throttle window in milliseconds. Defaults to 150. */
  intervalMs?: number;
  /**
   * Whether the source has changed urgently since `lastSent` (the last value
   * actually sent). Called on every notification inside a window, so it must be
   * cheap: compare a field read off the source, never a freshly built value.
   */
  isUrgent?: (lastSent: T) => boolean;
}

/**
 * Build a throttled relay that builds its value only when it sends.
 *
 * The caller notifies that its source changed; the value is built by `build`
 * on the leading edge, for an urgent change, and once at the trailing flush,
 * never for a notification the window coalesces away. The trailing flush
 * therefore carries the source as it stands at the flush.
 *
 * @param build - Produce the value to send from the source's current state.
 * @param send - Deliver one built value.
 * @returns A notifier, safe to call at any frequency.
 */
export function createLazyThrottledRelay<T>(
  build: () => T,
  send: (value: T) => void,
  options: LazyThrottledRelayOptions<T> = {},
): () => void {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;

  let lastSent: T | undefined;
  let hasSent = false;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const doSend = (): void => {
    const value = build();
    lastSent = value;
    hasSent = true;
    dirty = false;
    send(value);
    // (Re)open the throttle window; its close triggers the trailing flush.
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(onWindowClosed, intervalMs);
  };

  const onWindowClosed = (): void => {
    timer = null;
    // Trailing flush re-opens a window, so a steady stream settles into one
    // send per interval.
    if (dirty) doSend();
  };

  return (): void => {
    // Leading edge: nothing sent yet, or the previous window has closed.
    if (!hasSent || timer === null) {
      doSend();
      return;
    }
    // Urgent mid-window change (e.g. a status change): flush immediately.
    if (options.isUrgent?.(lastSent as T)) {
      doSend();
      return;
    }
    // Volume-only change inside the window: coalesce for the trailing flush.
    dirty = true;
  };
}

/**
 * Build a throttled relay around `send` for values the caller already holds.
 *
 * @returns A function accepting values to relay; safe to call at any frequency.
 * The trailing flush sends the latest value relayed.
 */
export function createThrottledRelay<T>(
  send: (value: T) => void,
  options: ThrottledRelayOptions<T> = {},
): (value: T) => void {
  const { intervalMs, isUrgent } = options;
  let latest: T | undefined;
  const notify = createLazyThrottledRelay<T>(() => latest as T, send, {
    intervalMs,
    isUrgent: isUrgent ? (lastSent) => isUrgent(lastSent, latest as T) : undefined,
  });
  return (value: T): void => {
    latest = value;
    notify();
  };
}
