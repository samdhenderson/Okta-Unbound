/**
 * Unit tests for the Activity engine: scope filters and id guards, actor
 * attribution and its precedence, point-of-view sentences, and the folds into
 * stories and days.
 */
import { describe, it, expect } from 'vitest';
import { systemLogEventSchema, type SystemLogEvent } from '../../shared/schemas/okta';
import { activityFilter, isSafeScope } from './activityScope';
import { attributeActor, actorGroupOf, WORKFLOWS_RAW_USER_AGENT } from './actorAttribution';
import { activityKindOf, sentenceText, stateEvent } from './activitySentences';
import { countBy, groupByDay, toActivityItems, type ActivityEntry } from './activityItems';
import { toChangeEntries } from './digest/changes';
import { foldHeadline } from './digest/foldHeadline';

const USER = { id: '00uFAKEpriya', type: 'User', displayName: 'Priya Natarajan' };
const GROUP = { id: '00gFAKEfinap', type: 'UserGroup', displayName: 'Finance – AP' };
const APP = { id: '0oaFAKEnetsuite', type: 'AppInstance', displayName: 'NetSuite' };
const ADMIN = { id: '00uFAKEmarcus', type: 'User', displayName: 'Marcus Lee' };

function event(over: Partial<SystemLogEvent> & Pick<SystemLogEvent, 'eventType'>): SystemLogEvent {
  return {
    uuid: `uuid-${over.eventType}-${over.published ?? 'x'}`,
    published: '2026-12-02T15:00:00.000Z',
    actor: ADMIN,
    ...over,
  } as SystemLogEvent;
}

describe('activityFilter', () => {
  it('builds one allowlisted filter per scope', () => {
    expect(activityFilter({ by: 'app', id: '0oaFAKE1' })).toBe(
      'target.id eq "0oaFAKE1" and (eventType sw "application." or eventType sw "group.application_assignment.")',
    );
    expect(activityFilter({ by: 'group', id: '00gFAKE1' })).toBe('target.id eq "00gFAKE1"');
    expect(activityFilter({ by: 'actor', id: '00uFAKE1' })).toBe('actor.id eq "00uFAKE1"');
    expect(activityFilter({ by: 'user-about', id: '00uFAKE1' })).toContain(
      'eventType sw "group.user_membership."',
    );
    expect(activityFilter({ by: 'user-signins', id: '00uFAKE1' })).toBe(
      'actor.id eq "00uFAKE1" and (eventType sw "user.session." or eventType sw "user.authentication." or eventType eq "user.account.lock")',
    );
    expect(activityFilter({ by: 'transaction', id: 'Y3FAKE-tx_9.q' })).toBe(
      'transaction.id eq "Y3FAKE-tx_9.q"',
    );
    expect(activityFilter({ by: 'session', id: 'idxFAKE1' })).toBe(
      'authenticationContext.externalSessionId eq "idxFAKE1"',
    );
  });

  it('refuses an id that could break out of the filter string', () => {
    expect(activityFilter({ by: 'group', id: '00g" or target.id pr' })).toBeNull();
    expect(activityFilter({ by: 'transaction', id: 'tx" or 1' })).toBeNull();
    expect(isSafeScope({ by: 'user-about', id: '00u-FAKE' })).toBe(false);
  });
});

