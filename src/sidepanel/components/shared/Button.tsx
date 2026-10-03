/**
 * @module sidepanel/components/shared/Button
 * @description The primary text button primitive — the default choice for any clickable CTA.
 *
 * Six variants and four sizes, with optional leading/trailing icon, loading
 * spinner, badge, and full-width layout. For icon-only affordances use
 * `IconButton`; for filter toggles use `FilterPill`. A button that shows and
 * hides a region passes `expanded` + `controls`.
 */
import React from 'react';
import Icon, { type IconType } from '../shared/Icon';

/**
 * Visual treatments: `secondary` is the default; `danger`/`success` carry semantic
 * colour; `ghost` is a chromeless box that keeps its padding; `link` drops its
 * horizontal padding and reads as a phrase in running text. Never use `link` to
 * make a verb quieter — a verb gets `secondary`, and the size scale makes it quiet.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success' | 'link';
/**
 * Height/padding scale — `xs` ≈ 24px, `sm` ≈ 36px, `md` ≈ 40px, `lg` ≈ 56px.
 *
 * `xs` is the recessed tier, reserved for permanent furniture whose height is a
 * standing cost to the rest of the screen: the selection register's controls and
 * the docked `ActivityBar`'s Cancel. A tight action row uses the `ActionBar`
 * overflow tier instead.
 */
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

interface ButtonProps {
  /** Button label content. */
  children: React.ReactNode;
  /** Visual treatment. Defaults to `secondary`. */
  variant?: ButtonVariant;
  /** Size scale. Defaults to `md`. */
  size?: ButtonSize;
  /** Optional icon glyph rendered alongside the label (hidden while `loading`). */
  icon?: IconType;
  /** Which side of the label the icon sits on. Defaults to `left`. */
  iconPosition?: 'left' | 'right';
  disabled?: boolean;
  /** When true, shows a spinner and disables the button (also disabled when `disabled`). */
  loading?: boolean;
  onClick?: () => void;
  /** Native button type. Defaults to `button` (does not submit forms). */
  type?: 'button' | 'submit' | 'reset';
  className?: string;
  /** Stretch to fill the container width. */
  fullWidth?: boolean;
  /** Optional count/badge pill rendered at the trailing edge (e.g. unread count). */
  badge?: string;
  /** Native `title` tooltip. */
  title?: string;
  /** For a labelled disclosure trigger — reflected as `aria-expanded`. Pair with {@link ButtonProps.controls}. */
  expanded?: boolean;
  /** `id` of the region this button shows/hides — reflected as `aria-controls`. */
  controls?: string;
  /**
   * Overrides the accessible name. Only for a button whose visible text is a
   * noun and whose verb lives in the surrounding layout; never to restate the
   * label. A `title` cannot substitute — on an element with content it becomes
   * the accessible description, not the name.
   */
  ariaLabel?: string;
  /**
   * ARIA role, for a button that is an item of a composite widget rather than a
   * free-standing control — `menuitem` inside a `role="menu"` (the launchpad).
   * Pair it with `tabIndex={-1}`: a menu moves focus between its items itself.
   */
  role?: 'menuitem';
  /**
   * `-1` takes the button out of the tab order, for an item whose composite
   * widget manages focus programmatically. Omit for an ordinary button.
   */
  tabIndex?: -1;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: `
    bg-primary hover:bg-primary-dark
    text-white font-semibold
    disabled:bg-primary-highlight disabled:text-neutral-400
  `,
  secondary: `
    bg-white hover:bg-neutral-50
    text-neutral-900 font-medium
    border border-neutral-200 hover:border-neutral-500
    disabled:bg-neutral-50 disabled:text-neutral-400 disabled:border-neutral-200
  `,
  danger: `
    bg-danger hover:bg-danger-text
    text-white font-semibold
    disabled:bg-danger-light disabled:text-neutral-400
  `,
  success: `
    bg-success hover:bg-success-text
    text-white font-semibold
    disabled:bg-success-light disabled:text-neutral-400
  `,
  ghost: `
    bg-transparent hover:bg-neutral-50
    text-neutral-700 font-medium
    disabled:text-neutral-400
  `,
  link: `
    bg-transparent
    text-primary-text hover:text-primary-dark hover:underline underline-offset-2
    font-medium
    transition-colors duration-(--dur-instant)
    disabled:text-neutral-400 disabled:no-underline
  `,
};

/** Horizontal padding per size. Held apart from `sizeClasses` because `link` is charged none of it. */
const sizePaddingX: Record<ButtonSize, string> = {
  xs: 'px-2',
  sm: 'px-3',
  md: 'px-4',
  lg: 'px-4',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'py-0.5 text-xs min-h-6', // 24px
  sm: 'py-1.5 text-xs min-h-9', // 36px
  md: 'py-2 text-sm min-h-10', // 40px
  lg: 'py-3 text-base min-h-14', // 56px
};

/** The glyph size that rides with each button size. */
const iconSize = (size: ButtonSize): 'xs' | 'sm' | 'md' =>
  size === 'xs' ? 'xs' : size === 'sm' ? 'sm' : 'md';

const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'secondary',
  size = 'md',
  icon,
  iconPosition = 'left',
  disabled = false,
  loading = false,
  onClick,
  type = 'button',
  className = '',
  fullWidth = false,
  badge,
  title,
  expanded,
  controls,
  ariaLabel,
  role,
  tabIndex,
}) => {
  // A `link` takes no horizontal padding, no press scale, and justifies from its start edge.
  const isLink = variant === 'link';

  const baseClasses = `
    inline-flex items-center gap-2
    ${isLink ? 'justify-start rounded-sm' : 'justify-center rounded-md press active:brightness-90'}
    disabled:cursor-not-allowed
    focus:outline-2 focus:outline-offset-2 focus:outline-primary
    ${variantClasses[variant]}
    ${isLink ? '' : sizePaddingX[size]}
    ${sizeClasses[size]}
    ${fullWidth ? 'w-full' : ''}
  `
    .trim()
    .replace(/\s+/g, ' ');

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`${baseClasses} ${className}`}
      title={title}
      aria-label={ariaLabel}
      aria-expanded={expanded}
      aria-controls={controls}
      role={role}
      tabIndex={tabIndex}
      style={{ fontFamily: 'var(--font-heading)' }}
    >
      {loading && (
        <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
          />
        </svg>
      )}
      {!loading && icon && iconPosition === 'left' && <Icon type={icon} size={iconSize(size)} />}
      {/*
        `display: contents` keeps a lone string as one flex item while letting real
        element children join the button's own flex row. A plain `<span>` opened a
        nested inline context, and Tailwind's preflight `display: block` on `<svg>`
        then pushed a caller-passed `<Icon>` onto its own line.
      */}
      <span className="contents">{children}</span>
      {!loading && icon && iconPosition === 'right' && <Icon type={icon} size={iconSize(size)} />}
      {badge && (
        <span className="ml-1 px-2 py-0.5 rounded-full text-xs font-bold bg-danger text-white">
          {badge}
        </span>
      )}
    </button>
  );
};

export default Button;
