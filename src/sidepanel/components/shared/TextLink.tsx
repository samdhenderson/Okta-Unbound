/**
 * @module sidepanel/components/shared/TextLink
 * @description The chromeless text control: a phrase in a line of text that acts.
 *
 * @remarks
 * - It has no box, no padding and no minimum height, so it sits inside a 20px line without
 *   moving it. That is the difference from `Button variant="link"`, which keeps the vertical
 *   half of the size scale so a row of links matches a row of buttons.
 * - It stays a real `<button>`: the look is a link, the semantics are not.
 * - Callers may add layout classes (`gap-*`, `h-*`, `px-*`, `truncate`) through `className`.
 *   The base sets none of those, so they never collide.
 * - A link that opens a popover passes `expanded`, `hasPopup` and `controls`.
 *
 * @see docs/components.md
 */
import React from 'react';

/**
 * Ink: `neutral` is a quiet navigation phrase (a path segment); `muted` is
 * metadata that acts (a copyable id); `primary` is an offer; `danger` is the
 * one thing to do about a fault (Sign in).
 */
export type TextLinkTone = 'neutral' | 'muted' | 'primary' | 'danger';
/** Type size: `sm` 12px, `md` 14px, `lg` 16px, each with its Tailwind line height. */
export type TextLinkSize = 'sm' | 'md' | 'lg';
/** Font weight. */
export type TextLinkWeight = 'regular' | 'medium' | 'semibold';

/** Props for {@link TextLink}. */
export interface TextLinkProps {
  /** Visible content. Its text is the accessible name unless {@link TextLinkProps.ariaLabel} is set. */
  children: React.ReactNode;
  /** Activation handler. */
  onClick: () => void;
  /** Ink. Defaults to `primary`. */
  tone?: TextLinkTone;
  /** Type size. Defaults to `md`. */
  size?: TextLinkSize;
  /** Font weight. Defaults to `medium`. */
  weight?: TextLinkWeight;
  /** Native tooltip. */
  title?: string;
  /**
   * Overrides the accessible name. Only when the visible text cannot carry it,
   * and the override must contain the visible text (WCAG 2.5.3).
   */
  ariaLabel?: string;
  /** Layout classes only (gap, height, padding, truncation). */
  className?: string;
  /** For a link that opens a region or popover; reflected as `aria-expanded`. Pair with {@link TextLinkProps.controls}. */
  expanded?: boolean;
  /** Announces that the link opens a popup of this kind; reflected as `aria-haspopup`. */
  hasPopup?: 'menu' | 'dialog' | 'listbox';
  /** `id` of the region or popover this link opens; reflected as `aria-controls`. */
  controls?: string;
  /** Ref to the underlying `<button>`, for focus handling. */
  buttonRef?: React.Ref<HTMLButtonElement>;
}

const toneClasses: Record<TextLinkTone, string> = {
  neutral: 'text-neutral-600 hover:text-neutral-900',
  muted: 'text-neutral-600 hover:text-primary-text',
  primary: 'text-primary-text hover:text-primary-dark',
  danger: 'text-danger-text hover:text-danger',
};

const sizeClasses: Record<TextLinkSize, string> = {
  sm: 'text-xs',
  md: 'text-sm',
  lg: 'text-base',
};

const weightClasses: Record<TextLinkWeight, string> = {
  regular: 'font-normal',
  medium: 'font-medium',
  semibold: 'font-semibold',
};

const baseClasses =
  'inline-flex items-center min-w-0 rounded-sm text-left transition-colors duration-(--dur-instant) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary';

/** A chromeless inline text control. See the module remarks for when to use it over `Button`. */
const TextLink: React.FC<TextLinkProps> = ({
  children,
  onClick,
  tone = 'primary',
  size = 'md',
  weight = 'medium',
  title,
  ariaLabel,
  className = '',
  expanded,
  hasPopup,
  controls,
  buttonRef,
}) => (
  <button
    ref={buttonRef}
    type="button"
    onClick={onClick}
    title={title}
    aria-label={ariaLabel}
    aria-expanded={expanded}
    aria-haspopup={hasPopup}
    aria-controls={controls}
    className={`${baseClasses} ${toneClasses[tone]} ${sizeClasses[size]} ${weightClasses[weight]} ${className}`}
  >
    {children}
  </button>
);

export default TextLink;
