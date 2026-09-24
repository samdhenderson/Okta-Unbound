/**
 * @module guide/shell/Stage
 * @description The 440px column a chapter puts the real UI in, framed or bare.
 *
 * A column the width the reader will actually run the panel at. What goes
 * inside is a real leaf component fed static fixtures (`docs/guide.md`, the
 * frame rule); the stage supplies only the column.
 *
 * The box around it is optional, and off by default, because a border and a
 * title strip drawn around a piece of the panel is chrome the panel does not
 * have: it says "screenshot" where the page means "this is the thing". A
 * `label` turns the box on, and is worth it in exactly two places: a show's
 * lit stage, which is the product held up to be looked at, and a scene whose
 * frame does work a bare column cannot (a `Modal` needs a containing block to
 * open in, and the palette is an overlay that needs something to overlay).
 *
 * The content area keeps a left gutter for `Marker` dots, so a marked element
 * can have its own corners and clipping without losing its number.
 *
 * `guide.css` gives the stage `contain: layout`, which makes it the containing
 * block for a `Modal` opened inside it: the dialog floats over the frame, not
 * the page, and is never clipped by it. The guide mounts no modal layer on
 * purpose, and drops the backdrop, so a modal reads as a box with a shadow.
 * The stage's entrance is there too: the frame settles in a beat after the
 * scene's heading, so the reader's eye lands on the words first.
 *
 * A `lit` stage is a show's: it arrives tilted and settles flat under a
 * longer shadow, and its content is `inert`, because a show is watched, not
 * operated. The poke-able frames are the reader scenes below it.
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
    {/* The left padding is the marker gutter: `Marker` pins its dot 28px left of
        the element it wraps, which lands here. A lit stage has no markers, so
        it sits its contents square. A bare stage keeps the gutter and drops
        the canvas: with no box to sit in, the page is the ground. */}
    <div
      className={`relative py-3 ${label ? 'rounded-b-lg bg-canvas' : ''} ${
        lit ? 'px-3' : 'pr-3 pl-9'
      }`}
      style={minHeight ? { minHeight } : undefined}
      inert={lit || undefined}
    >
      {children}
    </div>
  </figure>
);

export default Stage;
