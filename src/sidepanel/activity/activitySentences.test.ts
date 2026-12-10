/**
 * Tests for the sentence templates: every templated event type states a sentence
 * from all four viewpoints, keeps its kind, and counts its folds.
 */
import { describe, it, expect } from 'vitest';
import type { SystemLogEvent } from '../../shared/schemas/okta';
import {
  ACTIVITY_KINDS,
  TEMPLATED_EVENT_TYPES,
  activityKindOf,
  countSentence,
  kindEventTypes,
  sentenceText,
  stateEvent,
  type ActivityKind,
  type ActivityViewpoint,
} from './activitySentences';

const USER = { id: '00uFAKEpriya', type: 'User', displayName: 'Priya Natarajan' };
const GROUP = { id: '00gFAKEfinap', type: 'UserGroup', displayName: 'Finance – AP' };
const APP = { id: '0oaFAKEslack', type: 'AppInstance', displayName: 'Slack', alternateId: 'Slack' };

function event(eventType: string, over: Partial<SystemLogEvent> = {}): SystemLogEvent {
  return {
    uuid: `uuid-${eventType}`,
    published: '2026-12-02T15:00:00.000Z',
    eventType,
    displayMessage: 'Okta wording',
    actor: { id: '00uFAKEmarcus', type: 'User', displayName: 'Marcus Lee' },
    target: [USER, GROUP, APP],
    ...over,
  } as SystemLogEvent;
}

const VIEWPOINTS: ActivityViewpoint[] = ['user', 'group', 'app', 'actor'];

/** Every type with a template, and the kind it had before the templates were added. */
const KINDS: Record<string, ActivityKind> = {
  'group.user_membership.add': 'membership',
  'group.user_membership.remove': 'membership',
  'group.user_membership.rule.error': 'membership',
  'group.user_membership.rule.invalidate': 'membership',
  'group.user_membership.rule.evaluation': 'membership',
  'group.user_membership.rule.trigger': 'membership',
  'application.user_membership.add': 'access',
  'application.user_membership.remove': 'access',
  'application.user_membership.update': 'access',
  'application.user_membership.provision': 'access',
  'application.user_membership.deprovision': 'access',
  'group.application_assignment.add': 'access',
  'group.application_assignment.remove': 'access',
  'group.application_assignment.update': 'access',
  'application.lifecycle.create': 'lifecycle',
  'application.lifecycle.activate': 'lifecycle',
  'application.lifecycle.deactivate': 'lifecycle',
  'application.lifecycle.delete': 'lifecycle',
  'application.lifecycle.update': 'settings',
  'application.policy.sign_on.deny_access': 'settings',
  'application.provision.user.push': 'other',
  'application.provision.user.push_profile': 'other',
  'application.provision.user.sync': 'other',
  'user.lifecycle.create': 'lifecycle',
  'user.lifecycle.activate': 'lifecycle',
  'user.lifecycle.reactivate': 'lifecycle',
  'user.lifecycle.deactivate': 'lifecycle',
  'user.lifecycle.suspend': 'lifecycle',
  'user.lifecycle.unsuspend': 'lifecycle',
  'user.lifecycle.delete.initiated': 'lifecycle',
  'user.lifecycle.password_mass_expiry': 'lifecycle',
  'group.lifecycle.create': 'lifecycle',
  'group.lifecycle.delete': 'lifecycle',
  'group.profile.update': 'settings',
  'group.privilege.grant': 'other',
  'group.privilege.revoke': 'other',
  'user.account.update_profile': 'account',
  'user.account.reset_password': 'account',
  'user.account.update_password': 'account',
  'user.account.expire_password': 'account',
  'user.account.lock': 'account',
  'user.account.lock.limit': 'account',
  'user.account.unlock': 'account',
  'user.account.unlock_by_admin': 'account',
  'user.account.privilege.grant': 'account',
  'user.account.privilege.revoke': 'account',
  'user.account.report_suspicious_activity_by_enduser': 'account',
  'user.mfa.factor.activate': 'factors',
  'user.mfa.factor.deactivate': 'factors',
  'user.mfa.factor.reset_all': 'factors',
  'user.mfa.attempt_bypass': 'factors',
  'user.mfa.okta_verify.deny_push': 'factors',
  'user.session.start': 'signin',
  'user.session.end': 'signin',
  'user.authentication.sso': 'signin',
  'user.authentication.auth_via_mfa': 'signin',
  'user.authentication.verify': 'signin',
  'policy.lifecycle.create': 'policies',
  'policy.lifecycle.update': 'policies',
  'policy.lifecycle.delete': 'policies',
  'policy.lifecycle.activate': 'policies',
  'policy.lifecycle.deactivate': 'policies',
  'policy.rule.add': 'policies',
  'policy.rule.update': 'policies',
  'policy.rule.delete': 'policies',
  'policy.rule.activate': 'policies',
  'policy.rule.deactivate': 'policies',
  'policy.evaluate_sign_on': 'policies',
  'iam.role.create': 'other',
  'iam.role.update': 'other',
  'iam.role.delete': 'other',
  'iam.role.permissions.add': 'other',
  'iam.role.permissions.delete': 'other',
  'zone.update': 'other',
  'zone.make_blacklist': 'other',
  'system.api_token.create': 'other',
  'system.api_token.request_outside_allowed_range': 'other',
  'system.push.send_factor_verify_push': 'other',
  'system.email.send_factor_verify_message': 'other',
  'system.import.start': 'other',
  'system.import.complete': 'other',
  'app.oauth2.client.read_client_secret': 'other',
  'app.oauth2.as.token.grant': 'other',
  'app.app_instance.provision_sync_job.failed': 'other',
  'app.app_instance.provision_sync_job.started': 'other',
  'app.app_instance.provision_sync_job.completed': 'other',
  'security.threat.detected': 'other',
  'security.attack.start': 'other',
  'security.request.blocked': 'other',
  'security.breached_credential.detected': 'other',
};

