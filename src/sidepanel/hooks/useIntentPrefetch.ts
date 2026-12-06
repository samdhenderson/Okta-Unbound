/**
 * @module sidepanel/hooks/useIntentPrefetch
 * @description Turns a dwell on a control into one early call, so the data behind a click
 * can be on its way before the click arrives. A dwell is a pointer resting on the control,
 * or keyboard focus landing on it.
 *
 * @remarks
 * - The dwell is what separates intent from a pointer passing over a list on its way
 *   somewhere else. Entering starts a {@link INTENT_DWELL_MS} timer, and leaving or
 *   blurring before it fires cancels it.
 * - It fires at most **once per hover**. The next call needs a leave and a fresh enter,
 *   or a blur and a fresh focus.
 * - The hook only times; it never fetches. What the call does, and whether it is allowed
 *   to (a hidden tab, a group too large for one page), is the caller's.
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';

/**
 * How long a pointer or focus has to rest on a control before it counts as
 * intent. Long enough that a pointer sweeping across a list fires nothing; short
 * enough that a pointer stopping on a row puts the request under way before the
 * click. A JS timer, not a motion duration, so it is not a `--dur-*` token.
 */
export const INTENT_DWELL_MS = 150;

/** Event handlers to spread onto the control whose intent is being read. */
export interface IntentHandlers {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

/**
 * Read intent off a control and call `onIntent` once it has dwelt for
 * {@link INTENT_DWELL_MS}.
 *
 * @param onIntent - Called once per dwell. `undefined` disarms the hook: the
 *   handlers it returns are then no-ops, so a caller can gate intent without
 *   unmounting anything.
 * @returns Handlers to spread onto the control; stable across renders.
 */
export function useIntentPrefetch(onIntent: (() => void) | undefined): IntentHandlers {
  // Read at fire time, not captured when the timer starts, so a handler that
  // changed — or was withdrawn — during the dwell is honoured.
  const onIntentRef = useRef(onIntent);
  useEffect(() => {
    onIntentRef.current = onIntent;
  }, [onIntent]);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set when the current hover has already fired; cleared by a leave or a blur.
  const firedRef = useRef(false);

  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const start = useCallback(() => {
    if (!onIntentRef.current || firedRef.current || timerRef.current !== null) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      firedRef.current = true;
      onIntentRef.current?.();
    }, INTENT_DWELL_MS);
  }, []);

  const end = useCallback(() => {
    cancel();
    firedRef.current = false;
  }, [cancel]);

  // A row scrolled out of a virtualised window unmounts mid-dwell.
  useEffect(() => cancel, [cancel]);

  return useMemo(
    () => ({ onPointerEnter: start, onPointerLeave: end, onFocus: start, onBlur: end }),
    [start, end],
  );
}
