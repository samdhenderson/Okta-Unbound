/**
 * @module guide/chapters/history/hot
 * @description The hover and focus tie between a marked element and its legend line.
 * @see docs/guide.md
 */
import React from 'react';
import type { HotProps, HotSpot } from './hotSpot';

interface HotLineProps extends HotProps {
  /** The scene this element belongs to. */
  scene: string;
  /** The marker number. */
  n: number;
  children: React.ReactNode;
}

interface HotTargetProps extends HotLineProps {
  /**
   * Hover shadow for a target the reader can act on. A row that opens takes
   * it; a static frame does not, since a lift promises a click.
   */
  lift?: boolean;
  /**
   * Arrival order inside the frame. Set, the target rises in this many steps
   * after its stage has settled, so the entries land in marker order and the
   * legend follows. Unset, it renders in place with its stage.
   */
  arrive?: number;
}

/**
 * The element a marker points at, wrapped so it can light its legend line.
 * The wrapper carries the lift rather than the row: `ListRow` clips its
 * body's disclosure with `overflow-hidden`, which would clip a shadow too.
 *
 * The arrival delay is measured from the same clock as the stage's own lead
 * (`guide.css`), so a row never rises before the frame it sits in. It fills
 * `backwards` only: `rise-in` ends at the row's resting values, and a forwards
 * fill would keep the wrapper a stacking context for nothing.
 */
const HotTarget: React.FC<HotTargetProps> = ({ scene, n, hot, onHot, lift, arrive, children }) => {
  const spot: HotSpot = `${scene}:${n}`;
  const lit = hot === spot;
  const arrival =
    arrive === undefined
      ? undefined
      : ({
          animation: 'var(--animate-rise-in)',
          animationFillMode: 'backwards',
          animationDelay: `calc(var(--guide-t0) + var(--guide-lead-stage) + var(--guide-cascade-step) * ${arrive})`,
        } as React.CSSProperties);
  return (
    <div
      className={`rounded-md ring-primary-highlight transition-shadow duration-(--dur-instant) ease-(--ease-standard) data-lit:ring-2 ${lift ? 'lift' : ''}`}
      style={arrival}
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
const HotLine: React.FC<HotLineProps> = ({ scene, n, hot, onHot, children }) => {
  const spot: HotSpot = `${scene}:${n}`;
  const lit = hot === spot;
  return (
    <span
      className="-mx-1.5 -my-0.5 box-decoration-clone rounded-sm px-1.5 py-0.5 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-lit:bg-primary-light"
      data-lit={lit || undefined}
      onPointerEnter={() => onHot(spot)}
      onPointerLeave={() => onHot(null)}
    >
      {children}
    </span>
  );
};

export { HotTarget, HotLine };
