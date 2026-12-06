/**
 * @module sidepanel/components/shared/Skeleton
 * @description A shimmering placeholder for known-shape content: member lists, rule cards, stat
 * grids.
 *
 * @remarks
 * - For unknown-shape or unknown-duration work (the `Suspense` fallbacks in `TabPanel.tsx`,
 *   every error path) use {@link LoadingSpinner} instead.
 *
 * @see docs/ux-guidelines.md
 */
import React from 'react';

/** Placeholder shape: `text` a single line, `row` a list-row block, `card` a stat/summary card block. */
export type SkeletonVariant = 'text' | 'row' | 'card';
/** Size scale: controls line thickness (`text`) or block padding (`row`/`card`). */
export type SkeletonSize = 'sm' | 'md' | 'lg';

interface SkeletonProps {
  /** Placeholder shape. Defaults to `text`. */
  variant?: SkeletonVariant;
  /** Size scale. Defaults to `md`. */
  size?: SkeletonSize;
  /**
   * Number of repeated blocks to render, so a caller doesn't loop at the call
   * site. Repeats share one `.rise-in-stagger` wrapper (one cascade, budgeted)
   * rather than each entering independently. Defaults to `1`.
   */
  count?: number;
  /** Tailwind width class for the `text` variant's line (e.g. `w-1/2`). Ignored for `row`/`card`. Defaults to `w-full`. */
  width?: string;
  /**
   * Announcement for the single `role="status"` node, applied both as the node's
   * `aria-label` and as its visually-hidden text content: the text is what the live
   * region announces, and the label is what gives the region a name, since
   * `role="status"` does not support name-from-content. Defaults to `"Loading"`.
   */
  label?: string;
  /** Extra classes merged onto the outer wrapper. */
  className?: string;
}

const paddingClasses: Record<SkeletonSize, string> = {
  sm: 'p-2',
  md: 'p-3',
  lg: 'p-4',
};

const lineHeightClasses: Record<SkeletonSize, string> = {
  sm: 'h-3',
  md: 'h-4',
  lg: 'h-5',
};

const containerClasses: Record<SkeletonVariant, string> = {
  text: '',
  row: 'rounded-md border border-neutral-200 bg-white',
  card: 'rounded-md border border-neutral-200 bg-white',
};

/** Renders one placeholder block for the given variant; always `aria-hidden`. */
function SkeletonBone({
  variant,
  size,
  width,
}: {
  variant: SkeletonVariant;
  size: SkeletonSize;
  width: string;
}) {
  if (variant === 'row') {
    // Mirrors the real list-row anatomy, so the placeholder occupies roughly the
    // loaded row's height. Match `size` to the row's own padding at the call site.
    return (
      <div aria-hidden="true" className={`${containerClasses.row} ${paddingClasses[size]}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="skeleton h-4 w-2/5 rounded" />
            <div className="flex gap-1.5">
              <div className="skeleton h-5 w-16 rounded-md" />
              <div className="skeleton h-5 w-14 rounded-md" />
            </div>
            <div className="skeleton h-3 w-3/5 rounded" />
          </div>
          <div className="skeleton h-6 w-6 shrink-0 rounded-md" />
        </div>
      </div>
    );
  }

  if (variant === 'card') {
    return (
      <div aria-hidden="true" className={`${containerClasses.card} ${paddingClasses[size]}`}>
        <div className="space-y-2">
          <div className="skeleton h-3 w-1/2 rounded" />
          <div className="skeleton h-8 w-1/3 rounded" />
          <div className="skeleton h-3 w-2/5 rounded" />
        </div>
      </div>
    );
  }

  return (
    <div aria-hidden="true" className={`skeleton rounded ${lineHeightClasses[size]} ${width}`} />
  );
}

/**
 * A shimmering placeholder for content whose shape is already known. Renders
 * `count` blocks (one staggered cascade) plus one hidden `role="status"` node; the
 * visual bones are `aria-hidden` so they never announce as content.
 *
 * @example
 * ```tsx
 * // Three member-row placeholders while the list loads
 * <Skeleton variant="row" count={3} label="Loading members" />
 * ```
 */
const Skeleton: React.FC<SkeletonProps> = ({
  variant = 'text',
  size = 'md',
  count = 1,
  width = 'w-full',
  label = 'Loading',
  className = '',
}) => {
  const n = Math.max(1, count);
  const bones = Array.from({ length: n }, (_, i) => (
    <SkeletonBone key={i} variant={variant} size={size} width={width} />
  ));

  return (
    <div className={className}>
      <div role="status" aria-label={label} className="sr-only">
        {label}
      </div>
      {/* `space-y-3` matches the gap every real list uses, so the placeholder
          rhythm is the loaded rhythm and nothing shifts on resolve. */}
      <div className={n > 1 ? 'space-y-3 rise-in-stagger' : ''}>{bones}</div>
    </div>
  );
};

export default Skeleton;