describe('attributeActor', () => {
  it('attributes Workflows by its documented user agent, ahead of the person it names', () => {
    const result = attributeActor(
      event({
        eventType: 'group.user_membership.remove',
        client: { userAgent: { rawUserAgent: WORKFLOWS_RAW_USER_AGENT } },
      }),
    );
    expect(result.actorClass).toBe('workflows');
    expect(result.evidence).toEqual({ code: 'workflows-user-agent', rawUserAgent: 'Azuqua' });
    expect(result.actor.name).toBe('Marcus Lee');
  });

  it('attributes a group rule only with the rule id, and falls back to Okta without it', () => {
    const system = { id: '0oaFAKEsys', type: 'SystemPrincipal', displayName: 'Okta System' };
    expect(
      attributeActor(
        event({
          eventType: 'group.user_membership.add',
          actor: system,
          debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKErule' } },
        }),
      ).evidence,
    ).toEqual({ code: 'triggered-by-group-rule', ruleId: '0prFAKErule' });
    expect(
      attributeActor(event({ eventType: 'group.user_membership.add', actor: system })).actorClass,
    ).toBe('okta-system');
    expect(
      attributeActor(
        event({
          eventType: 'group.user_membership.add',
          actor: system,
          debugContext: { debugData: { triggeredByGroupRuleId: 'bad id"' } },
        }),
      ).actorClass,
    ).toBe('okta-system');
  });

  it('attributes an API token by its id', () => {
    expect(
      attributeActor(
        event({
          eventType: 'group.user_membership.add',
          transaction: { id: 'tx1', detail: { requestApiTokenId: '00TFAKEtoken' } },
        }),
      ).evidence,
    ).toEqual({ code: 'api-token-id', tokenId: '00TFAKEtoken' });
  });

  it('ranks a recorded request id above every other signal', () => {
    const result = attributeActor(
      event({
        eventType: 'group.user_membership.add',
        transaction: { id: 'txMine', detail: { requestApiTokenId: '00TFAKEtoken' } },
        client: { userAgent: { rawUserAgent: WORKFLOWS_RAW_USER_AGENT } },
      }),
      { recordedRequestIds: new Set(['txMine']) },
    );
    expect(result.actorClass).toBe('this-extension');
  });

  it('tells a person from the subject acting on themself', () => {
    const own = event({ eventType: 'user.account.reset_password', actor: USER });
    expect(attributeActor(own, { subjectId: USER.id }).actorClass).toBe('self');
    expect(attributeActor(own).actorClass).toBe('person');
  });

  it('names the actor by display name, then alternateId, then not at all', () => {
    expect(attributeActor(event({ eventType: 'x.y' })).actor.name).toBe('Marcus Lee');
    expect(
      attributeActor(
        event({
          eventType: 'x.y',
          actor: { id: '00uFAKE2', type: 'User', alternateId: 'admin@example.com' },
        }),
      ).actor.name,
    ).toBe('admin@example.com');
    expect(attributeActor(event({ eventType: 'x.y', actor: null })).actor).toEqual({
      id: null,
      type: null,
      name: null,
    });
  });

  it('leaves an unmapped actor type unclassified, naming the raw type', () => {
    const result = attributeActor(
      event({ eventType: 'x.y', actor: { id: '0oaFAKE', type: 'PublicClientApp' } }),
    );
    expect(result.evidence).toEqual({ code: 'actor-type-unmapped', actorType: 'PublicClientApp' });
    expect(actorGroupOf(result.actorClass)).toBeNull();
  });
});

describe('stateEvent', () => {
  const add = event({ eventType: 'group.user_membership.add', target: [USER, GROUP] });

  it('leaves the subject out of its own sentence', () => {
    expect(sentenceText(stateEvent(add, 'user').sentence)).toBe('Added to Finance – AP');
    expect(sentenceText(stateEvent(add, 'group').sentence)).toBe('Priya Natarajan added');
    expect(sentenceText(stateEvent(add, 'actor').sentence)).toBe(
      'Added Priya Natarajan to Finance – AP',
    );
  });

  it('names the group on an app page and the app on a group page', () => {
    const assigned = event({
      eventType: 'group.application_assignment.remove',
      target: [APP, GROUP],
    });
    expect(sentenceText(stateEvent(assigned, 'app').sentence)).toBe(
      'Unassigned group Finance – AP',
    );
    expect(sentenceText(stateEvent(assigned, 'group').sentence)).toBe('Unassigned from NetSuite');
  });

  it('picks targets by type, not position, and returns them as references', () => {
    const swapped = event({ eventType: 'group.user_membership.add', target: [GROUP, USER] });
    expect(stateEvent(swapped, 'user').sentence).toEqual([
      'Added to ',
      { type: 'group', id: GROUP.id, name: 'Finance – AP' },
    ]);
  });

  it('says when the event does not name an entity', () => {
    const bare = event({ eventType: 'application.user_membership.add', target: [] });
    expect(sentenceText(stateEvent(bare, 'app').sentence)).toBe(
      'Assigned to a person the event does not name',
    );
  });

  it('falls back to the display message, then the type, and marks it raw', () => {
    expect(
      stateEvent(
        event({ eventType: 'workflows.user.flow.save', displayMessage: 'Save flow' }),
        'user',
      ),
    ).toEqual({ sentence: ['Save flow'], raw: true });
    expect(stateEvent(event({ eventType: 'workflows.user.flow.save' }), 'user').sentence).toEqual([
      'workflows.user.flow.save',
    ]);
  });

  it('names the app a user signed in to', () => {
    const sso = event({ eventType: 'user.authentication.sso', actor: USER, target: [APP] });
    expect(sentenceText(stateEvent(sso, 'user').sentence)).toBe('Opened NetSuite');
  });

  it("names an OIDC app by its label, not Okta's catalog type", () => {
    const oidc = { ...APP, alternateId: 'Kandji Passport', displayName: 'OpenID Connect Client' };
    const sso = event({ eventType: 'user.authentication.sso', actor: USER, target: [oidc] });
    expect(sentenceText(stateEvent(sso, 'user').sentence)).toBe('Opened Kandji Passport');
  });
});

