/**
 * @module sidepanel/components/entityActivity/activityCopy
 * @description The words every Activity pane shares: attribution evidence in
 * plain language, outcomes and counts.
 *
 * @remarks
 * - Pure. Copy is derived from typed fields and never read back for a decision.
 *
 * @see docs/claims.md
 */
import type { ActorAttribution, ActorClass } from '../../activity/actorAttribution';
import { ACTIVITY_KIND_LABELS } from '../../activity/activitySentences';
import type { CategoryRead } from '../../activity/activityReadState';
import { ACTIVITY_READ_PAGES } from '../../hooks/useOktaApi/activityOperations';

/** What a press that reads costs, for the `title` of the control that starts it. */
export const READ_COST_TITLE = `Up to ${ACTIVITY_READ_PAGES} requests and ${(ACTIVITY_READ_PAGES * 1000).toLocaleString()} events. Stoppable in the activity bar.`;

/** The one press that reads past where a read stopped. */
export const READ_MORE_LABEL = `Read ${ACTIVITY_READ_PAGES} more pages`;

/**
 * Why an event is attributed as it is, in one sentence. `null` where the class badge already
 * says it all (a person, the page's own subject).
 *
 * @param attribution - The event's attribution.
 * @param ruleNames - Group-rule names by id; a rule not named is stated by its id.
 */
export function attributionEvidenceText(
  attribution: ActorAttribution,
  ruleNames: ReadonlyMap<string, string> = new Map(),
): string | null {
  const { evidence } = attribution;
  switch (evidence.code) {
    case 'request-id-recorded':
      return 'Unbound: request id recorded by this panel.';
    case 'workflows-user-agent':
      return `Workflows: user agent ${evidence.rawUserAgent}. The actor authorized the connection.`;
    case 'api-token-id':
      return `API token ${evidence.tokenId}; the actor is its owner.`;
    case 'triggered-by-group-rule':
      return `Rule ${ruleNames.get(evidence.ruleId) ?? evidence.ruleId}, recorded by Okta as the trigger.`;
    case 'actor-is-subject':
      return null;
    case 'actor-type':
      return evidence.actorType === 'SystemPrincipal'
        ? 'Okta System; no rule recorded as the trigger.'
        : null;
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
  'group-rule': 'Rule',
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
