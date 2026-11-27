/**
 * @module sidepanel/components/shared/ActionBarAction
 * @description One `ActionBar` descriptor rendered as a button, wrapped so the
 * wrapper can carry the measurement and focus-recovery handles.
 *
 * `Button` takes an explicit prop list, so `data-action-id` cannot go on it
 * directly. An `inline-flex` span is the width of the button it holds, so
 * measuring the wrapper measures the button. Shared by the page row, its
 * measurement probe, the tier and the selection bar, so a verb renders the same
 * wherever it lands.
 */
import React from 'react';
import Button, { type ButtonSize, type ButtonVariant } from './Button';
import type { ActionDescriptor } from './actionBarTypes';

/** Props for {@link ActionBarAction}. */
export interface ActionBarActionProps {
  action: ActionDescriptor;
  /** Drop the icon — set for every bar action at once, or not at all. */
  compact?: boolean;
  /** `full` / `compact` mark the two probe copies; omitted in the visible row. */
  measure?: 'full' | 'compact';
  /** Overridden to `secondary` in the tier, so the disclosure holds no second focal point. */
  variant?: ButtonVariant;
  /** `xs` in the selection register; `sm` — the strip's default — everywhere else. */
  size?: ButtonSize;
  /** Extra classes for the wrapper — layout only. */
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
