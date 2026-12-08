/**
 * @module sidepanel/components/shared/WashButton
 * @description A borderless, full-height row cell that acts, marked on hover and focus by a
 * rounded wash inset inside it.
 *
 * @remarks
 * - Built for dense lists with no rules between rows (the path field's section switcher): the
 *   wash, not a divider, shows which row the pointer or focus is on.
 * - The focus ring is drawn on the wash's own rounded inset, so hover and focus share one shape.
 * - Callers may add layout classes (`flex-*`, `min-w-*`) through `className`.
 *
 * @see docs/components.md
 */
import React from 'react';

/** Props for {@link WashButton}. */
export interface WashButtonProps {
  /** Visible content, laid out in a row. Its text is the accessible name unless {@link WashButtonProps.ariaLabel} is set. */
  children: React.ReactNode;
  /** Activation handler. */
  onClick: () => void;
  /** Overrides the accessible name; it must contain the visible text (WCAG 2.5.3). */
  ariaLabel?: string;
  /** Native tooltip: the full text of a label that may be cut short. */
  title?: string;
  /** Show the wash without hover or focus, as when a control beside it previews its row. */
  marked?: boolean;
  /** Layout classes only (flex, min width). */
  className?: string;
  /** Ref to the underlying `<button>`, for focus handling. */
  buttonRef?: React.Ref<React.ComponentRef<'button'>>;
}

// The wash is a `::before` inset 4px, under the content, so the button's own box stays the hit
// area; the focus ring is the same `::before`, so the two never disagree in shape.
const classes =
  'relative flex h-9 min-w-0 items-center px-3 text-left text-[13px] leading-5 text-neutral-900 outline-none before:pointer-events-none before:absolute before:inset-1 before:rounded-md before:transition-colors before:duration-(--dur-quick) before:ease-(--ease-standard) hover:before:bg-neutral-100 focus-visible:before:bg-neutral-100 focus-visible:before:ring-2 focus-visible:before:ring-primary';

/** A borderless row cell with a hover wash. See the module remarks. */
const WashButton: React.FC<WashButtonProps> = ({
  children,
  onClick,
  ariaLabel,
  title,
  marked = false,
  className = '',
  buttonRef,
}) => (
  <button
    ref={buttonRef}
    type="button"
    onClick={onClick}
    title={title}
    aria-label={ariaLabel}
    className={`${classes} ${marked ? 'before:bg-neutral-100' : ''} ${className}`}
  >
    <span className="relative flex min-w-0 items-center gap-1.5">{children}</span>
  </button>
);

export default WashButton;
