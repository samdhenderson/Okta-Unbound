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

/** Props for {@link RulesAlerts}. */
export interface RulesAlertsProps {
  /** The tab's error banner text, or `null`. */
  error: string | null;
  /** Dismiss the error banner. */
  onDismissError: () => void;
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
  actorNotice,
  onDismissActorNotice,
}) => (
  <>
    {error && <AlertMessage message={{ text: error, type: 'danger' }} onDismiss={onDismissError} />}

    {/* The activate/deactivate just performed was audited without an actor.
        Informational only — the rule change already happened. */}
    {actorNotice && <AlertMessage message={actorNotice} onDismiss={onDismissActorNotice} />}
  </>
);

export default RulesAlerts;
