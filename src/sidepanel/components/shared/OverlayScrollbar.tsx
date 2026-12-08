/**
 * @module sidepanel/components/shared/OverlayScrollbar
 * @description A scroller's scrollbar drawn over its content, so the scroller keeps its full
 * width and a band inside it can reach the panel's edge.
 *
 * @remarks
 * - Mounting it hides the scroller's native scrollbar (`scrollbar-width: none`) and unmounting
 *   restores it, so a scroller never shows both or neither.
 * - The track runs between `insets`, which keeps the thumb off whatever is pinned at the
 *   scroller's top and bottom.
 * - The thumb is `aria-hidden` and never focusable: the scroller itself still scrolls by wheel,
 *   touch, keyboard and assistive tech. Only pointer drag is added.
 *
 * @see docs/page-shell.md
 */
import React, { useEffect, useRef } from 'react';

/** Pixels kept clear at each end of the scroller, for bands pinned there. */
export interface ScrollInsets {
  top: number;
  bottom: number;
}

/** Props for {@link OverlayScrollbar}. */
export interface OverlayScrollbarProps {
  /** The scroller the thumb stands for. */
  scrollerRef: React.RefObject<HTMLElement | null>;
  /** Read on every draw. Omitted, the track runs the scroller's full height. */
  insets?: (scroller: HTMLElement) => ScrollInsets;
}

/** The gap between the track and the insets, and the shortest the thumb gets. */
const TRACK_PAD = 4;
const MIN_THUMB = 24;
/** The thumb's hit width, its visible pill centred in it (`.overlay-thumb`). */
const HIT = 12;
/** Above the page's rows and sticky bands (`z-30`), below the panel top's menu (`z-40`). */
const LAYER = 35;

const NO_INSETS = (): ScrollInsets => ({ top: 0, bottom: 0 });

interface Geometry {
  trackLength: number;
  thumbLength: number;
  max: number;
}

/** The scroller's own scrollbar, drawn over its right edge. */
const OverlayScrollbar: React.FC<OverlayScrollbarProps> = ({ scrollerRef, insets = NO_INSETS }) => {
  const thumbRef = useRef<HTMLDivElement>(null);
  const geometry = useRef<Geometry | null>(null);
  const endDrag = useRef<(() => void) | null>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const thumb = thumbRef.current;
    if (!scroller || !thumb) return;

    const native = scroller.style.scrollbarWidth;
    scroller.style.scrollbarWidth = 'none';

    let frame = 0;
    const draw = () => {
      frame = 0;
      const max = scroller.scrollHeight - scroller.clientHeight;
      const rect = scroller.getBoundingClientRect();
      const { top, bottom } = insets(scroller);
      const trackLength = rect.height - top - bottom - 2 * TRACK_PAD;
      if (max <= 0 || trackLength < 2 * MIN_THUMB) {
        geometry.current = null;
        thumb.style.display = 'none';
        return;
      }
      const thumbLength = Math.max(
        MIN_THUMB,
        (trackLength * scroller.clientHeight) / scroller.scrollHeight,
      );
      const offset = ((trackLength - thumbLength) * scroller.scrollTop) / max;
      geometry.current = { trackLength, thumbLength, max };
      Object.assign(thumb.style, {
        display: '',
        top: `${rect.top + top + TRACK_PAD + offset}px`,
        left: `${rect.right - HIT}px`,
        height: `${thumbLength}px`,
      });
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(draw);
    };

    // Size changes come from the scroller, its content and the bands that publish the
    // insets (an inline custom property, or a tab switching which panel is shown).
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    const observeContent = () => {
      resize?.disconnect();
      resize?.observe(scroller);
      for (const child of scroller.children) resize?.observe(child);
      schedule();
    };
    const content = new window.MutationObserver(observeContent);
    content.observe(scroller, { childList: true });
    const attributes = new window.MutationObserver(schedule);
    attributes.observe(scroller, {
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden'],
    });
    attributes.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    scroller.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    observeContent();

    return () => {
      window.cancelAnimationFrame(frame);
      resize?.disconnect();
      content.disconnect();
      attributes.disconnect();
      scroller.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      scroller.style.scrollbarWidth = native;
    };
  }, [scrollerRef, insets]);

  // A drag follows the pointer on the window, so it keeps going once the pointer leaves the
  // 12px thumb, and ends wherever the button comes up.
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const scroller = scrollerRef.current;
    const g = geometry.current;
    if (event.button !== 0 || !scroller || !g) return;
    event.preventDefault();
    endDrag.current?.();
    const thumb = event.currentTarget;
    const from = { pointerY: event.clientY, scrollTop: scroller.scrollTop };
    const pxPerPx = g.max / Math.max(1, g.trackLength - g.thumbLength);
    const move = (e: globalThis.PointerEvent) => {
      scroller.scrollTop = from.scrollTop + (e.clientY - from.pointerY) * pxPerPx;
    };
    const end = () => {
      delete thumb.dataset.dragging;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      endDrag.current = null;
    };
    thumb.dataset.dragging = '';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    endDrag.current = end;
  };

  useEffect(() => () => endDrag.current?.(), []);

  return (
    <div
      ref={thumbRef}
      aria-hidden="true"
      data-testid="overlay-scrollbar"
      className="overlay-thumb"
      style={{ display: 'none', position: 'fixed', zIndex: LAYER, width: HIT }}
      onPointerDown={onPointerDown}
    />
  );
};

export default OverlayScrollbar;
