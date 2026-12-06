/**
 * @module sidepanel/components/shared/AlertMessage
 * @description Inline alert banner with a status icon, an optional dismiss button and an
 * optional action button.
 *
 * @remarks
 * - Colour and icon are driven by the {@link StatusType} vocabulary. It renders with
 *   `role="alert"` unless `live` says otherwise.
 * - A failed read takes three parts: `text` names what failed, `detail` states why, and `action`
 *   is the one recovery. Most callers reach this through `ReadFailureAlert`, which derives the
 *   second line and the action from a reason code.
 *
 * @see docs/ux-guidelines.md
 */
import React from 'react';
import Icon from '../shared/Icon';
import Button from './Button';
import IconButton from './IconButton';
import { type StatusType } from './status';

/** The content of an alert: display text plus its severity. */
export interface AlertMessageData {
  text: string;
  /** Severity: selects icon and colours. */
  type: StatusType;
  /** Optional second line under `text`: why it happened. */
  detail?: string;
}

/** An optional inline call-to-action button rendered next to the message text. */
export interface AlertAction {
  label: string;
  onClick: () => void;
  /**
   * Visual emphasis of the action button. Forced to `danger` styling when the message itself is
   * `danger`.
   */
  variant?: 'primary' | 'danger';
}

interface AlertMessageProps {
  /** The alert text + severity to display. */
  message: AlertMessageData;
  /** When provided, renders a dismiss (×) button that invokes this callback. */
  onDismiss?: () => void;
  /** Optional inline action button (e.g. "Retry", "Undo"). */
  action?: AlertAction;
  /** Extra classes merged onto the outer container. */
  className?: string;
  /**
   * `alert` (default) interrupts a screen reader: for something that just
   * happened. `status` waits its turn: for a standing finding that appears with
   * the content it describes.
   */
  live?: 'alert' | 'status';
}

const typeStyles = {
  info: {
    bg: 'bg-info-light border-primary-highlight',
    icon: 'text-primary-text',
    text: 'text-primary-dark',
  },
  success: {
    bg: 'bg-success-light border-success-light',
    icon: 'text-success',
    text: 'text-success-text',
  },
  warning: {
    bg: 'bg-warning-light border-warning-light',
    icon: 'text-warning',
    text: 'text-warning-text',
  },
  danger: {
    bg: 'bg-danger-light border-danger-light',
    icon: 'text-danger',
    text: 'text-danger-text',
  },
};

/** Displays an alert message; icon and colour scheme follow `message.type`. */
const AlertMessage: React.FC<AlertMessageProps> = ({
  message,
  onDismiss,
  action,
  className = '',
  live = 'alert',
}) => {
  const status = message.type;
  const styles = typeStyles[status];

  return (
    <div
      className={`p-4 rounded-md border flex items-start justify-between gap-4 ${styles.bg} ${className}`}
      role={live}
    >
      <div className="flex items-start gap-3 flex-1">
        <svg
          className={`w-5 h-5 shrink-0 mt-0.5 ${styles.icon}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          {status === 'success' ? (
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          ) : status === 'danger' ? (
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          ) : status === 'warning' ? (
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          ) : (
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          )}
        </svg>

        {/* `flex-wrap` lets the action drop under the two lines at the 360px floor. */}
        <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-3 gap-y-2">
          <div className={`min-w-0 flex-1 text-sm ${styles.text}`}>
            <span>{message.text}</span>
            {message.detail !== undefined && <p className="mt-0.5">{message.detail}</p>}
          </div>

          {action && (
            <Button
              variant={action.variant === 'danger' || status === 'danger' ? 'danger' : 'primary'}
              size="sm"
              onClick={action.onClick}
            >
              {action.label}
            </Button>
          )}
        </div>
      </div>

      {onDismiss && (
        <IconButton label="Dismiss message" variant="ghost" size="md" onClick={onDismiss}>
          <Icon type="close" size="md" />
        </IconButton>
      )}
    </div>
  );
};

export default AlertMessage;
