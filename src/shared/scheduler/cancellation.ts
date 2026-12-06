/**
 * @module shared/scheduler/cancellation
 * @description The shared cancellation primitive for long-running operations: a typed error
 * ({@link OperationCancelledError}) and a pollable token ({@link createCancellation}), used
 * by both the background scheduler and the side-panel operation loops.
 *
 * @remarks
 * - The token is mutable rather than a value, so a running loop cannot capture
 *   `isCancelled === false` in a stale closure and never re-read it.
 *
 * @see docs/scheduler.md
 */

/**
 * Error thrown when an operation (or a queued API request) is cancelled by the
 * user. Detect with `err instanceof OperationCancelledError` rather than matching
 * on the message.
 */
export class OperationCancelledError extends Error {
  /** @param message - Human-readable reason. */
  constructor(message = 'Operation cancelled') {
    super(message);
    this.name = 'OperationCancelledError';
    // Preserve the prototype chain when compiled to ES5-ish targets so
    // `instanceof` keeps working.
    Object.setPrototypeOf(this, OperationCancelledError.prototype);
  }
}

/** A mutable, pollable cancellation token. */
export interface CancellationToken {
  /** Whether `cancel` has been called since the last `reset`. */
  readonly isCancelled: boolean;
  /** Trip the token. Later `throwIfCancelled` calls throw. */
  cancel: () => void;
  /** Clear the flag so the token can drive the next operation. */
  reset: () => void;
  /**
   * Throw {@link OperationCancelledError} if cancelled. Call it between iterations of a long
   * loop.
   */
  throwIfCancelled: () => void;
}

/**
 * Create a fresh {@link CancellationToken}.
 *
 * @returns A token that starts un-cancelled.
 */
export function createCancellation(): CancellationToken {
  let cancelled = false;
  return {
    get isCancelled() {
      return cancelled;
    },
    cancel() {
      cancelled = true;
    },
    reset() {
      cancelled = false;
    },
    throwIfCancelled() {
      if (cancelled) {
        throw new OperationCancelledError();
      }
    },
  };
}
