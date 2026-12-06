/**
 * @module guide/shell/Stage
 * @description The 440px column a chapter puts the real UI in, framed or bare.
 *
 * @remarks
 * - The column is the width the reader will actually run the panel at. What goes inside is a
 *   real leaf component fed static fixtures (`docs/guide.md`, the frame rule); the stage
 *   supplies only the column.
 * - The box around it is off by default, because a border and a title strip drawn around a
 *   piece of the panel is chrome the panel does not have. A `label` turns the box on, and is
 *   warranted in two places: a show's lit stage, and a scene whose frame does work a bare
 *   column cannot (a `Modal` needs a containing block to open in, and the palette is an overlay
 *   that needs something to overlay).
 * - The content area is square on every stage. A `Marker` draws nothing in the margin: its
 *   step is shown by the scene's spotlight (`Spotlight`).
 * - `guide.css` gives the stage `contain: layout`, which makes it the containing block for a
 *   `Modal` opened inside it: the dialog floats over the frame, not the page, and is never
 *   clipped by it. The guide mounts no modal layer and drops the backdrop, so a modal reads as
 *   a box with a shadow. The stage's entrance is in `guide.css` too: the frame settles a beat
 *   after the scene's heading.
 * - A `lit` stage is a show's: it arrives tilted and settles flat under a longer shadow, and
 *   its content is `inert`, because a show is watched, not operated.
 *
 * @see docs/guide.md
 */
import React from 'react';

export interface StageProps {
  /**
   * A short label in the strip above the frame, e.g. "Users, detail". Given,
   * the stage wears its box; omitted, the contents stand bare on the page.
   */
  label?: string;
  /** The real UI. */
  children: React.ReactNode;
  /**
   * Fixed frame height. Most frames size to their content; a frame holding a
   * modal, or a scrolling list, needs a floor to open into.
   */
  minHeight?: number;
  /** A show's stage: lit, tilting in, and inert. */
  lit?: boolean;
  /** For a show's player, which watches the frame for the viewport. */
  stageRef?: (node: HTMLElement | null) => void;
}

const Stage: React.FC<StageProps> = ({ label, children, minHeight, lit, stageRef }) => (
  <figure
    ref={stageRef}
    className={`guide-stage m-0 ${label ? 'rounded-lg border border-neutral-200 bg-white' : ''}`}
    data-lit={lit || undefined}
    data-bare={label ? undefined : true}
  >
    {label ? (
      <figcaption className="flex items-center gap-2 rounded-t-lg border-b border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-medium text-neutral-600">
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-neutral-400" />
        {label}
      </figcaption>
    ) : null}
    {/* No marker gutter: a step's spot is lit by the scene's spotlight rather
        than numbered in the margin, so every stage sits its contents square. A
        bare stage drops the canvas: with no box to sit in, the page is the
        ground. */}
    <div
      className={`relative px-3 py-3 ${label ? 'rounded-b-lg bg-canvas' : ''}`}
      style={minHeight ? { minHeight } : undefined}
      inert={lit || undefined}
    >
      {children}
    </div>
  </figure>
);

export default Stage;
