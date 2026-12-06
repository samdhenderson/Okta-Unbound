/**
 * @module guide/shell/Callout
 * @description Numbered markers that tie a spot on the stage to a line of explanation beside
 * it.
 *
 * @remarks
 * - `Marker` sits on the frame. `Legend` lists the same numbers with their sentences. A
 *   chapter renders one `Legend` per stage and as many `Marker`s as the legend has rows, so
 *   the two never drift.
 * - `Legend` rows cascade in after their stage (`.guide-legend` in `guide.css`, on top of
 *   the shared `rise-in-stagger` family). Markers never animate: a dot that moves is a dot a
 *   reader loses.
 *
 * @see docs/guide.md
 */
import React from 'react';

export interface MarkerProps {
  /** The number shown in the marker. Matches a `Legend` row. */
  n: number;
  /**
   * Where along the wrapped element the marker sits: centred on it (the default,
   * right for a row) or at its top (right for a tall block).
   */
  align?: 'center' | 'top';
  /** The element the marker points at. */
  children: React.ReactNode;
}

const ALIGN: Record<NonNullable<MarkerProps['align']>, string> = {
  center: 'top-1/2 -translate-y-1/2',
  top: 'top-2',
};

/**
 * Wraps a piece of the frame and pins a numbered dot in the stage's left
 * gutter beside it. The dot sits outside the wrapped element, in the gutter
 * `Stage` reserves, so the element can keep its own rounded corners and
 * `overflow-hidden` without clipping the number.
 */
export const Marker: React.FC<MarkerProps> = ({ n, align = 'center', children }) => (
  <div className="relative">
    {children}
    <span
      aria-hidden="true"
      className={`absolute -left-7 ${ALIGN[align]} z-10 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-white shadow-dock`}
    >
      {n}
    </span>
  </div>
);

export interface LegendItem {
  /** Sentence for this number. Keep it to one line where it can be. */
  text: React.ReactNode;
}

export interface LegendProps {
  /** Rows in marker order; row one is marker one. */
  items: ReadonlyArray<LegendItem>;
}

/** The numbered sentences beside a stage. */
export const Legend: React.FC<LegendProps> = ({ items }) => (
  <ol className="guide-legend rise-in-stagger flex flex-col gap-3.5" data-testid="guide-legend">
    {items.map((item, index) => (
      <li
        key={index}
        className="flex items-start gap-3 text-sm leading-relaxed text-neutral-900"
        style={{ '--guide-i': index } as React.CSSProperties}
      >
        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold tabular-nums text-white">
          {index + 1}
        </span>
        <span className="min-w-0">{item.text}</span>
      </li>
    ))}
  </ol>
);
