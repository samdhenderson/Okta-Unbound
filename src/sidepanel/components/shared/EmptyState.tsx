/**
 * @module sidepanel/components/shared/EmptyState
 * @description Centered placeholder for a view with no content: an icon, a title, a
 * description and optional action buttons.
 *
 * @remarks
 * - Use it for empty lists, no search results and first-run states.
 * - Each action renders as a shared `Button`.
 *
 * @see docs/ux-guidelines.md
 */
import React from 'react';
import Icon, { type IconType } from '../shared/Icon';
import Button from './Button';

/** A button rendered beneath the empty-state copy (e.g. "Clear filters"). */
export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  /** Button variant. Defaults to `primary`. */
  variant?: 'primary' | 'secondary';
}

interface EmptyStateProps {
  /** Icon glyph shown in the circular badge. */
  icon: IconType;
  /** Bold headline. */
  title: string;
  /** Supporting copy. Omit it when the title says everything. */
  description?: string;
  /** Optional action buttons (rendered only when non-empty). */
  actions?: EmptyStateAction[];
  className?: string;
}

/**
 * A standardized empty-state placeholder for when a view has no content to show.
 *
 * @example
 * ```tsx
 * // The title says everything, so it stands alone.
 * <EmptyState icon="app" title="No apps assigned" />
 *
 * // A description only for what the title does not say.
 * <EmptyState
 *   icon="settings"
 *   title="No attributes to show"
 *   description="Every attribute is hidden, or empty and set not to show."
 *   actions={[{ label: 'Customize', onClick: handleCustomize, variant: 'secondary' }]}
 * />
 * ```
 */
const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actions,
  className = '',
}) => {
  return (
    <div className={`text-center py-12 px-6 ${className}`}>
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-light mb-4">
        <Icon type={icon} size="xl" className="text-primary-text" />
      </div>

      <h3
        className={`text-xl font-semibold text-neutral-900 ${description ? 'mb-2' : 'mb-6'}`}
        style={{ fontFamily: 'var(--font-heading)' }}
      >
        {title}
      </h3>

      {description && <p className="text-neutral-600 max-w-md mx-auto mb-6">{description}</p>}

      {actions && actions.length > 0 && (
        <div className="flex gap-3 justify-center">
          {actions.map((action, index) => (
            <Button key={index} variant={action.variant || 'primary'} onClick={action.onClick}>
              {action.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
};

export default EmptyState;