describe('templates', () => {
  it('keeps every type the table names, and nothing else, templated', () => {
    expect([...TEMPLATED_EVENT_TYPES].sort()).toEqual(Object.keys(KINDS).sort());
  });

  it.each(Object.entries(KINDS))('%s is kind %s, as before it had a template', (type, kind) => {
    expect(activityKindOf(type)).toBe(kind);
  });

  it.each(Object.keys(KINDS))(
    '%s states a sentence and an attempt from every viewpoint',
    (type) => {
      for (const viewpoint of VIEWPOINTS) {
        const stated = stateEvent(event(type), viewpoint);
        expect(stated.raw).toBe(false);
        expect(sentenceText(stated.sentence)).toMatch(/^[A-Z]/);
        expect(stated.attempt).toBeDefined();
        expect(sentenceText(stated.attempt ?? [])).toMatch(/^[A-Z]/);
      }
    },
  );

  it('never puts the actor or a hedge in a sentence', () => {
    for (const type of Object.keys(KINDS)) {
      for (const viewpoint of VIEWPOINTS) {
        const stated = stateEvent(event(type), viewpoint);
        const text = sentenceText([...stated.sentence, ...(stated.attempt ?? [])]);
        expect(text).not.toContain('Marcus');
        expect(text).not.toMatch(/likely|probably|approximately/i);
      }
    }
  });

  it('uses "attempted to" only where the event type is an attempt', () => {
    for (const type of Object.keys(KINDS)) {
      const text = sentenceText(stateEvent(event(type), 'actor').sentence);
      if (/attempted to/i.test(text)) expect(type).toBe('user.mfa.attempt_bypass');
    }
  });

  it('states the new sentences from each viewpoint', () => {
    const say = (type: string, viewpoint: ActivityViewpoint, over: Partial<SystemLogEvent> = {}) =>
      sentenceText(stateEvent(event(type, over), viewpoint).sentence);
    expect(say('user.account.privilege.grant', 'actor')).toBe(
      'Granted an admin role to Priya Natarajan',
    );
    expect(say('user.account.privilege.grant', 'user')).toBe('Granted an admin role');
    expect(say('user.account.privilege.revoke', 'actor')).toBe(
      'Revoked an admin role from Priya Natarajan',
    );
    expect(say('group.privilege.grant', 'group')).toBe('Granted an admin role');
    expect(say('group.privilege.revoke', 'actor')).toBe(
      'Revoked an admin role from group Finance – AP',
    );
    expect(say('user.mfa.attempt_bypass', 'user')).toBe('Attempted to bypass MFA');
    expect(say('application.policy.sign_on.deny_access', 'user')).toBe('Refused access to Slack');
    expect(say('application.user_membership.provision', 'actor')).toBe(
      'Provisioned Priya Natarajan to Slack',
    );
    expect(say('application.user_membership.deprovision', 'app')).toBe(
      'Deprovisioned Priya Natarajan',
    );
    expect(say('zone.update', 'actor')).toBe('Changed a network zone');
    expect(say('system.api_token.create', 'actor')).toBe('Created an API token');
    expect(say('user.account.expire_password', 'user')).toBe('Password expired');
    expect(say('policy.rule.add', 'actor')).toBe('Added a policy rule');
  });

  it('names the granted role from debugData when Okta gave one', () => {
    const over = { debugContext: { debugData: { privilegeGranted: 'Group administrator' } } };
    const text = sentenceText(
      stateEvent(event('user.account.privilege.grant', over), 'user').sentence,
    );
    expect(text).toBe('Granted Group administrator');
    const blank = { debugContext: { debugData: { privilegeGranted: '  ' } } };
    expect(
      sentenceText(stateEvent(event('user.account.privilege.grant', blank), 'user').sentence),
    ).toBe('Granted an admin role');
  });

  it('states an attempt in the present participle, per viewpoint', () => {
    const attempt = (type: string, viewpoint: ActivityViewpoint) =>
      sentenceText(stateEvent(event(type), viewpoint).attempt ?? []);
    expect(attempt('group.user_membership.add', 'actor')).toBe(
      'Adding Priya Natarajan to Finance – AP',
    );
    expect(attempt('group.user_membership.add', 'user')).toBe('Adding to Finance – AP');
    expect(attempt('group.user_membership.add', 'group')).toBe('Adding Priya Natarajan');
    expect(attempt('user.session.start', 'user')).toBe('Signing in');
  });

  it('keeps the profile attributes on the sentence and not on the attempt', () => {
    const over = { debugContext: { debugData: { changedAttributes: 'department, title' } } };
    const stated = stateEvent(event('user.account.update_profile', over), 'user');
    expect(sentenceText(stated.sentence)).toBe('Profile updated: department, title');
    expect(sentenceText(stated.attempt ?? [])).toBe('Updating the profile');
  });
});

