/**
 * @module sidepanel/components/shared/StatCard
 * @description A single metric tile (title, value, optional icon) used in the Overview stat
 * grids.
 *
 * @remarks
 * - It is presentational only. Numeric values are localized with `toLocaleString` and always
 *   render with `tabular-nums`, and `color` selects an icon/border token set.
 * - `countUp` opts into {@link module:sidepanel/hooks/useCountUp}, which interpolates the figure
 *   and briefly tints the settled value `text-success-text`.
 * - A card with `onClick` carries the shared `.press` depress plus `.lift` hover elevation.
 *
 * @see docs/components.md
 */
import React from 'react';
import Eyebrow from './Eyebrow';
import Icon, { type IconType } from './Icon';
import { useCountUp } from '../../hooks/useCountUp';

/** Props for {@link StatCard}. */
interface StatCardProps {
  /** Uppercase label above the value; wraps, never clips. */
  title: string;
  /** The metric; numbers are rendered with thousands separators. */
  value: number | string;
  /** Semantic color, selecting the icon and border token set; defaults to `neutral`. */
  color?: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
  /** Optional icon shown at the top-right. */
  icon?: IconType;
  /** Optional caption below the value. */
  subtitle?: string;
  /**
   * Makes the whole card an activatable button: `role="button"`, a real tab stop,
   * and Enter/Space alongside click.
   */
  onClick?: () => void;
  /**
   * Count a numeric `value` up to its figure over `--dur-tell` when it first
   * resolves and whenever it changes (an explicit refresh), never on an incidental
   * re-render. Ignored for string values, and instant under reduced motion.
   * Defaults to `false`.
   */
  countUp?: boolean;
}

const colorConfigs = {
  primary: {
    iconBg: 'bg-primary-light',
    iconColor: 'text-primary-text',
    cardBg: 'bg-white',
    border: 'border-primary-highlight',
    textColor: 'text-neutral-900',
  },
  success: {
    iconBg: 'bg-success-light',
    iconColor: 'text-success-text',
    cardBg: 'bg-white',
    border: 'border-neutral-200',
    textColor: 'text-neutral-900',
  },
  warning: {
    iconBg: 'bg-warning-light',
    iconColor: 'text-warning-text',
    cardBg: 'bg-white',
    border: 'border-neutral-200',
    textColor: 'text-neutral-900',
  },
  danger: {
    iconBg: 'bg-danger-light',
    iconColor: 'text-danger-text',
    cardBg: 'bg-white',
    border: 'border-neutral-200',
    textColor: 'text-neutral-900',
  },
  neutral: {
    iconBg: 'bg-neutral-100',
    iconColor: 'text-neutral-600',
    cardBg: 'bg-white',
    border: 'border-neutral-200',
    textColor: 'text-neutral-900',
  },
};

/** Renders one metric tile; the `color` prop maps to a token set in `colorConfigs`. */
const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  color = 'neutral',
  icon,
  subtitle,
  onClick,
  countUp = false,
}) => {
  const config = colorConfigs[color];

  // Only a resolved number can be counted; a string metric renders verbatim with
  // the interpolator switched off.
  const numericValue = typeof value === 'number' ? value : null;
  const { value: countedValue, justResolved } = useCountUp(numericValue ?? 0, {
    enabled: countUp && numericValue !== null,
  });
  const displayValue = numericValue === null ? value : countedValue.toLocaleString();

  // A clickable card swaps the plain hover-colour transition for `.press` plus
  // `.lift`. The two must not be combined with a `transition-colors` utility:
  // Tailwind's utilities layer wins over `.press`'s `@layer components` rule and
  // would silently override its tuned `:active` timing.
  const interactive = Boolean(onClick);

  const baseClasses = `
    relative overflow-hidden rounded-md border p-4
    ${config.cardBg} ${config.border}
    ${
      interactive
        ? 'press lift cursor-pointer hover:border-neutral-300 active:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
        : 'transition-colors duration-(--dur-instant) ease-standard'
    }
  `.trim();

  // A focus-visible ring is only reachable with a real tab stop, so a clickable
  // card gets `tabIndex` and Enter/Space here rather than being mouse-only.
  const handleKeyDown = interactive
    ? (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onClick?.();
      }
    : undefined;

  return (
    <div
      className={baseClasses}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      role={onClick ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      style={{ fontFamily: 'var(--font-primary)' }}
    >
      <div className="relative flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <Eyebrow className="block">{title}</Eyebrow>
          <p
            className={`mt-2 break-words text-3xl font-bold tracking-tight tabular-nums transition-colors duration-(--dur-tell) ${
              justResolved ? 'text-success-text' : config.textColor
            }`}
            style={{ fontFamily: 'var(--font-primary)' }}
          >
            {displayValue}
          </p>
          {subtitle && (
            <p className="mt-1.5 break-words text-xs font-medium text-neutral-600">{subtitle}</p>
          )}
        </div>
        {icon && (
          <div className={`${config.iconBg} p-2.5 rounded-md flex-shrink-0`}>
            <Icon type={icon} className={config.iconColor} size="lg" />
          </div>
        )}
      </div>
    </div>
  );
};

export default StatCard;