describe('activityKindOf', () => {
  it.each([
    ['group.user_membership.add', 'membership'],
    ['group.user_membership.rule.trigger', 'membership'],
    ['application.user_membership.add', 'access'],
    ['group.application_assignment.add', 'access'],
    ['application.lifecycle.activate', 'lifecycle'],
    ['application.lifecycle.update', 'settings'],
    ['application.policy.sign_on.update', 'settings'],
    ['application.provision.user.push', 'other'],
    ['user.lifecycle.deactivate', 'lifecycle'],
    ['user.mfa.factor.activate', 'factors'],
    ['user.authentication.sso', 'signin'],
    ['group.rule.activate', 'rules'],
    ['policy.rule.update', 'policies'],
    ['workflows.user.flow.save', 'other'],
  ])('%s is %s', (eventType, kind) => {
    expect(activityKindOf(eventType)).toBe(kind);
  });
});

describe('schema', () => {
  it('degrades malformed context fields without dropping the event', () => {
    const parsed = systemLogEventSchema.parse({
      uuid: 'u1',
      published: '2026-12-02T15:00:00.000Z',
      eventType: 'user.session.start',
      client: { ipAddress: 42, userAgent: 'not an object' },
      transaction: { id: 'tx1', detail: null },
      debugContext: { debugData: { triggeredByGroupRuleId: 7, other: 'kept' } },
    });
    expect(parsed.client?.ipAddress).toBeUndefined();
    expect(parsed.client?.userAgent).toBeUndefined();
    expect(parsed.transaction?.id).toBe('tx1');
    expect(parsed.debugContext?.debugData?.triggeredByGroupRuleId).toBeUndefined();
  });
});

describe('toActivityItems and toChangeEntries', () => {
  const at = (seconds: number) => new Date(Date.UTC(2026, 11, 2, 15, 0, seconds)).toISOString();
  const ruleAdd = (uuid: string, seconds: number, name: string) =>
    event({
      uuid,
      published: at(seconds),
      eventType: 'group.user_membership.add',
      actor: { id: '0oaFAKEsys', type: 'SystemPrincipal' },
      outcome: { result: 'SUCCESS' },
      debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKErule' } },
      target: [{ id: `00u${uuid}`, type: 'User', displayName: name }, GROUP],
    });

  it('keeps order and states only a non-success outcome, with its reason', () => {
    const items = toActivityItems(
      [
        event({ uuid: 'a', eventType: 'user.session.start', outcome: { result: 'SUCCESS' } }),
        event({
          uuid: 'b',
          eventType: 'user.session.start',
          outcome: { result: 'FAILURE', reason: 'INVALID_CREDENTIALS' },
        }),
      ],
      { viewpoint: 'user' },
    );
    expect(items.map((item) => [item.id, item.outcome, item.outcomeReason])).toEqual([
      ['a', null, null],
      ['b', 'FAILURE', 'INVALID_CREDENTIALS'],
    ]);
  });

  it("folds one rule's adds on one day, however far apart, and keeps another day apart", () => {
    const nextDay = (uuid: string, name: string) =>
      event({
        ...ruleAdd(uuid, 0, name),
        published: new Date(Date.UTC(2026, 11, 4, 15, 0, 0)).toISOString(),
      });
    const items = toActivityItems(
      [
        nextDay('5', 'Mia Lund'),
        ruleAdd('1', 300, 'Jordan Wu'),
        ruleAdd('2', 250, 'Aisha Bello'),
        ruleAdd('3', 200, 'Tomás Reyes'),
        // 200 seconds older than the last: no longer a reason to split.
        ruleAdd('4', 0, 'Owen Price'),
      ],
      { viewpoint: 'group', subjectId: GROUP.id },
    );
    const entries = toChangeEntries(items);
    expect(entries.map((entry) => entry.type)).toEqual(['event', 'story']);
    const story = entries[1] as Extract<ActivityEntry, { type: 'story' }>;
    expect(story.basis).toBe('rule');
    expect(sentenceText(foldHeadline(story, 'group').sentence)).toBe('4 people added');
  });

  it('folds two events of one request, whoever made them', () => {
    const items = toActivityItems(
      [
        event({
          uuid: 'r1',
          eventType: 'group.user_membership.add',
          transaction: { id: 'tx1' },
          target: [USER, GROUP],
        }),
        event({
          uuid: 'r2',
          eventType: 'application.user_membership.add',
          transaction: { id: 'tx1' },
          target: [USER, APP],
        }),
        event({ uuid: 'r3', eventType: 'user.account.lock', transaction: { id: 'tx2' } }),
      ],
      { viewpoint: 'user', subjectId: USER.id },
    );
    const entries = toChangeEntries(items);
    expect(entries.map((entry) => entry.type)).toEqual(['story', 'event']);
    const story = entries[0] as Extract<ActivityEntry, { type: 'story' }>;
    expect(story.basis).toBe('request');
    expect(sentenceText(foldHeadline(story, 'user').sentence)).toBe('2 changes in one request');
  });

  it('keeps an unparseable date as its own day rather than dropping it', () => {
    const items = toActivityItems(
      [event({ uuid: 'x', eventType: 'user.account.lock', published: 'garbled' })],
      {
        viewpoint: 'user',
      },
    );
    expect(groupByDay(toChangeEntries(items)).map((day) => day.key)).toEqual(['garbled']);
  });

  it('groups entries by local day and counts by any key', () => {
    const local = (d: number, h: number) => new Date(2026, 10, d, h).toISOString();
    const items = toActivityItems(
      [
        event({ uuid: '1', eventType: 'user.account.lock', published: local(4, 18) }),
        event({ uuid: '2', eventType: 'user.session.start', published: local(4, 1) }),
        event({ uuid: '3', eventType: 'user.account.lock', published: local(2, 23) }),
      ],
      { viewpoint: 'user' },
    );
    expect(groupByDay(toChangeEntries(items)).map((day) => [day.key, day.entries.length])).toEqual([
      ['2026-11-04', 2],
      ['2026-11-02', 1],
    ]);
    expect(countBy(items, (item) => item.kind)).toEqual({ account: 2, signin: 1 });
  });
});

