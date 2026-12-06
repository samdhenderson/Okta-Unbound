/**
 * @module guide/shell/useFitToView
 * @description Scale a frame down until it fits the room it has been given.
 *
 * @remarks
 * - A band is one screen, so the panel inside it must be whole on that screen. The frames are
 *   honest about their size (a palette overlay really is 1120px tall, and the frame is a
 *   deliberate 440px wide), so the fit is a scale, not a crop: the box measures the room it
 *   has and the frame's natural size, and sets `--guide-fit` on the frame.
 * - Both dimensions are measured, because on a phone width binds first. The smaller of the two
 *   ratios wins.
 * - The scale is layout-neutral: a transform does not change `offsetHeight`, so the natural
 *   height stays readable however small the frame is drawn, and setting the token cannot feed
 *   back into the observer.
 * - Below the floor (0.5) the frame would be too small to read, so it overflows instead.
 * - Without `ResizeObserver` (jsdom) the frame renders at full size.
 *
 * @see docs/guide.md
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
      if (!tall) {
        inner.style.setProperty('--guide-fit', '1');
        return;
      }
      // A box may lower the floor (`--guide-fit-floor`): a show's stage is
      // watched rather than read, and is better small than over its headline.
      const floor = parseFloat(getComputedStyle(box).getPropertyValue('--guide-fit-floor'));
      // The floor is for height only: a frame too tall overflows downward,
      // which scrolls, but a frame too wide would scroll the page sideways.
      // A box with no measurable width says nothing about width.
      // A box with no height of its own (a window too short to give it any)
      // says nothing about height, but its width still binds.
      const byHeight = room ? Math.max(Number.isFinite(floor) ? floor : FLOOR, room / tall) : 1;
      const byWidth = wide && across ? across / wide : 1;
      inner.style.setProperty('--guide-fit', Math.min(1, byHeight, byWidth).toFixed(3));
      // Held at the floor and still too tall: the stylesheet crops the frame at
      // its box rather than letting it run over what is around it.
      box.toggleAttribute('data-guide-cropped', room > 0 && room / tall < byHeight);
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
