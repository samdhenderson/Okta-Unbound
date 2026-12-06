/**
 * @module guide/shell/useKeepPlace
 * @description Keeps the reader's place in a chapter when the window changes shape.
 *
 * @remarks
 * - Most of the guide's lengths answer to the window, so a resize (or a turned phone) changes
 *   every one of them while the scroll position stays the same number of pixels. The
 *   browser's own scroll anchoring cannot help, because everything above the anchor moved.
 * - The place is kept as a section and a fraction of the way through it, read at a line a
 *   third of the way down the screen as the reader scrolls, and restored on the frame after
 *   the window takes its new shape.
 *
 * @see docs/guide.md
 */
import { useEffect } from 'react';

/** The sections a place is kept in. */
const SECTIONS = '.guide-show, .guide-scene, .guide-band, .guide-footer';

/** Where the place is read, as a fraction of the viewport's height. */
const LINE = 1 / 3;

interface Place {
  section: Element;
  fraction: number;
}

function readPlace(): Place | null {
  const line = window.innerHeight * LINE;
  for (const section of document.querySelectorAll(SECTIONS)) {
    const box = section.getBoundingClientRect();
    if (box.top <= line && box.bottom > line && box.height > 0) {
      return { section, fraction: (line - box.top) / box.height };
    }
  }
  return null;
}

/** Hold the section at the reading line at the reading line across a resize. */
export function useKeepPlace(): void {
  useEffect(() => {
    let place: Place | null = null;
    let frame = 0;
    let restoring = false;
    const remember = () => {
      if (frame || restoring) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        place = readPlace();
      });
    };
    const restore = () => {
      const kept = place;
      if (!kept || !kept.section.isConnected) return;
      restoring = true;
      window.requestAnimationFrame(() => {
        const box = kept.section.getBoundingClientRect();
        const line = window.innerHeight * LINE;
        const delta = box.top + box.height * kept.fraction - line;
        if (Math.abs(delta) > 1) {
          window.scrollTo({ top: window.scrollY + delta, behavior: 'instant' });
        }
        restoring = false;
      });
    };
    remember();
    window.addEventListener('scroll', remember, { passive: true });
    window.addEventListener('resize', restore);
    return () => {
      window.removeEventListener('scroll', remember);
      window.removeEventListener('resize', restore);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
}
