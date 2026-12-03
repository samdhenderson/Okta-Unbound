/**
 * @module sidepanel/components/panelTop/IntroStrip
 * @description The first-run intro's strip: the panel's sections fanning out
 * of the Menu button across the panel top's first row, then gathering back into it.
 *
 * Decoration only (ADR-0012), so it is `aria-hidden` and `inert`: a screen
 * reader never meets it, and its section glyphs cannot take focus or a click.
 * Every movement is CSS keyed on the nearest `data-intro` ancestor —
 * `.intro-strip` grows leftward out of the Menu button at the row's right end and
 * shrinks back into it, `.intro-strip-icon` pops each glyph in on a stagger. The
 * glyph row is the row's full width (`100cqw` of the overlay), anchored right, so
 * the shrinking strip clips the glyphs rather than re-flowing them.
 */
import React from 'react';
import { Button } from '../shared';
import { TAB_DEFS } from '../../tabs';

/** The sections the strip shows: every section the spine lists, Selection included. */
const STRIP_SECTIONS = TAB_DEFS;

/** The intro strip — see the module description. Positions itself over its `relative` parent. */
const IntroStrip: React.FC = () => (
  <div
    aria-hidden="true"
    inert
    className="pointer-events-none absolute inset-0 flex justify-end @container"
  >
    <div className="intro-strip flex h-full justify-end overflow-hidden rounded-md border border-neutral-200 bg-white">
      <div className="flex h-full w-[100cqw] shrink-0 items-center justify-around">
        {STRIP_SECTIONS.map((def, i) => (
          <span
            key={def.id}
            className="intro-strip-icon shrink-0"
            // The strip opens from the right, so the glyph nearest the button pops first.
            style={{ '--i': STRIP_SECTIONS.length - 1 - i } as React.CSSProperties}
          >
            <Button variant="ghost" size="sm" icon={def.icon} ariaLabel={def.label} tabIndex={-1}>
              {null}
            </Button>
          </span>
        ))}
      </div>
    </div>
  </div>
);

export default IntroStrip;
