/**
 * @module guide/chapters/launchpad/SpotLayer
 * @description Marks spots inside a frame a chapter cannot reach into: one `Marker` per step,
 * laid over the element a selector names and kept on it as the frame changes.
 * @see docs/guide.md
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { Marker } from '../../shell/Callout';

export interface SpotLayerProps {
  /** One selector per step, relative to the frame. Step one is the first. Keep it stable. */
  spots: ReadonlyArray<string>;
  /** The frame. */
  children: React.ReactNode;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A step whose element is not on the frame right now. */
const NOWHERE: Box = { x: 0, y: 0, w: 0, h: 0 };

const sameBoxes = (a: ReadonlyArray<Box>, b: ReadonlyArray<Box>) =>
  a.length === b.length &&
  a.every((box, i) => box.x === b[i].x && box.y === b[i].y && box.w === b[i].w && box.h === b[i].h);

/**
 * The frame with a `Marker` over each named spot. The markers sit in an overlay
 * that takes no pointer, so the frame under it stays poke-able. A step whose
 * element is missing keeps its marker, at no size, so the spotlight can find it
 * when the element arrives.
 */
const SpotLayer: React.FC<SpotLayerProps> = ({ spots, children }) => {
  const root = useRef<HTMLDivElement | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const [boxes, setBoxes] = useState<ReadonlyArray<Box>>(() => spots.map(() => NOWHERE));

  useLayoutEffect(() => {
    const base = root.current;
    const inner = frame.current;
    if (!base || !inner) return;
    let pending = 0;
    const measure = () => {
      pending = 0;
      const origin = base.getBoundingClientRect();
      // The frame may be drawn scaled (`FitBox`); the markers are laid out unscaled.
      const scale = base.offsetWidth ? origin.width / base.offsetWidth : 1;
      if (!scale) return;
      const next = spots.map((selector) => {
        const rect = inner.querySelector(selector)?.getBoundingClientRect();
        if (!rect || !rect.width || !rect.height) return NOWHERE;
        const at = (value: number) => Math.round((value / scale) * 2) / 2;
        return {
          x: at(rect.left - origin.left),
          y: at(rect.top - origin.top),
          w: at(rect.width),
          h: at(rect.height),
        };
      });
      setBoxes((previous) => (sameBoxes(previous, next) ? previous : next));
    };
    const schedule = () => {
      if (!pending) pending = window.requestAnimationFrame(measure);
    };
    measure();
    const resizes = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    resizes?.observe(base);
    const mutations =
      typeof globalThis.MutationObserver === 'function'
        ? new globalThis.MutationObserver(schedule)
        : null;
    mutations?.observe(inner, { childList: true, subtree: true, attributes: true });
    // A spot that travels in is only where it belongs once its motion ends.
    inner.addEventListener('transitionend', schedule);
    inner.addEventListener('animationend', schedule);
    return () => {
      resizes?.disconnect();
      mutations?.disconnect();
      inner.removeEventListener('transitionend', schedule);
      inner.removeEventListener('animationend', schedule);
      if (pending) window.cancelAnimationFrame(pending);
    };
  }, [spots]);

  return (
    <div ref={root} className="relative">
      <div ref={frame}>{children}</div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {spots.map((selector, index) => {
          const box = boxes[index] ?? NOWHERE;
          return (
            <div key={selector} className="absolute" style={{ left: box.x, top: box.y }}>
              <Marker n={index + 1}>
                <div style={{ width: box.w, height: box.h }} />
              </Marker>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SpotLayer;
