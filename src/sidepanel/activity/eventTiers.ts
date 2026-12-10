/**
 * @module sidepanel/activity/eventTiers
 * @description How much an event type matters in a list: tier 1 is read first, 3 is noise. A
 * refused event is always tier 1.
 *
 * @see docs/activity.md
 */
import type { ActorClass } from './actorAttribution';
import type { OutcomeClass } from './outcome';

export type EventTier = 1 | 2 | 3;

/** What a context-sensitive rule reads. */
export interface TierContext {
  /** The actor is the User the event targets. */
  actorIsTarget: boolean;
  actorClass: ActorClass;
  outcomeClass: OutcomeClass | null;
}

type TierRule = EventTier | ((context: TierContext) => EventTier);

const TIER_1_TYPES = [
  'user.account.lock',
  'user.account.lock.limit',
  'user.mfa.factor.reset_all',
  'user.mfa.factor.deactivate',
  'user.mfa.attempt_bypass',
  'user.mfa.okta_verify.deny_push',
  'user.account.privilege.grant',
  'user.account.privilege.revoke',
  'group.privilege.grant',
  'group.privilege.revoke',
  'user.account.expire_password',
  'user.lifecycle.password_mass_expiry',
  'zone.update',
  'zone.make_blacklist',
  'system.api_token.create',
  'system.api_token.request_outside_allowed_range',
  'app.oauth2.client.read_client_secret',
  'user.account.report_suspicious_activity_by_enduser',
  'user.lifecycle.deactivate',
  'user.lifecycle.suspend',
  'user.lifecycle.delete.initiated',
  'group.user_membership.rule.error',
  'group.user_membership.rule.invalidate',
  'application.policy.sign_on.deny_access',
  'app.app_instance.provision_sync_job.failed',
] as const;

const TIER_3_TYPES = [
  'app.oauth2.as.token.grant',
  'group.user_membership.rule.evaluation',
  'group.user_membership.rule.trigger',
  'policy.evaluate_sign_on',
  'user.authentication.auth_via_mfa',
  'user.authentication.verify',
  'system.push.send_factor_verify_push',
  'system.email.send_factor_verify_message',
  'application.provision.user.push',
  'application.provision.user.push_profile',
  'application.provision.user.sync',
  'app.app_instance.provision_sync_job.started',
  'app.app_instance.provision_sync_job.completed',
  'system.import.start',
  'system.import.complete',
] as const;

/** Exact types; these win over a family. */
export const TIER_EXACT: Readonly<Record<string, TierRule>> = {
  ...Object.fromEntries(TIER_1_TYPES.map((type) => [type, 1 as const])),
  ...Object.fromEntries(TIER_3_TYPES.map((type) => [type, 3 as const])),
  'user.account.reset_password': (c) => (c.actorIsTarget ? 2 : 1),
  'user.account.update_profile': (c) => (c.actorClass === 'okta-system' ? 3 : 2),
};

/** Type prefixes, tried after the exact table. */
export const TIER_FAMILY: ReadonlyArray<readonly [string, EventTier]> = [
  ['iam.role.', 1],
  ['policy.lifecycle.', 1],
  ['policy.rule.', 1],
  ['security.', 1],
];

/**
 * The type's rank, outcome ignored (default 2). Fold headlines rank by it.
 *
 * @param eventType - Okta's event type.
 * @param context - What a context-sensitive rule reads.
 */
export function typeTierOf(eventType: string, context: TierContext): EventTier {
  const exact = Object.prototype.hasOwnProperty.call(TIER_EXACT, eventType)
    ? TIER_EXACT[eventType]
    : undefined;
  if (exact !== undefined) return typeof exact === 'function' ? exact(context) : exact;
  return TIER_FAMILY.find(([prefix]) => eventType.startsWith(prefix))?.[1] ?? 2;
}

/**
 * The row's rank: a refused event is always 1.
 *
 * @param eventType - Okta's event type.
 * @param context - What a context-sensitive rule reads.
 */
export function tierOf(eventType: string, context: TierContext): EventTier {
  return context.outcomeClass === 'refused' ? 1 : typeTierOf(eventType, context);
}
