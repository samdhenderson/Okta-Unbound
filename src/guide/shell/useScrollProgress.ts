/**
 * @module guide/shell/useScrollProgress
 * @description Reads where an element is against the viewport, once per frame, while it is near
 * the screen.
 *
 * @remarks
 * - The guide's motion follows the scroll and never drives it. Every scroll listener here is
 *   passive, so the browser's own scrolling (wheel, trackpad momentum, touch, keys, find in
 *   page) is untouched.
 * - An `IntersectionObserver` with a screen of margin starts and stops the listener, and a
 *   scroll burst is folded into one `requestAnimationFrame`, so the callback runs at most once
 *   a frame.
 * - `trackProgress` is the arithmetic, pure, for a tall section with a sticky child: how far
 *   through its own scroll the page is.
 *
 * @see docs/guide.md
 */
import { useEffect, useRef } from 'react';

/** What a frame callback is handed. */
export interface ScrollReading {
  /** The element's box, in viewport coordinates. */
  rect: globalThis.DOMRect;
  /** The viewport's height in CSS pixels. */
  viewport: number;
}

/**
 * How far the page is through a tall section that holds a sticky child, from
 * `0` (its top has just reached the viewport's top) to `1` (its bottom has just
 * reached the viewport's bottom). A section no taller than the screen has no
 * scroll of its own, and reads `1` once its top has reached the viewport's top.
 */
export function trackProgress(top: number, height: number, viewport: number): number {
  const travel = height - viewport;
  if (travel <= 0) return top <= 0 ? 1 : 0;
  return Math.min(1, Math.max(0, -top / travel));
}

/**
 * Call `onFrame` with the element's reading on every frame the page scrolls or
 * resizes while the element is within a screen of the viewport, and once when
 * it first comes near.
 *
 * @param node - The element to read. `null` does nothing.
 * @param onFrame - Kept in a ref, so an inline callback does not restart the
 *   observer on every render.
 * @param enabled - `false` detaches everything; a caller's no-motion path.
 */
export function useScrollProgress(
  node: HTMLElement | null,
  onFrame: (reading: ScrollReading) => void,
  enabled = true,
): void {
  const callback = useRef(onFrame);
  useEffect(() => {
    callback.current = onFrame;
  });

  useEffect(() => {
    if (!node || !enabled) return;
    let frame = 0;
    let listening = false;

    const read = () => {
      frame = 0;
      const viewport = window.innerHeight || document.documentElement.clientHeight;
      callback.current({ rect: node.getBoundingClientRect(), viewport });
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };
    const listen = (on: boolean) => {
      if (on === listening) return;
      listening = on;
      if (on) {
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule);
        schedule();
      } else {
        window.removeEventListener('scroll', schedule);
        window.removeEventListener('resize', schedule);
      }
    };

    // No observer (an old engine, a test): listen always, which is only slower.
    if (typeof IntersectionObserver !== 'function') {
      listen(true);
      return () => {
        listen(false);
        if (frame) window.cancelAnimationFrame(frame);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const near = entries.some((entry) => entry.isIntersecting);
        listen(near);
        // Leaving: one last reading, so a section scrolled past at speed settles
        // on its far state rather than the last frame it happened to catch.
        if (!near) read();
      },
      { rootMargin: '100% 0px 100% 0px' },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      listen(false);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [node, enabled]);
}
