/**
 * @module sidepanel/components/panelTop/LaunchpadGoTo
 * @description The launchpad's **Go to** group: one square tile per section,
 * in balanced, centred rows ({@link module:sidepanel/components/panelTop/goToLayout}).
 *
 * One shared highlight rests under the section on screen and slides to the
 * tile the pointer or focus is on; a soft glow follows the pointer along the
 * tiles' edges. Both answer the reader's own input. On open each glyph draws
 * its outline in, on the menu's cascade.
 *
 * The tile is a raw `<button>` by decision (`docs/components.md`, menu rows):
 * `Button` is a centred row CTA, and a tile stacks a glyph over its label. Like
 * every launchpad item it is a `menuitem` out of the tab order; the menu moves
 * focus. Its one caller is this group, so it lives here, not in `shared/`.
 */
import React, { useLayoutEffect } from 'react';
import Icon from '../shared/Icon';
import { GO_TO_GAP_PX, GO_TO_TILE_PX } from './goToLayout';
import type { LaunchpadSection } from './launchpadModel';
import { useGoToGrid } from './useGoToGrid';
import type { TabType } from '../../tabs';

/** Props for {@link LaunchpadGoTo}. */
export interface LaunchpadGoToProps {
  /** The sections, in display order. */
  sections: ReadonlyArray<LaunchpadSection>;
  /** The section on screen: the highlight's resting place. */
  currentSection: TabType;
  /** Go to a section; already wrapped to close the menu. */
  onSelect: (id: TabType) => void;
}

/** The tile size and gap, published once for the CSS. */
const frameStyle = {
  '--goto-tile': `${GO_TO_TILE_PX}px`,
  '--goto-gap': `${GO_TO_GAP_PX}px`,
} as React.CSSProperties;

/** Cut the sections into rows of the given lengths, each tile keeping its reading-order index. */
const rowsOf = (sections: ReadonlyArray<LaunchpadSection>, lengths: ReadonlyArray<number>) => {
  let next = 0;
  return lengths.map((length) =>
    sections.slice(next, (next += length)).map((section, k) => ({
      section,
      i: next - length + k,
    })),
  );
};

/** The launchpad's Go to tiles. */
const LaunchpadGoTo: React.FC<LaunchpadGoToProps> = ({ sections, currentSection, onSelect }) => {
  const {
    frameRef,
    gridRef,
    highlightRef,
    rows,
    shownId,
    light,
    unlight,
    onPointerMove,
    onPointerLeave,
  } = useGoToGrid(currentSection, sections.length);

  // The draw-in animates `stroke-dashoffset` over a path length of 1, which the
  // shared glyphs do not declare; the tiles are the only place it is wanted.
  useLayoutEffect(() => {
    gridRef.current
      ?.querySelectorAll('.goto-tile svg > *')
      .forEach((node) => node.setAttribute('pathLength', '1'));
  }, [gridRef, sections]);

  return (
    <div ref={frameRef} style={frameStyle}>
      <div
        ref={gridRef}
        className="goto-grid"
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        <div
          ref={highlightRef}
          aria-hidden="true"
          hidden
          className="goto-highlight"
          data-current={shownId === currentSection}
        />
        {rowsOf(sections, rows).map((row, r) => (
          <div key={r} className="goto-row">
            {row.map(({ section, i }) => {
              const current = section.id === currentSection;
              return (
                // §3 exception: a tile stacks its glyph over its label; see the module header.
                <button
                  key={section.id}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  data-section={section.id}
                  data-current={current || undefined}
                  data-lit={shownId === section.id || undefined}
                  aria-current={current ? 'page' : undefined}
                  className="goto-tile menu-cascade press"
                  style={{ '--i': i } as React.CSSProperties}
                  onClick={() => onSelect(section.id)}
                  onPointerEnter={() => light(section.id)}
                  onFocus={() => light(section.id)}
                  onBlur={() => unlight(section.id)}
                >
                  <Icon type={section.icon} size="md" />
                  <span className="max-w-full truncate px-1">{section.label}</span>
                  {current && <span aria-hidden="true" className="goto-current-mark" />}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};

export default LaunchpadGoTo;
