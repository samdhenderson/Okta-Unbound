/**
 * @module guide/shell/useFitToView
 * @description Scale a frame down until it fits the room it has been given.
 *
 * A chapter's bands are one screen each, so the panel inside a band must be
 * whole on that screen: a reader should never scroll through a frame to reach
 * the rest of the product. The frames themselves are honest about their size
 * (a palette overlay really is 1120px tall, and the frame is a deliberate
 * 440px wide), so the fit is a scale, not a crop: the box measures the room it
 * has and the frame's natural size, and sets `--guide-fit` on the frame.
 *
 * Both dimensions, because a phone is the case where width binds first. The
 * frame is wider than a 360px handset, and a fit that only watched height left
 * it hanging over both edges and the page scrolling sideways on six of the
 * twelve chapters. The smaller of the two ratios wins, so the frame is whole
 * in the direction that pinches.
 *
 * The scale is layout-neutral, which is what makes the measurement stable: a
 * transform does not change `offsetHeight`, so the natural height stays
 * readable however small the frame is drawn, and setting the token cannot
 * feed back into the observer.
 *
 * Below {@link FLOOR} the frame would be too small to read, so it is allowed
 * to overflow instead. No environment without `ResizeObserver` (jsdom) is
 * left holding a scale: the frame simply renders at full size.
 */
import { useCallback, useEffect, useState } from 'react';

/** The smallest a frame may be drawn before overflowing is the better answer. */
const FLOOR = 0.5;

/** A callback ref for the box whose single child is the frame to fit. */
export function useFitToView(): (node: HTMLElement | null) => void {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const ref = useCallback((node: HTMLElement | null) => setBox(node), []);

  useEffect(() => {
    if (!box) return;
    const inner = box.firstElementChild;
    if (!(inner instanceof HTMLElement)) return;

    const fit = () => {
      // Natural, not drawn: a transform leaves `offsetWidth`/`offsetHeight`
      // alone, so these stay the frame's own size however small it is drawn and
      // the token cannot feed back into the observer.
      const tall = inner.offsetHeight;
      const wide = inner.offsetWidth;
      const room = box.clientHeight;
      const across = box.clientWidth;
      if (!tall || !room) {
        inner.style.setProperty('--guide-fit', '1');
        return;
      }
      const ratios = [room / tall];
      // A box with no measurable width says nothing about width; only a real
      // measurement is allowed to shrink the frame.
      if (wide && across) ratios.push(across / wide);
      inner.style.setProperty(
        '--guide-fit',
        Math.min(1, Math.max(FLOOR, Math.min(...ratios))).toFixed(3),
      );
    };

    fit();
    if (typeof ResizeObserver !== 'function') return;
    // The room changes with the window; the frame's own height changes with
    // the beat, when one opens a modal or pours a list in.
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [box]);

  return ref;
}
