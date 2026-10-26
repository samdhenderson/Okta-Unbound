/**
 * @module sidepanel/components/shared/IconButton
 * @description Icon-only button primitive (close, remove, clear, expand) — requires an accessible `label`.
 *
 * Three low-emphasis variants and two sizes. Can act as a toggle via `active`
 * (reflected as `aria-pressed`) or as a disclosure trigger via `expanded` +
 * `controls` (`aria-expanded` + `aria-controls`). For text CTAs use `Button`; for
 * filter chips use `FilterPill`.
 *
 * Carries the shared `.press` class plus `active:brightness-90` for a third,
 * darker background step beyond hover.
 */
import React from 'react';

/**
 * Low-emphasis treatments: `ghost` and `subtle` differ in hover intensity; `danger` hovers red.
 * `bare` adds nothing but the focus ring: no padding, colour, hover wash or press scale. It is for
 * a glyph that owns its own interaction feedback (the clickable `BrandMark`, which recolours on
 * hover), so the button only contributes semantics and focus.
 * `glyph` is `bare` with no focus ring either — never a box around the glyph. The button is a
 * Tailwind `group`, and the glyph must show keyboard focus itself through `group-focus-visible:`
 * (the panel-top mark lifts and turns primary).
 */
export type IconButtonVariant = 'ghost' | 'subtle' | 'danger' | 'bare' | 'glyph';
/** `sm` (p-1) or `md` (p-1.5) padding around the glyph. */
export type IconButtonSize = 'sm' | 'md';

interface IconButtonProps {
  /** Accessible name — required. Also the default tooltip. */
  label: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** The icon to render (an `<svg>` or `<Icon />`); it controls its own dimensions. */
  children: React.ReactNode;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  /** Tooltip text; defaults to `label`. */
  title?: string;
  /** For toggle buttons — reflected as `aria-pressed`. */
  active?: boolean;
  /** For disclosure triggers — reflected as `aria-expanded`. Pair with {@link IconButtonProps.controls}. */
  expanded?: boolean;
  /** `id` of the region this button shows/hides — reflected as `aria-controls`. */
  controls?: string;
  /**
   * The kind of popup this button opens — reflected as `aria-haspopup`. Pair with
   * {@link IconButtonProps.expanded}.
   */
  hasPopup?: 'menu' | 'dialog' | 'listbox';
  /**
   * Pointer-enter handler — the hook a `Tooltip` uses to show its chip on its
   * trigger (see {@link IconButtonProps.onFocus}). Never a way to open a menu: a
   * menu trigger opens on click and the keyboard only.
   */
  onPointerEnter?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  /** Pointer-leave handler, paired with {@link IconButtonProps.onPointerEnter}. */
  onPointerLeave?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  /**
   * Focus handler. With {@link IconButtonProps.onBlur}, `onPointerEnter` and
   * `onPointerLeave` this lets the button take the props a `Tooltip` supplies to its
   * trigger (pass `title=""` so the native tooltip does not double the chip).
   */
  onFocus?: (e: React.FocusEvent<HTMLButtonElement>) => void;
  /** Blur handler, paired with {@link IconButtonProps.onFocus}. */
  onBlur?: (e: React.FocusEvent<HTMLButtonElement>) => void;
  /**
   * Pointer-down handler, for a button that starts a gesture rather than firing
   * on click — a drag handle. A click still fires `onClick` as usual.
   */
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  /**
   * Key handler, for a button that owns a keyboard interaction beyond activation
   * — a drag handle stepping with the arrow keys while it holds focus.
   */
  onKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  /** Extra accessible description — `id` of the element explaining the control. */
  describedBy?: string;
  /**
   * Ref to the underlying `<button>` — for a control that has to take focus back
   * after the list around it re-renders (a drag handle mid-keyboard-reorder).
   */
  buttonRef?: React.Ref<HTMLButtonElement>;
  className?: string;
}

const variantClasses: Record<IconButtonVariant, string> = {
  ghost: 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50',
  subtle: 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100',
  danger: 'text-neutral-400 hover:text-danger hover:bg-danger-light',
  bare: '',
  glyph: '',
};

const sizeClasses: Record<IconButtonSize, string> = {
  sm: 'p-1',
  md: 'p-1.5',
};

/**
 * Icon-only button primitive for feature components. Requires a `label` for
 * accessibility. For text CTAs use `Button`; for filter chips use `FilterPill`.
 */
const IconButton: React.FC<IconButtonProps> = ({
  label,
  onClick,
  children,
  variant = 'ghost',
  size = 'md',
  disabled = false,
  type = 'button',
  title,
  active,
  expanded,
  controls,
  hasPopup,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onKeyDown,
  onFocus,
  onBlur,
  describedBy,
  buttonRef,
  className = '',
}) => {
  const unstyled = variant === 'bare' || variant === 'glyph';
  const chrome = unstyled
    ? ''
    : `press active:brightness-90 disabled:opacity-50 ${variantClasses[variant]} ${sizeClasses[size]}`;
  return (
    <button
      ref={buttonRef}
      type={type}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-haspopup={hasPopup}
      aria-describedby={describedBy}
      title={title ?? label}
      className={`inline-flex items-center justify-center rounded-md disabled:cursor-not-allowed ${variant === 'glyph' ? 'group outline-none' : 'focus:outline-2 focus:outline-offset-2 focus:outline-primary'} ${chrome} ${className}`}
    >
      {children}
    </button>
  );
};

export default IconButton;
