/**
 * @module sidepanel/components/shared/StableWidth
 * @description Reserve the width a readout will eventually need, so its neighbours
 * are laid out once instead of every time it changes (`D-053`).
 *
 * The reservation is a hidden twin rendered in the same grid cell, not a
 * `min-w-[…]`: the browser measures the widest state in the reader's own font at
 * the reader's own zoom, so no hard-coded width has to be re-guessed when the copy
 * changes. The twin is `aria-hidden`, so only the live child is announced.
 *
 * It reserves the box but not its contents: a readout whose digits change width
 * still twitches inside it, so a numeric readout also carries `tabular-nums`.
 */
import React from 'react';

/** Props for {@link StableWidth}. */
export interface StableWidthProps {
  /**
   * The widest state this slot will ever hold — the longest label, the fullest
   * number, the badged form of a control. Rendered invisibly to set the floor.
   */
  reserve: React.ReactNode;
  /** What is actually shown. */
  children: React.ReactNode;
  /**
   * How the live child sits in the reserved box. Defaults to `start`; `end` suits a
   * right-aligned numeric readout, `center` a chip or badge.
   */
  align?: 'start' | 'center' | 'end';
  /** Extra classes for the outer box — layout only (`shrink-0`, `text-right`). */
  className?: string;
}

const ALIGNMENT: Record<NonNullable<StableWidthProps['align']>, string> = {
  start: 'justify-self-start',
  center: 'justify-self-center',
  end: 'justify-self-end',
};

/**
 * Hold a slot open at the width of its widest state. Both children occupy one grid
 * cell, so the cell sizes to the larger of the two.
 *
 * @param props - See {@link StableWidthProps}.
 */
const StableWidth: React.FC<StableWidthProps> = ({
  reserve,
  children,
  align = 'start',
  className = '',
}) => (
  <span className={`grid ${className}`.trim()}>
    {/* Both children share one cell, so the cell sizes to the wider of the two. */}
    <span
      aria-hidden="true"
      // `src/test/setup.ts` and `.storybook/preview.tsx` add this attribute to
      // Testing Library's `defaultIgnore`, so the twin is invisible to a text query
      // as well as to the reader. Without it every reserved label matches twice.
      data-reserve-width="true"
      className="invisible col-start-1 row-start-1 select-none whitespace-nowrap"
    >
      {reserve}
    </span>
    <span className={`col-start-1 row-start-1 ${ALIGNMENT[align]}`}>{children}</span>
  </span>
);

export default StableWidth;
