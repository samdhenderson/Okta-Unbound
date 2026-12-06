/**
 * @module sidepanel/components/shared/LoadingSpinner
 * @description The loading spinner, with `role="status"`, an optional message and optional
 * centering.
 *
 * @remarks
 * - With neither `message` nor `centered` it renders a bare inline spinner. Otherwise it is
 *   wrapped in a centered column with the message beneath.
 * - Sizes run `sm` 16 / `md` 20 / `lg` 24 / `xl` 32 / `2xl` 48. The four smallest names mean
 *   the same pixels as in the `Icon` registry, so a spinner beside a glyph can be asked for
 *   by the glyph's own size name.
 * - The spin keeps animating under `prefers-reduced-motion`, because it encodes live loading
 *   state.
 *
 * @see docs/components.md
 */
import React from 'react';

/** Spinner diameter: `sm` 16 / `md` 20 / `lg` 24 / `xl` 32 (default) / `2xl` 48. */
export type SpinnerSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';

/**
 * Ring colour: `primary` (default) is the brand arc over a neutral track, for a
 * spinner standing on the page; `current` takes the surrounding text colour, for a
 * spinner inside a filled control (a loading `Button`) where the text colour is the
 * one guaranteed to contrast with the fill.
 */
export type SpinnerTone = 'primary' | 'current';

interface LoadingSpinnerProps {
  /** Spinner size (see {@link SpinnerSize}). Defaults to `xl` (32px). */
  size?: SpinnerSize;
  /** Ring colour (see {@link SpinnerTone}). Defaults to `primary`. */
  tone?: SpinnerTone;
  /** Optional caption rendered below the spinner. */
  message?: string;
  /** Center the spinner (and message) within a padded flex block. */
  centered?: boolean;
  /** Extra classes merged onto the spinner element (e.g. `shrink-0`). */
  className?: string;
}

/**
 * {@link SpinnerSize} → diameter and ring-thickness classes. The border grows with
 * the diameter so the ring reads at the same weight at every size.
 */
const sizeClasses: Record<SpinnerSize, string> = {
  sm: 'h-4 w-4 border-2',
  md: 'h-5 w-5 border-2',
  lg: 'h-6 w-6 border-3',
  xl: 'h-8 w-8 border-3',
  '2xl': 'h-12 w-12 border-4',
};

/** {@link SpinnerTone} → track and arc colour classes. */
const toneClasses: Record<SpinnerTone, string> = {
  primary: 'border-neutral-200 border-t-primary',
  current: 'border-current/25 border-t-current',
};

/**
 * A standardized loading spinner.
 *
 * @example
 * ```tsx
 * <LoadingSpinner size="sm" />
 * <LoadingSpinner centered message="Loading rule…" />
 * ```
 */
const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  size = 'xl',
  tone = 'primary',
  message,
  centered = false,
  className = '',
}) => {
  const spinner = (
    <div
      // motion-exempt: the spin encodes live loading state, not a decorative
      // entrance/exit — it must keep animating under prefers-reduced-motion.
      className={`motion-exempt inline-block animate-spin rounded-full ${toneClasses[tone]} ${sizeClasses[size]} ${className}`}
      role="status"
      aria-label="Loading"
    />
  );

  if (!centered && !message) {
    return spinner;
  }

  return (
    <div className={`${centered ? 'flex items-center justify-center py-12' : ''}`}>
      <div className="text-center">
        {spinner}
        {message && <p className="mt-4 text-neutral-600 text-sm">{message}</p>}
      </div>
    </div>
  );
};

export default LoadingSpinner;
