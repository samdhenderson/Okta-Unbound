/**
 * @module guide/shell/useScrolled
 * @description Whether the page has scrolled past a threshold. The dock reads it to frost its
 * backdrop once the page moves under it.
 *
 * @remarks
 * - One passive `scroll` listener.
 * - Starts from the real scroll position, so a reload mid-page does not flash the resting
 *   state.
 */
import { useEffect, useState } from 'react';

/** True once `window.scrollY` is past `threshold` pixels. */
export function useScrolled(threshold: number): boolean {
  const [scrolled, setScrolled] = useState(
    () => typeof window !== 'undefined' && window.scrollY > threshold,
  );

  useEffect(() => {
    const read = () => setScrolled(window.scrollY > threshold);
    read();
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, [threshold]);

  return scrolled;
}
