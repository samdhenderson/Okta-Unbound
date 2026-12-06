/**
 * @module guide/chapters/policies/hot
 * @description The two ends of the Policies chapter's marker-to-legend tie: the marked element that rings and the legend sentence that tints.
 * @see docs/guide.md
 */
import React from 'react';
import type { HotProps, HotSpot } from './useHotSpot';

interface HotLineProps extends HotProps {
  /** The scene this element belongs to. */
  scene: string;
  /** The marker number. */
  n: number;
  children: React.ReactNode;
}

interface HotTargetProps extends HotLineProps {
  /**
   * Hover shadow for a target the reader can act on. A card that opens takes
   * it; a static state does not, since a lift promises a click.
   */
  lift?: boolean;
}

/**
 * The element a marker points at, wrapped so it can light its legend line.
 * The wrapper carries the lift rather than the card: `ListRow` clips its
 * body's disclosure with `overflow-hidden`, which would clip a shadow too.
 */
export const HotTarget: React.FC<HotTargetProps> = ({ scene, n, hot, onHot, lift, children }) => {
  const spot: HotSpot = `${scene}:${n}`;
  const lit = hot === spot;
  return (
    <div
      className={`rounded-md ring-primary-highlight transition-shadow duration-(--dur-instant) ease-(--ease-standard) data-lit:ring-2 ${lift ? 'lift' : ''}`}
      data-spot={spot}
      data-lit={lit || undefined}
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
export const HotLine: React.FC<HotLineProps> = ({ scene, n, hot, onHot, children }) => {
  const spot: HotSpot = `${scene}:${n}`;
  const lit = hot === spot;
  return (
    <span
      className="-mx-1.5 -my-0.5 box-decoration-clone rounded-sm px-1.5 py-0.5 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-lit:bg-primary-light"
      data-spot={spot}
      data-lit={lit || undefined}
      onPointerEnter={() => onHot(spot)}
      onPointerLeave={() => onHot(null)}
    >
      {children}
    </span>
  );
};
