/**
 * @module sidepanel/hooks/useReducedMotion
 * @description Tracks the user's `prefers-reduced-motion` preference live.
 *
 * @remarks
 * - `tailwind.css` already freezes animation and transition durations under
 *   `prefers-reduced-motion: reduce`, but imperative motion such as
 *   `scrollIntoView({ behavior: 'smooth' })` takes a JS option no CSS override can
 *   suppress. Components doing that read this hook to pick `'smooth'` or `'auto'`.
 * - A `change` listener keeps it live if the OS setting flips while the panel is open.
 */
import { useState, useEffect } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

/** True when the OS is currently set to reduce motion. */
function prefersReduced(): boolean {
  return typeof window.matchMedia !== 'undefined' && window.matchMedia(QUERY).matches;
}

/**
 * Subscribe to whether the user has requested reduced motion.
 *
 * @returns `true` when `prefers-reduced-motion: reduce` currently matches,
 * `false` otherwise. Updates live if the OS setting changes.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => prefersReduced());

  useEffect(() => {
    if (typeof window.matchMedia === 'undefined') {
      return;
    }
    const mql = window.matchMedia(QUERY);
    const update = () => setReduced(mql.matches);
    // Sync once in case the preference changed between the initial render and mount.
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  return reduced;
}
