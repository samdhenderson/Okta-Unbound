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
import { ACTIVITY_KIND_LABELS } from '../../activity/activitySentences';
import type { CategoryRead } from '../../activity/activityReadState';
import { SYSTEM_LOG_RETENTION_DAYS } from '../../../shared/utils/systemLog';
import { ACTIVITY_READ_PAGES } from '../../hooks/useOktaApi/activityOperations';

/** The retention fact, stated where a window is empty or chosen exactly. */
export const RETENTION_LINE = `Okta keeps ${SYSTEM_LOG_RETENTION_DAYS} days.`;

/** What a press that reads costs, as the token printed beside it. */
export const READ_COST = `≤ ${ACTIVITY_READ_PAGES} requests`;

/** What {@link READ_COST} buys, for the `title` of the control that starts a read. */
export const READ_COST_TITLE = `Up to ${(ACTIVITY_READ_PAGES * 1000).toLocaleString()} events. Stoppable in the activity bar.`;

/** The one press that reads past where a read stopped. */
export const READ_MORE_LABEL = `Read ${ACTIVITY_READ_PAGES} more pages`;

/**
 * Why an event is attributed as it is, in one sentence.
 *
 * @param attribution - The event's attribution.
 */
export function attributionEvidenceText(attribution: ActorAttribution): string {
  const { evidence } = attribution;
  switch (evidence.code) {
    case 'request-id-recorded':
      return 'Unbound: request id recorded by this panel.';
    case 'workflows-user-agent':
      return `Workflows: user agent ${evidence.rawUserAgent}. The actor authorized the connection.`;
    case 'api-token-id':
      return `API token ${evidence.tokenId}; the actor is its owner.`;
    case 'triggered-by-group-rule':
      return `Rule ${evidence.ruleId}, recorded by Okta as the trigger.`;
    case 'actor-is-subject':
      return 'The actor is the person this page is about.';
    case 'actor-type':
      return evidence.actorType === 'SystemPrincipal'
        ? 'Okta System; no rule recorded as the trigger.'
        : 'A user account.';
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

/**
 * Why a kind was picked out of the read rather than asked of Okta, for the kind chip's `title`;
 * `null` when Okta was asked.
 *
 * @param category - Where the read applied the kind.
 */
export function pickedKindText(category: CategoryRead | null): string | null {
  if (category?.at !== 'panel') return null;
  const label = ACTIVITY_KIND_LABELS[category.kind];
  return category.reason === 'no-clause'
    ? `Okta's filter cannot ask for ${label} alone, so those events were picked out of every event read.`
    : `Okta refused the ${label} filter, so those events were picked out of every event read.`;
}
