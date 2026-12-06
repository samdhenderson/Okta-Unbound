/**
 * @module sidepanel/components/entityActivity/activityCopy
 * @description The words every Activity pane shares: attribution evidence in
 * plain language, outcomes, counts and the retention line.
 *
 * @remarks
 * - Pure. Copy is derived from typed fields and never read back for a decision.
 *
 * @see docs/claims.md
 */
import type { ActorAttribution, ActorClass } from '../../activity/actorAttribution';
import { SYSTEM_LOG_RETENTION_DAYS } from '../../../shared/utils/systemLog';
import { ACTIVITY_READ_PAGES } from '../../hooks/useOktaApi/activityOperations';

/** The retention fact, stated wherever a window is shown. */
export const RETENTION_LINE = `The System Log keeps ${SYSTEM_LOG_RETENTION_DAYS} days; nothing earlier exists to show.`;

/** What a new read costs (a range, a kind, an investigation), stated on the control that starts it. */
export const READ_COST = `Reads up to ${ACTIVITY_READ_PAGES} pages of the System Log, 1,000 events each, and can be stopped from the activity bar.`;

/** The one press that reads past where a read stopped. */
export const READ_MORE_LABEL = `Read ${ACTIVITY_READ_PAGES} more pages`;

/** What {@link READ_MORE_LABEL} costs, stated beside it. */
export const READ_MORE_COST = `Reads up to ${ACTIVITY_READ_PAGES} more pages of the System Log, older events next, and can be stopped from the activity bar.`;

/**
 * Why an event is attributed as it is, in one sentence.
 *
 * @param attribution - The event's attribution.
 */
export function attributionEvidenceText(attribution: ActorAttribution): string {
  const { evidence } = attribution;
  switch (evidence.code) {
    case 'request-id-recorded':
      return 'Made through Unbound: its request id matches one this panel recorded for its own change.';
    case 'workflows-user-agent':
      return `Okta Workflows: the client user agent is ${evidence.rawUserAgent}, the identifier Okta documents for Workflows. The actor is the account that authorized the Workflows connection.`;
    case 'api-token-id':
      return `An API token: the request carried token ${evidence.tokenId}. The actor is the token's owner.`;
    case 'triggered-by-group-rule':
      return `A group rule: Okta recorded rule ${evidence.ruleId} as the trigger.`;
    case 'actor-is-subject':
      return 'The actor is the person this page is about.';
    case 'actor-type':
      return evidence.actorType === 'SystemPrincipal'
        ? 'Okta itself: the actor is Okta System, with no rule recorded as the trigger.'
        : 'A person: the actor is a user account.';
    case 'actor-type-unmapped':
      return evidence.actorType
        ? `The actor's type, ${evidence.actorType}, is not one this panel classifies.`
        : 'The event names no actor type.';
  }
}

/**
 * Okta's `FAILURE` → `Failure`.
 *
 * @param outcome - Okta's `outcome.result`.
 */
export function outcomeText(outcome: string): string {
  return outcome.charAt(0) + outcome.slice(1).toLowerCase();
}

/**
 * `1 event` / `23 events`.
 *
 * @param count - How many.
 */
export function eventsText(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? 'event' : 'events'}`;
}

/** The chip's word per class. */
export const ACTOR_CLASS_LABELS: Record<ActorClass, string> = {
  'this-extension': 'Unbound',
  workflows: 'Workflows',
  'api-token': 'API token',
  'group-rule': 'Group rule',
  'okta-system': 'Okta',
  self: 'Self',
  person: 'Person',
  unclassified: 'Actor',
};
