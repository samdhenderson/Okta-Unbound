/**
 * @module sidepanel/components/shared/ReadFailureAlert
 * @description A failed read, in the one shape every pane uses: what failed, why,
 * and one recovery wired to the pane's own reload (`docs/ux-guidelines.md`).
 *
 * The reason line and whether a Retry is offered both come from a
 * {@link ReadFailure} code, never from an error message. A reason a retry cannot
 * change (`forbidden`, `not-found`, `refused`, `unreadable`) ships no button: a
 * verb with no effect is omitted. A session that ended renders a quiet wait line
 * instead of an alert, and a missing Okta tab renders nothing: both are one fact
 * about the whole panel, which the shell states once.
 */
import React from 'react';
import AlertMessage from './AlertMessage';
import { isRetryable, type ReadFailure } from '../../../shared/readFailure';
import { readFailureText, WAITS_FOR_SIGN_IN_TEXT } from './readFailureText';

/** Props for {@link ReadFailureAlert}. */
export interface ReadFailureAlertProps {
  /** What failed, naming the pane's subject: "The app assignments did not load." */
  subject: string;
  /** Why it failed. */
  failure: ReadFailure;
  /**
   * The pane's own reload. Rendered as **Retry** only when the failure is one a
   * retry can change; omit it where the pane has none.
   */
  onRetry?: () => void;
  /** When provided, renders a dismiss (×) control. */
  onDismiss?: () => void;
  /** Extra classes merged onto the alert. */
  className?: string;
}

/** Render a failed read through its reason code. */
const ReadFailureAlert: React.FC<ReadFailureAlertProps> = ({
  subject,
  failure,
  onRetry,
  onDismiss,
  className,
}) => {
  if (failure.code === 'no-tab') return null;
  if (failure.code === 'session-expired') {
    return (
      <p className={`text-sm text-neutral-500 ${className ?? ''}`}>{WAITS_FOR_SIGN_IN_TEXT}</p>
    );
  }
  const action =
    onRetry !== undefined && isRetryable(failure)
      ? { label: 'Retry', onClick: onRetry }
      : undefined;
  return (
    <AlertMessage
      message={{ text: subject, detail: readFailureText(failure), type: 'danger' }}
      action={action}
      onDismiss={onDismiss}
      className={className}
    />
  );
};

export default ReadFailureAlert;
