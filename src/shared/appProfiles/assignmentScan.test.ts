/**
 * @module shared/appProfiles/assignmentScan.test
 * @description The scan's cost input and its per-row reducers.
 */
import { describe, it, expect } from 'vitest';
import {
  ASSIGNMENT_SCAN_PACE_PER_MINUTE,
  assignmentScanCost,
  reduceAppGroup,
  reduceAppUser,
} from './assignmentScan';
import type { ComparableAttribute } from './appUserSchema';

const role: ComparableAttribute = {
  name: 'role',
  title: null,
  valueType: 'string',
  union: false,
  mapping: null,
};
const tags: ComparableAttribute = { ...role, name: 'tags', valueType: 'array' };

describe('assignmentScanCost', () => {
  it('prices each apps walk at one page per 200, at least one, paced at 40 a minute', () => {
    expect(assignmentScanCost({ users: 25_312, groups: 9 })).toEqual({
      userPages: 127,
      groupPages: 1,
      appsRequests: 128,
      pacePerMinute: 40,
    });
    expect(ASSIGNMENT_SCAN_PACE_PER_MINUTE).toBe(40);
  });

  it('still costs a page per walk for an empty collection', () => {
    expect(assignmentScanCost({ users: 0, groups: 0 }).appsRequests).toBe(2);
  });
});

describe('reduceAppUser', () => {
  it('keeps only id, scope and the comparable values, canonicalised', () => {
    const reduced = reduceAppUser(
      {
        id: '00uFAKE1',
        scope: 'USER',
        profile: { role: 'Admin', tags: ['b', 'a'], email: 'user@example.com' },
      },
      [role, tags],
      null,
    );
    expect(reduced?.userId).toBe('00uFAKE1');
    expect(reduced?.scope).toBe('USER');
    expect([...(reduced?.values ?? new Map()).entries()]).toEqual([
      ['role', 'Admin'],
      ['tags', ['a', 'b']],
    ]);
    expect(reduced?.mapping.size).toBe(0);
  });

  it('reads a missing profile as every value absent', () => {
    const reduced = reduceAppUser({ id: '00uFAKE1', scope: 'GROUP' }, [role], null);
    expect(reduced?.values.get('role')).toBeNull();
  });

  it('never reads an inherited value for an attribute named like a prototype member', () => {
    const reduced = reduceAppUser(
      { id: '00uFAKE1', scope: 'USER', profile: {} },
      [{ ...role, name: 'constructor' }],
      null,
    );
    expect(reduced?.values.get('constructor')).toBeNull();
  });

  it('returns null for a scope that is neither USER nor GROUP', () => {
    expect(reduceAppUser({ id: '00uFAKE1' }, [role], null)).toBeNull();
    expect(reduceAppUser({ id: '00uFAKE1', scope: 'OTHER' }, [role], null)).toBeNull();
  });

  it('checks each mapped attribute against the mapping', () => {
    const mapped: ComparableAttribute = {
      ...role,
      mapping: {
        byUserType: new Map([['otyFAKE1', { expression: 'user.title', pushStatus: 'PUSH' }]]),
      },
    };
    const reduced = reduceAppUser(
      { id: '00uFAKE1', scope: 'USER', profile: { role: 'Lead' } },
      [mapped],
      {
        user: {
          id: '00uFAKE1',
          status: 'ACTIVE',
          profile: {
            login: 'user@example.com',
            email: 'user@example.com',
            firstName: 'A',
            lastName: 'B',
            title: 'Lead',
          },
        },
        userTypeId: 'otyFAKE1',
      },
    );
    expect(reduced?.mapping.get('role')).toEqual({ status: 'follows-mapping' });
  });

  const subject = {
    user: {
      id: '00uFAKE1',
      status: 'ACTIVE' as const,
      profile: {
        login: 'ada@example.com',
        email: 'ada@example.com',
        firstName: 'Ada',
        lastName: 'Fake',
        title: 'Lead',
      },
    },
    userTypeId: 'otyFAKE1',
  };

  it('names a direct assignment by login, name and email, and nothing more', () => {
    const reduced = reduceAppUser({ id: '00uFAKE1', scope: 'USER', profile: {} }, [role], subject);
    expect(reduced?.person).toEqual({
      login: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Fake',
      email: 'ada@example.com',
    });
  });

  it('keeps no person for a group-scoped assignment, or when no user was embedded', () => {
    expect(
      reduceAppUser({ id: '00uFAKE1', scope: 'GROUP', profile: {} }, [role], subject)?.person,
    ).toBeNull();
    expect(
      reduceAppUser({ id: '00uFAKE1', scope: 'USER', profile: {} }, [role], null)?.person,
    ).toBeNull();
  });
});

describe('reduceAppGroup', () => {
  it('keeps only the values the group sets, and its priority', () => {
    const reduced = reduceAppGroup(
      { id: '00gFAKE1', priority: 2, profile: { role: 'Admin', tags: null } },
      [role, tags],
    );
    expect(reduced.priority).toBe(2);
    expect([...reduced.values.entries()]).toEqual([['role', 'Admin']]);
  });

  it('reads a missing priority as null, not zero', () => {
    expect(reduceAppGroup({ id: '00gFAKE1' }, [role]).priority).toBeNull();
  });
});
