/**
 * @module guide/shell/Spotlight
 * @description Lights the spot in a frame that the step being read is about, and dims the rest
 * of the frame.
 *
 * @remarks
 * - One rounded hole, drawn over the frame and clipped to it. Its edge is a ring in the brand
 *   colour and everything outside it is the canvas, laid over at partial strength. The hole
 *   travels from spot to spot as the reader moves through the steps.
 * - It sits beside the frame, never inside it. The frame is scaled by `FitBox`, so the
 *   spotlight measures the spot and the frame in viewport pixels and places itself in the
 *   figure's coordinates, which are never transformed.
 * - It never takes a pointer, so a frame stays poke-able under it.
 * - It re-measures whenever the figure, the frame or the lit spot changes size, which keeps
 *   it on target while a reader opens a row in the frame.
 *
 * @see docs/guide.md
 */
import React, { useEffect, useState } from 'react';

export interface SpotlightProps {
  /** The figure: the untransformed box the frame stands in. */
  figure: HTMLElement | null;
  /** The step whose spot to light, or `null` for none. */
  active: number | null;
}

interface Placement {
  /** The step this placement lights. */
  n: number;
  clip: { x: number; y: number; w: number; h: number };
  hole: { x: number; y: number; w: number; h: number };
}

/** Air around a spot, so the ring does not sit on the element's own border. */
const PAD = 6;

function place(figure: HTMLElement, spot: HTMLElement, n: number): Placement | null {
  const stage = figure.querySelector<HTMLElement>('.guide-stage');
  if (!stage) return null;
  const base = figure.getBoundingClientRect();
  const frame = stage.getBoundingClientRect();
  const target = spot.getBoundingClientRect();
  if (!target.width || !target.height) return null;
  return {
    n,
    clip: { x: frame.left - base.left, y: frame.top - base.top, w: frame.width, h: frame.height },
    hole: {
      x: target.left - frame.left - PAD,
      y: target.top - frame.top - PAD,
      w: target.width + PAD * 2,
      h: target.height + PAD * 2,
    },
  };
}

const Spotlight: React.FC<SpotlightProps> = ({ figure, active }) => {
  // The last placement is kept when the light goes off, so the next time it
  // comes on it travels from where it was rather than from the frame's corner.
  // The light is on only while that placement is for the step being read.
  const [placement, setPlacement] = useState<Placement | null>(null);
  // A step whose spot has no box right now (the reader closed what held it).
  const [gone, setGone] = useState<number | null>(null);
  const on = placement !== null && placement.n === active && gone !== active;

  useEffect(() => {
    if (!figure || active === null) return;
    const spot = figure.querySelector<HTMLElement>(`[data-guide-spot="${active}"]`);
    if (!spot) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const next = place(figure, spot, active);
      if (next) setPlacement(next);
      setGone(next ? null : active);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    schedule();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(schedule);
    observer.observe(figure);
    observer.observe(spot);
    const stage = figure.querySelector('.guide-stage');
    if (stage) observer.observe(stage);
    // The spot can move without changing size (a row above it opens), and a
    // scaled frame moves every spot when its scale changes.
    const inner = figure.querySelector('.guide-stage > div');
    const mutations =
      typeof globalThis.MutationObserver === 'function'
        ? new globalThis.MutationObserver(schedule)
        : null;
    if (inner) mutations?.observe(inner, { childList: true, subtree: true, attributes: true });
    return () => {
      observer.disconnect();
      mutations?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [figure, active]);

  return (
    <div
      aria-hidden="true"
      className="guide-spotlight"
      data-on={on || undefined}
      style={
        placement
          ? ({
              left: placement.clip.x,
              top: placement.clip.y,
              width: placement.clip.w,
              height: placement.clip.h,
            } as React.CSSProperties)
          : undefined
      }
    >
      <div
        className="guide-spotlight-hole"
        style={
          placement
            ? ({
                '--hole-x': `${placement.hole.x}px`,
                '--hole-y': `${placement.hole.y}px`,
                width: placement.hole.w,
                height: placement.hole.h,
              } as React.CSSProperties)
            : undefined
        }
      />
    </div>
  );
};

export default Spotlight;
