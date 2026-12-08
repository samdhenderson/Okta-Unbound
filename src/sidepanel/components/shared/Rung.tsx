/**
 * @module sidepanel/components/shared/Rung
 * @description The box one rung is built on: its action strip first, then its body.
 *
 * @remarks
 * - The strip (its dock sentinel and band) comes first, as direct children of the box, and the
 *   body follows inside the same box. A sticky strip only travels within its own parent, and
 *   its dock timeline hoists onto that parent, so this is the shape that lets every strip dock.
 * - Hidden, it carries the `hidden` attribute, which takes it out of the accessibility tree in
 *   jsdom as in the browser, and the `hidden` class, which drops its layout and entrance
 *   classes. There is no
 *   `className`, because the rhythm (`space-y-*`, never a flex gap the dock sentinel would
 *   collect) is the point.
 * - `ActionBar` warns in development when a sticky strip's parent is not a `Rung`, and ESLint
 *   allows an `<Entity>ActionBar` only in a `Rung`'s `strip`.
 *
 * @see docs/page-shell.md
 */
import React from 'react';

/** The gutter column a list rung's body sits in. */
const COLUMN = 'max-w-7xl mx-auto px-(--sp-gutter) py-(--sp-gutter)';

const ENTER = { push: 'animate-push-in', pop: 'animate-pop-in' } as const;

/** Props for {@link Rung}. */
export interface RungProps extends Omit<
  React.ComponentProps<'div'>,
  'className' | 'style' | 'hidden' | 'children'
> {
  /** The rung's `<Entity>ActionBar`. Omitted or `null`, the rung has no strip. */
  strip?: React.ReactElement | null;
  /** The rung's body: everything the strip docks over as it scrolls. */
  children?: React.ReactNode;
  /** Hidden, never unmounted, while another rung is on screen. */
  hidden?: boolean;
  /** The entrance after a navigation: `push` slides in from the right, `pop` from the left. */
  enter?: 'push' | 'pop' | null;
  /**
   * Where the rung sits. `nested` (the default) fills whatever column holds it; `column`
   * is itself the tab's gutter column; `bleed` spans the panel with its strip and puts
   * the body in the column (the Selection tab).
   */
  layout?: 'nested' | 'column' | 'bleed';
}

/** A rung: its strip, then its body, in one box the strip can dock within. */
const Rung: React.FC<RungProps> = ({
  strip,
  children,
  hidden = false,
  enter = null,
  layout = 'nested',
  ...rest
}) => {
  const classes = hidden
    ? 'hidden'
    : [
        layout === 'bleed' ? '' : 'space-y-(--sp-rung)',
        layout === 'column' ? COLUMN : '',
        enter ? ENTER[enter] : '',
        'focus:outline-none',
      ]
        .filter(Boolean)
        .join(' ');

  return (
    <div {...rest} data-rung="" hidden={hidden || undefined} className={classes}>
      {strip}
      {layout === 'bleed' ? <div className={COLUMN}>{children}</div> : children}
    </div>
  );
};

export default Rung;
