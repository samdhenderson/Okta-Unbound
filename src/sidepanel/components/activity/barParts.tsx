/**
 * @module sidepanel/components/activity/barParts
 * @description The three pieces the activity bar's condensed and full trees both need: the
 * status dot, the progress track, and the collapse chevron.
 *
 * @remarks
 * - The two layouts are separate trees that are swapped, not cross-faded. Anything common
 *   to both has to be a component, to avoid duplication at the call site.
 * - The swap keeps one mounted Cancel control and one `role="status"` live region. A
 *   crossfade would mount both trees at once and duplicate them.
 *
 * @see docs/activity.md
 */
import React from 'react';
import Icon from '../shared/Icon';

/**
 * The bar's live-state dot. `.motion-exempt`: the pulse encodes "the scheduler
 * is busy", not a decorative entrance, so it keeps animating under
 * `prefers-reduced-motion`.
 */
export const StatusDot: React.FC<{
  /** Whether to pulse: anything other than fully idle. */
  busy: boolean;
  /** A design-token CSS custom-property expression for the dot's colour. */
  colorVar: string;
}> = ({ busy, colorVar }) => (
  <div
    aria-hidden="true"
    className={`motion-exempt h-2 w-2 shrink-0 rounded-full shadow-sm ${busy ? 'animate-pulse' : ''}`}
    style={{ backgroundColor: colorVar }}
  />
);

/**
 * The hairline progress track along the bar's bottom edge. Stays mounted at 0%
 * when idle, so gaining progress never changes the bar's height. `--dur-tell`
 * blends the scheduler's fractional ticks into one sweep instead of a twitching
 * stub; width only, so nothing around it can move.
 */
export const ProgressTrack: React.FC<{
  /** Completion, 0–100. */
  percentage: number;
}> = ({ percentage }) => (
  <div
    role="progressbar"
    aria-label="Operation progress"
    aria-valuenow={Math.round(percentage)}
    aria-valuemin={0}
    aria-valuemax={100}
    className="h-1 w-full bg-neutral-100"
  >
    <div
      className="motion-exempt h-full bg-primary transition-[width] duration-(--dur-tell) ease-standard"
      style={{ width: `${percentage}%` }}
    />
  </div>
);

/**
 * Chevron glyph that points right when collapsed and down when expanded: one
 * glyph rotated, not two swapped. Decorative: the wrapping `IconButton` carries
 * the accessible name.
 */
export const CollapseChevron: React.FC<{
  /** Whether the bar is currently condensed. */
  collapsed: boolean;
}> = ({ collapsed }) => (
  <Icon
    type="chevron-right"
    size="sm"
    className={`transition-transform duration-(--dur-quick) ease-standard ${
      collapsed ? '' : 'rotate-90'
    }`}
  />
);
