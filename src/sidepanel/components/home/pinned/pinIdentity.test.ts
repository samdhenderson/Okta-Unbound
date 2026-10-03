/**
 * Tests for how a pin is described: from what was stored until a read arrives,
 * a fact the read did not report omitted rather than zeroed, and a `danger`
 * status lifted to the badge as on the entity's own page.
 */
import { describe, expect, it } from 'vitest';
import type { WorkingSetRef } from '../../../../shared/storage/workingSetStore';
import { pinIdentity } from './pinIdentity';

const pin = (kind: WorkingSetRef['kind'], id: string): WorkingSetRef => ({
  kind,
  id,
  name: 'Stored name',
  lastSeenAt: 1,
});
const GROUP = pin('group', '00gFAKE0000000000001');
const USER = pin('user', '00uFAKE0000000000001');
const RULE = pin('rule', '0prFAKE0000000000001');

const texts = (rows: ReturnType<typeof pinIdentity>['rows']) =>
  rows
    .flat()
    .map((fact) =>
      fact.kind === 'metric'
        ? `${fact.value} ${fact.label}`
        : fact.kind === 'id'
          ? fact.value
          : fact.text,
    );

describe('pinIdentity', () => {
  it('describes an unread pin by its stored name and id alone', () => {
    const identity = pinIdentity(GROUP, null);
    expect(identity.name).toBe('Stored name');
    expect(texts(identity.rows)).toEqual([GROUP.id]);
  });

  it('takes the live name once read, and omits a member count Okta did not report', () => {
    const identity = pinIdentity(GROUP, {
      kind: 'group',
      name: 'Engineering',
      type: 'OKTA_GROUP',
      memberCount: null,
      membershipChanged: null,
    });
    expect(identity.name).toBe('Engineering');
    expect(texts(identity.rows)).toEqual(['Okta group', GROUP.id]);
  });

  it('states a count of zero when Okta reported zero', () => {
    const identity = pinIdentity(GROUP, {
      kind: 'group',
      name: 'Engineering',
      type: null,
      memberCount: 0,
      membershipChanged: null,
    });
    expect(texts(identity.rows)).toContain('0 members');
  });

  it('says a user never signed in only when Okta said so', () => {
    const facts = {
      kind: 'user',
      name: 'Joe Park',
      status: 'ACTIVE',
      department: null,
      textAttributes: {},
    } as const;
    expect(texts(pinIdentity(USER, { ...facts, lastSignIn: { kind: 'never' } }).rows)).toContain(
      'Never signed in',
    );
    expect(texts(pinIdentity(USER, { ...facts, lastSignIn: null }).rows)).not.toContain(
      'Never signed in',
    );
  });

  it('lifts an invalid rule’s status to the badge', () => {
    const identity = pinIdentity(RULE, {
      kind: 'rule',
      name: 'Sales NA',
      status: 'INVALID',
      targetGroupCount: 1,
    });
    expect(identity.badge).toEqual({ text: 'INVALID', variant: 'danger' });
    expect(texts(identity.rows)).toEqual([RULE.id, '1 target group']);
  });
});
