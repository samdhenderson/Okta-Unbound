/**
 * @module sidepanel/components/shared/SpreadBar
 * @description A distribution as a single segmented bar: shares drawn to scale, with the paint
 * decided by the caller.
 *
 * @remarks
 * - It owns the geometry and nothing else. Which colour a segment takes is always the caller's
 *   decision, because callers answer that differently (a sequential ramp by row order for
 *   attribute values, a lookup by bucket name for MFA enrollment).
 * - With no selectable segment the bar is `aria-hidden`: it states proportions with no labels, and
 *   its segment tooltips are pointer-only. A caller that renders it that way must state the same
 *   distribution in words somewhere a screen reader reaches.
 * - A segment that carries `onSelect` is a real button with its own accessible name, and the bar
 *   is then exposed to assistive tech.
 *
 * @see docs/components.md
 */
import React from 'react';

interface SpreadBarSegmentBase {
  /** React key, unique within the bar. */
  key: string;
  /** Pointer tooltip, in the caller's wording since only it knows the units. */
  title: string;
  /** The segment's share. Drawn through `flex-grow`, so any consistent unit works. */
  count: number;
  /** A CSS `background` value. Comes from the theme's chart palette, never a literal. */
  background: string;
}

/** A segment that only draws its share. */
export interface SpreadBarStaticSegment extends SpreadBarSegmentBase {
  onSelect?: never;
  label?: never;
  dimmed?: never;
  disabled?: never;
}

/** A segment that is also a button, for a bar whose values filter something. */
export interface SpreadBarSelectableSegment extends SpreadBarSegmentBase {
  onSelect: () => void;
  /** Accessible name of the segment's button. */
  label: string;
  /** Recedes the segment while another one holds the selection. */
  dimmed?: boolean;
  /** Keeps the button in place but inert, for a bucket that cannot be selected. */
  disabled?: boolean;
}

/** One drawn segment. */
export type SpreadBarSegment = SpreadBarStaticSegment | SpreadBarSelectableSegment;

/** Props for {@link SpreadBar}. */
export interface SpreadBarProps {
  /** The segments to draw, in order. Renders nothing when empty. */
  segments: readonly SpreadBarSegment[];
  /** Layout classes only, never colour. */
  className?: string;
}

const isSelectable = (segment: SpreadBarSegment): segment is SpreadBarSelectableSegment =>
  segment.onSelect !== undefined;

/*
  `.press-subtle` because adjacent narrow targets would lurch under the full press scale.
  The focused segment is lifted so its ring is not painted over by its neighbours.
*/
const selectableClasses =
  'press-subtle h-full min-w-1 focus:outline-none focus:relative focus:z-10 focus:ring-2 focus:ring-primary';

/** A segmented proportion bar. */
const SpreadBar: React.FC<SpreadBarProps> = ({ segments, className = '' }) => {
  if (segments.length === 0) return null;

  const interactive = segments.some(isSelectable);

  return (
    <div
      aria-hidden={interactive ? undefined : 'true'}
      className={`flex h-3 w-full gap-px overflow-hidden rounded-full bg-neutral-100 ${className}`}
    >
      {segments.map((segment) => {
        /*
          The segment's share *is* its count, so `flex-grow` carries it and no
          width is computed. `min-width` keeps a one-member value visible.
        */
        const style = { background: segment.background, flexGrow: segment.count, flexBasis: 0 };
        if (!isSelectable(segment)) {
          return <div key={segment.key} title={segment.title} style={style} className="min-w-1" />;
        }
        return (
          <button
            key={segment.key}
            type="button"
            disabled={segment.disabled}
            onClick={segment.onSelect}
            title={segment.title}
            aria-label={segment.label}
            style={style}
            className={`${selectableClasses} ${
              segment.disabled ? 'cursor-default' : 'cursor-pointer'
            } ${segment.dimmed ? 'opacity-35 hover:opacity-70' : 'hover:opacity-80'}`}
          />
        );
      })}
    </div>
  );
};

export default SpreadBar;
