/**
 * @module guide/chapters/selection/HotSpotParts
 * @description The marked element and the legend sentence that light each other on hover.
 * @see docs/guide.md
 */
import React from 'react';
import type { HotProps, HotSpot } from './useHotSpot';

interface HotSpotProps extends HotProps {
  /** The scene this element belongs to. */
  scene: string;
  /** The marker number. */
  n: number;
  children: React.ReactNode;
}

/** The element a marker points at, wrapped so it can light its legend line. */
export const HotTarget: React.FC<HotSpotProps> = ({ scene, n, hot, onHot, children }) => {
  const spot: HotSpot = `${scene}:${n}`;
  return (
    <div
      className="rounded-md ring-primary-highlight transition-shadow duration-(--dur-instant) ease-(--ease-standard) data-lit:ring-2"
      data-spot={spot}
      data-lit={hot === spot || undefined}
      onPointerEnter={() => onHot(spot)}
      onPointerLeave={() => onHot(null)}
      onFocus={() => onHot(spot)}
      onBlur={() => onHot(null)}
    >
      {children}
    </div>
  );
};

/** A legend sentence that lights with the element its number marks. */
export const HotLine: React.FC<HotSpotProps> = ({ scene, n, hot, onHot, children }) => {
  const spot: HotSpot = `${scene}:${n}`;
  return (
    <span
      className="-mx-1.5 -my-0.5 box-decoration-clone rounded-sm px-1.5 py-0.5 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-lit:bg-primary-light"
      data-spot={spot}
      data-lit={hot === spot || undefined}
      onPointerEnter={() => onHot(spot)}
      onPointerLeave={() => onHot(null)}
    >
      {children}
    </span>
  );
};
