/**
 * @module sidepanel/components/panelTop/useAddressCrossfade
 * @description Holds the outgoing address through its fade-out, then swaps.
 *
 * @remarks
 * - A changed key means the panel went somewhere else. The old value stays on screen while it
 *   fades to nothing, then the new one replaces it and fades in.
 * - An unchanged key is the same place refreshed, and it swaps with no fade.
 * - Under reduced motion, `[data-motion='off']` or a missing stylesheet, the swap is immediate.
 * - `PageHeader`'s identity swap follows the same pattern at a longer duration.
 *
 * @see docs/motion.md
 */
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { motionAvailable, readDurationMs } from '../../theme/motion';

/** Return shape of {@link useAddressCrossfade}. */
export interface AddressCrossfade<T> {
  /** The value to render: the held outgoing one while fading, the live one otherwise. */
  shown: T;
  /** True while the outgoing value fades out. */
  fading: boolean;
}

/**
 * Crossfade `value` whenever `key` changes.
 *
 * @param key - Identity of the place shown; a change plays the fade.
 * @param value - What to render for it; may be a fresh object every render.
 */
export function useAddressCrossfade<T>(key: string, value: T): AddressCrossfade<T> {
  const reduced = useReducedMotion();
  // The swap timer reads the latest value without depending on it — `value` is
  // usually a fresh object each render, and depending on it would re-arm the timer.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });

  const [held, setHeld] = useState<{ key: string; value: T }>({ key, value });
  const [fading, setFading] = useState(false);

  // Adjust during render on a key change, so the fade starts on this very frame.
  if (held.key !== key && !fading) {
    setHeld({ key, value: held.value });
    setFading(true);
  }

  useEffect(() => {
    if (!fading) return;
    // If the key changed again mid-fade, the render-time guard chains another fade:
    // it moves `held.key` without `fading` ever reading false, so the key is a dep.
    const finish = () => {
      setHeld((prev) => ({ key: prev.key, value: latest.current }));
      setFading(false);
    };
    // The hold is the opacity transition's own token, `--dur-quick`.
    const holdMs = reduced || !motionAvailable() ? null : readDurationMs('--dur-quick');
    if (holdMs === null || holdMs <= 0) {
      finish();
      return;
    }
    const timer = window.setTimeout(finish, holdMs);
    return () => window.clearTimeout(timer);
  }, [fading, reduced, held.key]);

  return { shown: fading ? held.value : value, fading };
}