describe('toActivityItems outcome class, tier and time', () => {
  const one = (over: Partial<SystemLogEvent> & Pick<SystemLogEvent, 'eventType'>) =>
    toActivityItems([event(over)], { viewpoint: 'user' })[0];

  it('classes the outcome and keeps the raw non-success string', () => {
    expect(one({ eventType: 'user.session.start', outcome: { result: 'DENY' } })).toMatchObject({
      outcomeClass: 'refused',
      outcome: 'DENY',
    });
    expect(one({ eventType: 'user.session.start', outcome: { result: 'SUCCESS' } })).toMatchObject({
      outcomeClass: 'landed',
      outcome: null,
    });
    expect(one({ eventType: 'user.session.start', outcome: { result: 'SKIPPED' } })).toMatchObject({
      outcomeClass: 'other',
      outcome: 'SKIPPED',
    });
    expect(one({ eventType: 'user.session.start' }).outcomeClass).toBeNull();
  });

  it('ranks a refused tier-3 event first and keeps its type rank', () => {
    const item = one({ eventType: 'policy.evaluate_sign_on', outcome: { result: 'DENY' } });
    expect([item.tier, item.typeTier]).toEqual([1, 3]);
    const landed = one({ eventType: 'policy.evaluate_sign_on', outcome: { result: 'ALLOW' } });
    expect([landed.tier, landed.typeTier]).toEqual([3, 3]);
  });

  it('ranks a password reset by whether the person did it to themself', () => {
    const own = one({
      eventType: 'user.account.reset_password',
      actor: USER,
      target: [USER],
    });
    const byAdmin = one({
      eventType: 'user.account.reset_password',
      actor: ADMIN,
      target: [USER],
    });
    expect([own.tier, byAdmin.tier]).toEqual([2, 1]);
  });

  it("ranks Okta's own profile update third", () => {
    const sync = one({
      eventType: 'user.account.update_profile',
      actor: { id: '0oaFAKEsys', type: 'SystemPrincipal' },
      target: [USER],
    });
    expect(sync.tier).toBe(3);
  });

  it('parses the time once, and leaves it null when it does not parse', () => {
    expect(one({ eventType: 'user.session.start' }).at).toBe(
      Date.parse('2026-12-02T15:00:00.000Z'),
    );
    expect(one({ eventType: 'user.session.start', published: 'garbled' }).at).toBeNull();
  });

  it('carries the template attempt phrase, and null for an untemplated type', () => {
    expect(one({ eventType: 'something.never.seen' }).attempt).toBeNull();
    expect(one({ eventType: 'user.session.start' }).attempt).toEqual(
      expect.arrayContaining([expect.any(String)]),
    );
  });
});