describe('the raw-type fallback', () => {
  it('states Okta displayMessage for an untemplated type and marks it raw', () => {
    const stated = stateEvent(event('user.something.unheard_of'), 'actor');
    expect(stated).toEqual({ sentence: ['Okta wording'], raw: true });
  });

  it('falls back to the type when there is no displayMessage', () => {
    const stated = stateEvent(event('user.something.unheard_of', { displayMessage: '' }), 'user');
    expect(stated.sentence).toEqual(['user.something.unheard_of']);
    expect(stated.raw).toBe(true);
    expect(stated.attempt).toBeUndefined();
  });
});

describe('kindEventTypes', () => {
  it('lists every kind except other as prefixes and exact types, and covers its templates', () => {
    for (const kind of ACTIVITY_KINDS) {
      const covers = kindEventTypes(kind);
      if (kind === 'other') {
        expect(covers).toBeNull();
        continue;
      }
      expect(covers).not.toBeNull();
      for (const [type, of] of Object.entries(KINDS)) {
        if (of !== kind) continue;
        const listed =
          covers?.exact.includes(type) || covers?.prefixes.some((p) => type.startsWith(p));
        expect(listed, type).toBe(true);
      }
    }
  });

  it('adds no exact type beyond the ones that had no family before', () => {
    expect(kindEventTypes('membership')?.exact).toEqual([]);
    expect(kindEventTypes('access')?.exact).toEqual([]);
    expect(kindEventTypes('policies')?.exact).toEqual([]);
    expect(kindEventTypes('signin')?.exact).toEqual([]);
    expect(kindEventTypes('factors')?.exact).toEqual([]);
    expect(kindEventTypes('account')?.exact).toEqual([]);
  });
});

