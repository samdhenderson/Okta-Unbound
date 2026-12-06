/**
 * @module guide/chapters/selection/frames
 * @description Two frames the Selection scenes draw: the saved-collections card and the panel
 * top strip that carries the basket's count.
 * @see docs/guide.md
 */
import React, { useId } from 'react';
import { PanelTopFrame } from '../parts/panelTop';
import { Badge } from '../../../sidepanel/components/shared';

/**
 * The Collections pane's section, drawn here rather than through the shared
 * `DetailSection`, whose heading is fixed at `<h2>`: inside a scene the title
 * sits under the scene's `<h3>`, so it takes the next rank down and the
 * chapter's outline stays in order. Everything else is `DetailSection`'s own
 * chrome, copied class for class: the card, its `px-4 py-3`, the eyebrow, the
 * count badge, and the `mt-3` above the body.
 */
export const SavedCollections: React.FC<{ count: number; children: React.ReactNode }> = ({
  count,
  children,
}) => {
  const headingId = useId();
  return (
    <section
      className="rounded-md border border-neutral-200 bg-white px-4 py-3"
      aria-labelledby={headingId}
    >
      <h4
        id={headingId}
        className="flex items-center gap-(--sp-inline) text-xs font-semibold uppercase tracking-wide text-neutral-600"
        style={{ fontFamily: 'var(--font-heading)' }}
      >
        <span>Saved collections</span>
        <Badge variant="neutral">{count}</Badge>
      </h4>
      <div className="mt-3">{children}</div>
    </section>
  );
};

/**
 * The top of the panel, on the Selection section: the real panel top, shut,
 * with the count in its selection slot beside Refresh (`parts/panelTop`). The
 * band is white and full bleed in the panel; inside a stage it is a crop, so it
 * takes a card's hairline to have an edge at all.
 */
export const PanelTopStrip: React.FC<{ scene: string; children: React.ReactNode }> = ({
  scene,
  children,
}) => (
  <div className="overflow-hidden rounded-md border border-neutral-200">
    <PanelTopFrame
      place={{ section: 'selection' }}
      open={false}
      selection={children}
      addressLabel={`Address, ${scene}`}
    />
  </div>
);
