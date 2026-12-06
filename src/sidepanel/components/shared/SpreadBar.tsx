/**
 * @module sidepanel/components/shared/SpreadBar
 * @description A distribution as a single segmented bar: shares drawn to scale, with the paint
 * decided by the caller.
 *
 * @remarks
 * - It owns the geometry and nothing else. Which colour a segment takes is always the caller's
 *   decision, because callers answer that differently (a sequential ramp by row order for
 *   attribute values, a lookup by bucket name for MFA enrollment).
 * - The bar is `aria-hidden`: it states proportions with no labels, and its segment tooltips are
 *   pointer-only. A caller that renders it must state the same distribution in words somewhere
 *   a screen reader reaches.
 *
 * @see docs/components.md
 */
import React from 'react';

/** One drawn segment. */
export interface SpreadBarSegment {
  /** React key, unique within the bar. */
  key: string;
  /** Pointer tooltip, in the caller's wording since only it knows the units. */
  title: string;
  /** The segment's share. Drawn through `flex-grow`, so any consistent unit works. */
  count: number;
  /** A CSS `background` value. Comes from the theme's chart palette, never a literal. */
  background: string;
}

/** Props for {@link SpreadBar}. */
export interface SpreadBarProps {
  /** The segments to draw, in order. Renders nothing when empty. */
  segments: readonly SpreadBarSegment[];
  /** Layout classes only, never colour. */
  className?: string;
}

/** A segmented proportion bar. */
const SpreadBar: React.FC<SpreadBarProps> = ({ segments, className = '' }) => {
  if (segments.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className={`flex h-3 w-full gap-px overflow-hidden rounded-full bg-neutral-100 ${className}`}
    >
      {segments.map((segment) => (
        <div
          key={segment.key}
          title={segment.title}
          /*
            The segment's share *is* its count, so `flex-grow` carries it and no
            width is computed. `min-width` keeps a one-member value visible.
          */
          style={{ background: segment.background, flexGrow: segment.count, flexBasis: 0 }}
          className="min-w-1"
        />
      ))}
    </div>
  );
};

export default SpreadBar;
