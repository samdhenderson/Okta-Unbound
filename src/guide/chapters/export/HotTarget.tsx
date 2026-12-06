/**
 * @module guide/chapters/export/HotTarget
 * @description The ring a marked element wears while its legend row is under the pointer.
 * @see docs/guide.md
 */
import React from 'react';
import type { HotLink } from './hotLink';

interface HotTargetProps {
  /** The marker number this element answers to. */
  n: number;
  link: HotLink;
  children: React.ReactNode;
}

/**
 * Wraps the element inside a `Marker`. While its legend row is under the
 * pointer, or it holds focus itself, it wears a soft ring. The ring is a box
 * shadow with an offset in the canvas colour, so it costs no layout and never
 * shifts what the marker points at.
 */
const HotTarget: React.FC<HotTargetProps> = ({ n, link, children }) => {
  const hot = link.hot === n;
  return (
    <div
      data-hot={hot ? 'true' : undefined}
      className={`rounded-md transition-shadow duration-(--dur-instant) ease-(--ease-standard) ${
        hot ? 'ring-2 ring-primary/40 ring-offset-2 ring-offset-canvas' : ''
      }`}
      onPointerEnter={() => link.setHot(n)}
      onPointerLeave={() => link.setHot(null)}
      onFocus={() => link.setHot(n)}
      onBlur={() => link.setHot(null)}
    >
      {children}
    </div>
  );
};

export default HotTarget;
