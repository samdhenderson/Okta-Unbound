/**
 * @module sidepanel/components/shared/DetailSection
 * @description White card wrapper for one section of a detail view.
 *
 * @remarks
 * - A section is an optional eyebrow heading, an optional one-line explanation, an optional
 *   trailing header slot, an optional full-bleed band, and a body. Elevation comes from the 1px
 *   border alone: no drop shadow on cards.
 * - `actions` holds a verb scoped to this section's data; a verb whose object is the whole page
 *   belongs in `ActionBar`.
 * - `title` is optional because a tab already names its pane, so a tab whose whole content is one
 *   section renders it untitled.
 * - `band` is a slot rather than call-site markup because filter chrome has to reach the card's
 *   edges, which a padded body cannot do. The card applies `overflow-hidden` only when a band is
 *   present.
 * - `collapsible` folds the body into the shared `.disclose` wrapper while leaving
 *   `description`/`actions` outside the trigger, which `CollapsibleSection`, whose whole header is
 *   one button, cannot do. `summary` is the section's headline fact, shown only while closed.
 *
 * @see docs/components.md
 */
import React, { useId, useState } from 'react';
import Badge from './Badge';
import Icon from './Icon';

/** Props for {@link DetailSection}. */
export interface DetailSectionProps {
  /** Section heading, an uppercase eyebrow `<h2>`. Omit when the tab already names this content. */
  title?: string;
  /** Optional one-line explanation under the heading. */
  description?: string;
  /**
   * Optional trailing header node (a count badge, a gated action button). Sits
   * beside the title while both fit; when it does not, it wraps to its own line
   * below the title rather than squeezing the title and description.
   */
  actions?: React.ReactNode;
  /**
   * Optional full-bleed band above the body, the home for a section's filter
   * chrome. Supply its contents only; padding, background and border are this
   * component's.
   */
  band?: React.ReactNode;
  /**
   * Id for the heading element, so a body region can point at it with
   * `aria-labelledby`. Optional: omit when the body needs no explicit label.
   * Ignored when there is no `title` to hang it on.
   */
  headingId?: string;
  /**
   * Fold the body behind the heading. Requires `title` (the heading is the
   * trigger's accessible name); without one, renders the ordinary section.
   *
   * The body stays **mounted** while collapsed, held out of the tab order with
   * `inert`, so a folded section keeps its own state.
   */
  collapsible?: boolean;
  /** Whether a `collapsible` section starts expanded. Defaults to `true`. */
  defaultOpen?: boolean;
  /** Optional count rendered as a badge beside the title. */
  itemCount?: number;
  /**
   * The section's headline fact, shown while the section is closed and hidden
   * once it opens. Ignored on a non-collapsible section.
   */
  summary?: React.ReactNode;
  /** Section body. */
  children: React.ReactNode;
}

/** One card-shaped section of a detail view, optionally folding behind its heading. */
const DetailSection: React.FC<DetailSectionProps> = ({
  title,
  description,
  actions,
  band,
  headingId,
  collapsible = false,
  defaultOpen = true,
  itemCount,
  summary,
  children,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const bodyId = useId();

  // A disclosure with no heading has no accessible name, so `collapsible` alone
  // is not enough to build the trigger — a titleless section stays open.
  const discloses = collapsible && Boolean(title);

  // The header row exists if anything would go in it. `actions` alone is a real
  // case (an untitled pane with a gate button), so this is not just `!!title`.
  const hasHeader = Boolean(title || description || actions || itemCount !== undefined);

  const count =
    itemCount !== undefined ? (
      <Badge variant="neutral" testId="detail-section-count">
        {itemCount}
      </Badge>
    ) : null;

  const heading = title ? (
    <h2
      id={headingId}
      className="text-xs font-semibold uppercase tracking-wide text-neutral-600"
      style={{ fontFamily: 'var(--font-heading)' }}
    >
      {discloses ? (
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() => setIsOpen((open) => !open)}
          className="flex items-center gap-(--sp-inline) text-left uppercase tracking-wide"
        >
          <Icon
            type="chevron-right"
            size="sm"
            aria-hidden="true"
            className={`shrink-0 text-neutral-400 transition-transform duration-(--dur-quick) ease-standard ${
              isOpen ? 'rotate-90' : ''
            }`}
          />
          <span>{title}</span>
          {count}
        </button>
      ) : (
        <span className="flex items-center gap-(--sp-inline)">
          <span>{title}</span>
          {count}
        </span>
      )}
    </h2>
  ) : null;

  // The row wraps rather than squeezing: the title block claims a 10rem basis
  // and grows into whatever the actions leave, so when the actions cannot fit
  // beside that basis they drop to their own line instead of crushing the
  // description to a word per line. `ms-auto` keeps the actions on the trailing
  // edge, including in an untitled actions-only header; `min-w-0` lets an
  // actions cluster that itself wraps narrow to the card instead of overflowing.
  const header = hasHeader ? (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
      {(heading || description) && (
        <div className="min-w-0 grow basis-40">
          {heading}
          {description && <p className="mt-1 text-xs text-neutral-500">{description}</p>}
        </div>
      )}
      {actions && <div className="ms-auto min-w-0 max-w-full">{actions}</div>}
    </div>
  ) : null;

  return (
    <section
      // A section with no accessible name is not exposed as a region — correct
      // for a pane card whose `role="tabpanel"` host already carries the name.
      aria-labelledby={title ? headingId : undefined}
      className={`rounded-md border border-neutral-200 bg-white${band ? ' overflow-hidden' : ''}`}
    >
      {band && <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-3">{band}</div>}
      {discloses ? (
        <>
          {/* The header owns its padding so the disclosed body can clip the rest. */}
          <div className="px-4 py-3">
            {header}
            {summary && !isOpen && <div className="mt-2">{summary}</div>}
          </div>
          {/*
            `.disclose` animates `grid-template-rows` between 1fr and 0fr, so the
            body collapses with no JS measurement. Its direct child is the
            CSS-owned clipping row; the padding lives one level further in so it
            is clipped with the content instead of holding the row open.
          */}
          <div id={bodyId} className="disclose" data-open={isOpen} inert={!isOpen || undefined}>
            <div>
              <div className="px-4 pb-3">{children}</div>
            </div>
          </div>
        </>
      ) : (
        /* The padding lives here rather than on the `<section>` so a band can
           reach the card's edges. */
        <div className="px-4 py-3">
          {header}
          <div className={hasHeader ? 'mt-3' : undefined}>{children}</div>
        </div>
      )}
    </section>
  );
};

export default DetailSection;