describe('countSentence', () => {
  const sample = (type: string, viewpoint: ActivityViewpoint) => {
    const stated = stateEvent(event(type), viewpoint);
    return {
      eventType: type,
      sentence: stated.sentence,
      attempt: stated.attempt,
      event: event(type),
    };
  };
  const count = (
    type: string,
    n: number,
    outcome: 'refused' | 'landed',
    viewpoint: ActivityViewpoint,
  ) => sentenceText(countSentence(sample(type, viewpoint), n, outcome, viewpoint));

  it('counts landed memberships from each viewpoint', () => {
    expect(count('group.user_membership.add', 4, 'landed', 'group')).toBe('4 people added');
    expect(count('group.user_membership.add', 1, 'landed', 'group')).toBe('1 person added');
    expect(count('group.user_membership.add', 3, 'landed', 'user')).toBe('Added to 3 groups');
    expect(count('group.user_membership.remove', 3, 'landed', 'user')).toBe(
      'Removed from 3 groups',
    );
    expect(count('group.user_membership.add', 2, 'landed', 'actor')).toBe(
      'Added 2 people to Finance – AP',
    );
  });

  it('counts landed assignments from each viewpoint', () => {
    expect(count('application.user_membership.add', 14, 'landed', 'app')).toBe(
      'Assigned to 14 people',
    );
    expect(count('application.user_membership.remove', 2, 'landed', 'user')).toBe(
      'Unassigned from 2 apps',
    );
    expect(count('application.user_membership.add', 2, 'landed', 'actor')).toBe(
      'Assigned Slack to 2 people',
    );
  });

  it('counts refused memberships and assignments', () => {
    expect(count('group.user_membership.add', 2, 'refused', 'group')).toBe(
      'Adding 2 people refused',
    );
    expect(count('group.user_membership.add', 3, 'refused', 'user')).toBe(
      'Adding to 3 groups refused',
    );
    expect(count('application.user_membership.add', 2, 'refused', 'app')).toBe(
      'Assigning to 2 people refused',
    );
  });

  it('falls back to the sentence and a times mark when no template counts', () => {
    expect(count('user.lifecycle.activate', 5, 'landed', 'user')).toBe('Activated 5 times');
    expect(count('user.session.start', 6, 'refused', 'user')).toBe('Signing in refused 6 times');
    expect(count('user.session.start', 1, 'refused', 'user')).toBe('Signing in refused');
  });

  it('counts people only when each event names a different one', () => {
    const type = 'group.user_membership.add';
    const same = { people: 1, groups: 1, apps: 0 };
    const states = (distinct: { people: number; groups: number; apps: number }) =>
      sentenceText(countSentence(sample(type, 'group'), 3, 'landed', 'group', distinct));
    expect(states(same)).toBe('Priya Natarajan added 3 times');
    expect(states({ people: 3, groups: 1, apps: 0 })).toBe('3 people added');
    expect(sentenceText(countSentence(sample(type, 'group'), 3, 'refused', 'group', same))).toBe(
      'Adding Priya Natarajan refused 3 times',
    );
  });

  it('falls back to the sentence when the sample has no attempt', () => {
    const bare = { eventType: 'x.y', sentence: ['Something'], attempt: null, event: event('x.y') };
    expect(sentenceText(countSentence(bare, 3, 'refused', 'actor'))).toBe(
      'Something refused 3 times',
    );
  });
});
