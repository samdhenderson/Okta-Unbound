/**
 * @module guide/shell/Callout
 * @description The steps beside a frame, and the spots in the frame they describe.
 *
 * @remarks
 * - `Marker` wraps the piece of the frame a step is about and marks it as spot `n`. `Legend`
 *   lists the steps, numbered. A chapter renders one `Legend` per scene and as many `Marker`s
 *   as the legend has rows, so the two never drift.
 * - A step's number is printed once, in the legend. The frame is not numbered: the step being
 *   read lights its spot (`Spotlight`), and every other part of the frame dims.
 * - Which step is being read is the scene's (`useSceneSteps`): the one under the reading line
 *   as the page scrolls, or the one the pointer or focus is on. The legend only draws it, as
 *   `data-active` on the row, so a story can read it too.
 *
 * @see docs/guide.md
 */
import React from 'react';

export interface MarkerProps {
  /** The step this spot belongs to. Matches a `Legend` row. */
  n: number;
  /** The element the step is about. */
  children: React.ReactNode;
}

/**
 * Marks a piece of the frame as step `n`'s spot. It draws nothing of its own:
 * the scene's spotlight finds it by `data-guide-spot` and lights it while its
 * step is the one being read.
 */
export const Marker: React.FC<MarkerProps> = ({ n, children }) => (
  <div className="relative" data-guide-spot={n}>
    {children}
  </div>
);

export interface LegendItem {
  /** Sentence for this number. Keep it to one line where it can be. */
  text: React.ReactNode;
}

export interface LegendProps {
  /** Rows in marker order; row one is marker one. */
  items: ReadonlyArray<LegendItem>;
  /** The step being read, 1-based, or `null` for none in particular. */
  active?: number | null;
  /** The pointer or focus is on a step (`null` when it leaves). */
  onPoint?: (n: number | null) => void;
}

/** The numbered steps beside a frame. */
export const Legend: React.FC<LegendProps> = ({ items, active = null, onPoint }) => (
  <ol
    className="guide-legend rise-in-stagger flex flex-col"
    data-testid="guide-legend"
    data-reading={active === null ? undefined : true}
    onPointerLeave={onPoint ? () => onPoint(null) : undefined}
    onBlur={onPoint ? () => onPoint(null) : undefined}
  >
    {items.map((item, index) => {
      const n = index + 1;
      return (
        <li
          key={index}
          className="guide-step flex items-start gap-3.5 text-neutral-900"
          style={{ '--guide-i': index } as React.CSSProperties}
          data-step={n}
          data-active={active === n || undefined}
          aria-current={active === n ? 'step' : undefined}
          // A real move, not a step sliding under a resting cursor as the page
          // scrolls (the browser reports that as a move with no distance).
          onPointerMove={
            onPoint
              ? (event) => {
                  if (event.movementX || event.movementY) onPoint(n);
                }
              : undefined
          }
          onFocus={onPoint ? () => onPoint(n) : undefined}
        >
          <span className="guide-step-n mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums">
            {n}
          </span>
          <span className="guide-step-text min-w-0">{item.text}</span>
        </li>
      );
    })}
  </ol>
);
