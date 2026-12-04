/**
 * @module sidepanel/activity/actorAttribution
 * @description Who or what performed a System Log event, as a typed class with
 * the machine field that proves it.
 *
 * Pure, and never reads `displayMessage` or any other copy: every class is
 * decided from a structured field, and the field travels with the answer as a
 * reason code so the panel can show its evidence and copy can be rewritten
 * without moving a gate (`docs/claims.md`, evidence is structural).
 *
 * Classes are tried in a fixed precedence; the first whose evidence is present
 * wins. The order matters: an Okta Workflows event's actor *is* a user — the
 * account that authorised the Workflows Okta connection — so without Workflows
 * ranking above Person every flow would read as that person acting by hand.
 *
 * Sources (Okta Support): Workflows actions carry
 * `client.userAgent.rawUserAgent` `"Azuqua"`; group-rule membership changes
 * carry actor `SystemPrincipal` and `debugContext.debugData.triggeredByGroupRuleId`;
 * API-token writes carry `transaction.detail.requestApiTokenId`.
 */
import type { SystemLogEvent } from '../../shared/schemas/okta';

/** The kinds of actor the panel distinguishes. */
export type ActorClass =
  | 'this-extension'
  | 'workflows'
  | 'api-token'
  | 'group-rule'
  | 'okta-system'
  | 'self'
  | 'person'
  | 'unclassified';

/** The structured fact behind an attribution. */
export type AttributionEvidence =
  /** `transaction.id` matches a request id this panel recorded for its own write. */
  | { code: 'request-id-recorded'; transactionId: string }
  /** `client.userAgent.rawUserAgent` is Okta Workflows' documented identifier. */
  | { code: 'workflows-user-agent'; rawUserAgent: string }
  /** `transaction.detail.requestApiTokenId` names the token used. */
  | { code: 'api-token-id'; tokenId: string }
  /** `SystemPrincipal` with `debugData.triggeredByGroupRuleId`. */
  | { code: 'triggered-by-group-rule'; ruleId: string }
  /** The actor is the event's own subject entity. */
  | { code: 'actor-is-subject' }
  /** Decided by `actor.type` alone. */
  | { code: 'actor-type'; actorType: string }
  /** `actor.type` is one the panel does not map, or absent. */
  | { code: 'actor-type-unmapped'; actorType: string | null };

/** Who the log names as the actor — shown beside the class, never replaced by it. */
export interface LoggedActor {
  id: string | null;
  type: string | null;
  name: string | null;
}

/** One event's attribution. */
export interface ActorAttribution {
  actorClass: ActorClass;
  evidence: AttributionEvidence;
  actor: LoggedActor;
}

/**
 * The value Okta documents for actions Okta Workflows takes through its Okta
 * connector (Workflows began as Azuqua). Matched exactly on a machine field.
 */
export const WORKFLOWS_RAW_USER_AGENT = 'Azuqua';

/** Okta's own actor, for automatic and rule-driven changes. */
export const OKTA_SYSTEM_ACTOR_TYPE = 'SystemPrincipal';

/** A person's account. */
const USER_ACTOR_TYPE = 'User';

/** A rule id as it appears in `debugData` — alphanumeric, like every Okta id. */
const RULE_ID_PATTERN = /^[A-Za-z0-9]+$/;

/** What attribution needs to know besides the event. */
export interface AttributionContext {
  /** The entity the event is being read about, when it is an actor-capable one. */
  subjectId?: string | null;
  /** `X-Okta-Request-Id`s of writes this panel made this session. */
  recordedRequestIds?: ReadonlySet<string>;
}

/**
 * Attribute one event to a class of actor.
 *
 * @param event - A validated System Log event.
 * @param context - The subject and this session's recorded request ids.
 */
export function attributeActor(
  event: SystemLogEvent,
  context: AttributionContext = {},
): ActorAttribution {
  const actor: LoggedActor = {
    id: event.actor?.id ?? null,
    type: event.actor?.type ?? null,
    name: event.actor?.displayName || event.actor?.alternateId || null,
  };
  const make = (actorClass: ActorClass, evidence: AttributionEvidence): ActorAttribution => ({
    actorClass,
    evidence,
    actor,
  });

  const transactionId = event.transaction?.id;
  if (transactionId && context.recordedRequestIds?.has(transactionId)) {
    return make('this-extension', { code: 'request-id-recorded', transactionId });
  }

  const rawUserAgent = event.client?.userAgent?.rawUserAgent;
  if (rawUserAgent === WORKFLOWS_RAW_USER_AGENT) {
    return make('workflows', { code: 'workflows-user-agent', rawUserAgent });
  }

  const tokenId = event.transaction?.detail?.requestApiTokenId;
  if (tokenId) return make('api-token', { code: 'api-token-id', tokenId });

  if (actor.type === OKTA_SYSTEM_ACTOR_TYPE) {
    const ruleId = event.debugContext?.debugData?.triggeredByGroupRuleId;
    if (ruleId && RULE_ID_PATTERN.test(ruleId)) {
      return make('group-rule', { code: 'triggered-by-group-rule', ruleId });
    }
    return make('okta-system', { code: 'actor-type', actorType: actor.type });
  }

  if (actor.type === USER_ACTOR_TYPE) {
    if (context.subjectId && actor.id === context.subjectId) {
      return make('self', { code: 'actor-is-subject' });
    }
    return make('person', { code: 'actor-type', actorType: actor.type });
  }

  return make('unclassified', { code: 'actor-type-unmapped', actorType: actor.type });
}

/** The groups the actor filter offers, in pill order. */
export type ActorGroup = 'people' | 'automation' | 'okta';

/** Every actor group, in pill order. */
export const ACTOR_GROUPS: readonly ActorGroup[] = ['people', 'automation', 'okta'];

/**
 * Which filter group a class belongs to. `unclassified` belongs to none: it is
 * reachable only through *All*.
 *
 * @param actorClass - The class.
 */
export function actorGroupOf(actorClass: ActorClass): ActorGroup | null {
  switch (actorClass) {
    case 'person':
    case 'self':
      return 'people';
    case 'workflows':
    case 'api-token':
    case 'this-extension':
      return 'automation';
    case 'group-rule':
    case 'okta-system':
      return 'okta';
    case 'unclassified':
      return null;
  }
}
