/**
 * Unit tests for the event tier table: a type's rank, and the row's rank once a refusal lifts it.
 */
import { describe, it, expect } from 'vitest';
import { tierOf, typeTierOf, type TierContext } from './eventTiers';

const CTX: TierContext = { actorIsTarget: false, actorClass: 'person', outcomeClass: 'landed' };
const ctx = (over: Partial<TierContext> = {}): TierContext => ({ ...CTX, ...over });

const TIER_1 = [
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
  'iam.role.create',
  'policy.lifecycle.update',
  'policy.rule.deactivate',
  'security.threat.detected',
];

const TIER_3 = [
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
];

describe('typeTierOf', () => {
  it.each(TIER_1)('ranks %s first', (type) => {
    expect(typeTierOf(type, ctx())).toBe(1);
  });

  it.each(TIER_3)('ranks %s third', (type) => {
    expect(typeTierOf(type, ctx())).toBe(3);
  });

  it('ranks everything else second', () => {
    expect(typeTierOf('group.user_membership.add', ctx())).toBe(2);
    expect(typeTierOf('user.session.start', ctx())).toBe(2);
    expect(typeTierOf('something.never.seen', ctx())).toBe(2);
  });

  it('ranks a password reset by who did it', () => {
    expect(typeTierOf('user.account.reset_password', ctx({ actorIsTarget: true }))).toBe(2);
    expect(typeTierOf('user.account.reset_password', ctx({ actorIsTarget: false }))).toBe(1);
  });

  it("ranks Okta's own profile update third and anyone else's second", () => {
    expect(typeTierOf('user.account.update_profile', ctx({ actorClass: 'okta-system' }))).toBe(3);
    expect(typeTierOf('user.account.update_profile', ctx({ actorClass: 'person' }))).toBe(2);
  });

  it('ignores the outcome', () => {
    expect(typeTierOf('policy.evaluate_sign_on', ctx({ outcomeClass: 'refused' }))).toBe(3);
  });
});

describe('tierOf', () => {
  it('equals the type rank for a landed or absent outcome', () => {
    expect(tierOf('user.account.lock', ctx())).toBe(1);
    expect(tierOf('group.user_membership.add', ctx({ outcomeClass: null }))).toBe(2);
    expect(tierOf('system.import.start', ctx({ outcomeClass: 'other' }))).toBe(3);
  });

  it('lifts a refused tier-3 event to tier 1 and keeps its type rank', () => {
    const refused = ctx({ outcomeClass: 'refused' });
    expect(tierOf('policy.evaluate_sign_on', refused)).toBe(1);
    expect(typeTierOf('policy.evaluate_sign_on', refused)).toBe(3);
  });

  it('puts every refused event at tier 1', () => {
    expect(tierOf('group.user_membership.add', ctx({ outcomeClass: 'refused' }))).toBe(1);
  });
});
