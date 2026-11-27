/**
 * @module sidepanel/components/rules/RulesAlerts
 * @description The Rules tab's alert stack: the tab's error banner and the
 * actor-unavailable notice, driven entirely by props so a story can reach both.
 *
 * Renders a fragment, so the alerts sit in the rung's own flow exactly where the
 * two inline `AlertMessage`s used to.
 */
import React from 'react';
import AlertMessage, { type AlertMessageData } from '../shared/AlertMessage';
import ReadFailureAlert from '../shared/ReadFailureAlert';
import type { ReadFailure } from '../../../shared/readFailure';

/** Props for {@link RulesAlerts}. */
export interface RulesAlertsProps {
  /** The tab's error banner text, or `null`. */
  error: string | null;
  /** Dismiss the error banner. */
  onDismissError: () => void;
  /**
   * Why the rules load failed, as a reason code. Rendered in place of `error`,
   * whose message can be Okta's own text.
   */
  loadFailure?: ReadFailure | null;
  /** Load the rules again: the failed load's Retry. */
  onRetryLoad?: () => void;
  /** The last lifecycle write's missing-actor notice, or `null`. */
  actorNotice: AlertMessageData | null;
  /** Dismiss the actor notice. */
  onDismissActorNotice: () => void;
}

/**
 * The error banner and the actor notice, each shown only when it has content.
 *
 * @param props - See {@link RulesAlertsProps}.
 */
const RulesAlerts: React.FC<RulesAlertsProps> = ({
  error,
  onDismissError,
  loadFailure,
  onRetryLoad,
  actorNotice,
  onDismissActorNotice,
}) => (
  <>
    {loadFailure ? (
      <ReadFailureAlert
        subject="The rules did not load."
        failure={loadFailure}
        onRetry={onRetryLoad}
        onDismiss={onDismissError}
      />
    ) : (
      error && <AlertMessage message={{ text: error, type: 'danger' }} onDismiss={onDismissError} />
    )}

    {/* The activate/deactivate just performed was audited without an actor.
        Informational only — the rule change already happened. */}
    {actorNotice && <AlertMessage message={actorNotice} onDismiss={onDismissActorNotice} />}
  </>
);

export default RulesAlerts;
