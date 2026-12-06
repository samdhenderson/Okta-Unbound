/**
 * @module sidepanel/components/shared/Eyebrow
 * @description The single home for the uppercase section-label recipe.
 *
 * @remarks
 * - An eyebrow is a label, not a control: a section header that needs a verb composes this beside
 *   a `Button` or `IconButton`.
 * - There is no colour, size or tracking prop. A new treatment changes here, once, for everyone;
 *   `className` is for layout and spacing only.
 *
 * @see docs/components.md
 */
import React from 'react';

/** Props for {@link Eyebrow}. */
export interface EyebrowProps {
  /** The label text. Keep it short: an eyebrow titles a section, it does not explain it. */
  children: React.ReactNode;
  /**
   * Element to render. Use `'h3'` (or `'h2'` directly under a page's `<h1>`) when the eyebrow
   * is a real section heading and should join the document outline; keep the default `'span'`
   * (or `'div'` when a block box is wanted) for a decorative label that would otherwise break
   * heading order.
   */
  as?: 'span' | 'div' | 'h2' | 'h3';
  /**
   * Extra classes: layout and spacing only (`mb-2`, `block`, `flex-1`), never
   * colour or type. The type recipe is fixed on purpose.
   */
  className?: string;
  /** Native `title` tooltip, for a label whose full meaning does not fit. */
  title?: string;
  /**
   * DOM `id`, so a control elsewhere can point at this label with
   * `aria-labelledby`/`aria-describedby`; a `StretchedButton` covering a card
   * uses it to distinguish otherwise identically-named cards.
   */
  id?: string;
  /** Optional test handle. */
  testId?: string;
}

/** The one uppercase type recipe every section label shares. Not configurable. */
const eyebrowClasses = 'text-xs font-semibold uppercase tracking-wide text-neutral-600';

/**
 * A small uppercase label that titles a section.
 *
 * @example
 * ```tsx
 * // A decorative label above a block of facts.
 * <Eyebrow className="mb-2">Membership source</Eyebrow>
 *
 * // A real section heading, joining the document outline.
 * <Eyebrow as="h3" className="mb-2">Rules</Eyebrow>
 * ```
 */
const Eyebrow: React.FC<EyebrowProps> = ({
  children,
  as: Component = 'span',
  className = '',
  title,
  testId,
  id,
}) => (
  <Component
    id={id}
    className={`${eyebrowClasses} ${className}`}
    title={title}
    data-testid={testId}
  >
    {children}
  </Component>
);

export default Eyebrow;
