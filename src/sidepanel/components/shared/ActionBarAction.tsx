/**
 * @module sidepanel/components/shared/ActionBarAction
 * @description One `ActionBar` descriptor rendered as a button inside a wrapper that
 * carries the measurement and focus-recovery handles.
 *
 * @remarks
 * - `Button` takes an explicit prop list, so `data-action-id` cannot go on it directly.
 *   The wrapper is an `inline-flex` span the width of the button, so measuring the
 *   wrapper measures the button.
 * - The page row, its measurement probe, the tier and the selection bar all render
 *   through this, so a verb looks the same wherever it lands.
 *
 * @see docs/action-bars.md
 */
import React from 'react';
import Button, { type ButtonSize, type ButtonVariant } from './Button';
import type { ActionDescriptor } from './actionBarTypes';

/** Props for {@link ActionBarAction}. */
export interface ActionBarActionProps {
  action: ActionDescriptor;
  /** Drop the icon. Set it for every bar action at once, or not at all. */
  compact?: boolean;
  /** `full` / `compact` mark the two probe copies; omitted in the visible row. */
  measure?: 'full' | 'compact';
  /** Overridden to `secondary` in the tier, so the disclosure holds no second focal point. */
  variant?: ButtonVariant;
  /** `xs` in the selection register. `sm`, the strip's default, everywhere else. */
  size?: ButtonSize;
  /** Extra classes for the wrapper. Layout only. */
  className?: string;
}

/** One descriptor as a button inside its measurable wrapper. */
const ActionBarAction: React.FC<ActionBarActionProps> = ({
  action,
  compact = false,
  measure,
  variant,
  size = 'sm',
  className = '',
}) => (
  <span
    className={`inline-flex ${className}`.trim()}
    data-action-id={action.id}
    {...(measure ? { 'data-measure': measure } : {})}
    {...(action.testId ? { 'data-testid': action.testId } : {})}
  >
    <Button
      variant={variant ?? action.variant ?? 'secondary'}
      size={size}
      {...(compact || !action.icon ? {} : { icon: action.icon })}
      onClick={action.onClick}
      disabled={action.disabled ?? false}
      {...(action.unavailableReason !== undefined
        ? { unavailableReason: action.unavailableReason }
        : {})}
      loading={action.loading ?? false}
      {...(action.title ? { title: action.title } : {})}
    >
      {action.label}
    </Button>
  </span>
);

export default ActionBarAction;
