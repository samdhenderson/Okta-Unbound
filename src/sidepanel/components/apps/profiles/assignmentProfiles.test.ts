/**
 * @module sidepanel/components/apps/profiles/assignmentProfiles.test
 * @description The assignment-profile analysis: group resolution (priority,
 * union, unset, missing priority), the self-check that withholds every
 * alignment verdict, and the per-direct-user outcomes.
 */
import { describe, it, expect } from 'vitest';
import {
  analyzeAssignmentProfiles,
  countOutcomes,
  fitsByGroup,
  resolveGroupProfile,
  type DirectUserOutcome,
} from './assignmentProfiles';
import {
  appGroup,
  assignment,
  attribute,
  mappedAttribute,
  scanData,
} from '@/test/factories/appProfiles';

const role = attribute('role');
const region = attribute('region');
const licenses = attribute('licenses', { valueType: 'array', union: true });
const seats = attribute('seats', { valueType: 'array' });

const G1 = '00gFAKE0000000000001';
const G2 = '00gFAKE0000000000002';
const G3 = '00gFAKE0000000000003';

const byId = (...groups: ReturnType<typeof appGroup>[]) =>
  new Map(groups.map((group) => [group.groupId, group]));

function assertedOutcomes(result: ReturnType<typeof analyzeAssignmentProfiles>) {
  if (result.alignment.kind !== 'asserted') {
    throw new Error(`alignment withheld: ${JSON.stringify(result.alignment.reason)}`);
  }
  return result.alignment.outcomes;
}

describe('resolveGroupProfile', () => {
  it('takes, per attribute, the value from the highest-priority (lowest number) setter', () => {
    const resolved = resolveGroupProfile(
      [G1, G2],
      byId(appGroup(G1, 1, { role: 'User', region: 'EU' }), appGroup(G2, 0, { role: 'Admin' })),
      [role, region],
    );
    expect(resolved.get('role')).toEqual({ kind: 'set', value: 'Admin' });
    // G2 sets no region, so the lower-priority G1's value applies.
    expect(resolved.get('region')).toEqual({ kind: 'set', value: 'EU' });
  });

  it('unions an array set to combine values across groups, as a set', () => {
    const resolved = resolveGroupProfile(
      [G1, G2],
      byId(
        appGroup(G1, 0, { licenses: ['E3', 'Visio'] }),
        appGroup(G2, 1, { licenses: ['E3', 'Teams'] }),
      ),
      [licenses],
    );
    expect(resolved.get('licenses')).toEqual({ kind: 'set', value: ['E3', 'Teams', 'Visio'] });
  });

  it('takes the top group whole for an array not set to combine', () => {
    const resolved = resolveGroupProfile(
      [G1, G2],
      byId(appGroup(G1, 1, { seats: ['A'] }), appGroup(G2, 0, { seats: ['B', 'C'] })),
      [seats],
    );
    expect(resolved.get('seats')).toEqual({ kind: 'set', value: ['B', 'C'] });
  });

  it('is unset when no group in the set sets the attribute', () => {
    const resolved = resolveGroupProfile([G1], byId(appGroup(G1, 0, {})), [role]);
    expect(resolved.get('role')).toEqual({ kind: 'unset' });
  });

  it('cannot order disagreeing setters without a priority, or with a tie', () => {
    expect(
      resolveGroupProfile(
        [G1, G2],
        byId(appGroup(G1, null, { role: 'A' }), appGroup(G2, 0, { role: 'B' })),
        [role],
      ).get('role'),
    ).toEqual({ kind: 'priority-unknown' });
    expect(
      resolveGroupProfile(
        [G1, G2],
        byId(appGroup(G1, 3, { role: 'A' }), appGroup(G2, 3, { role: 'B' })),
        [role],
      ).get('role'),
    ).toEqual({ kind: 'priority-unknown' });
  });

  it('needs no priority when every setter agrees', () => {
    expect(
      resolveGroupProfile(
        [G1, G2],
        byId(appGroup(G1, null, { role: 'A' }), appGroup(G2, null, { role: 'A' })),
        [role],
      ).get('role'),
    ).toEqual({ kind: 'set', value: 'A' });
  });
});

describe('analyzeAssignmentProfiles — the self-check', () => {
  it('withholds every alignment verdict, with the count, when the model disagrees with Okta', () => {
    const result = analyzeAssignmentProfiles(
      scanData({
        attributes: [role],
        appGroups: [appGroup(G1, 0, { role: 'Admin' })],
        memberships: { [G1]: ['00uFAKEg1', '00uFAKEg2', '00uFAKEg3'] },
        assignments: [
          assignment('00uFAKEg1', 'GROUP', { role: 'Admin' }),
          assignment('00uFAKEg2', 'GROUP', { role: 'User' }),
          assignment('00uFAKEg3', 'GROUP', { role: 'User' }),
          assignment('00uFAKEd1', 'USER', { role: 'Admin' }),
        ],
      }),
    );
    expect(result.selfCheck).toEqual({ checked: 1, disagreements: 2 });
    expect(result.alignment).toEqual({
      kind: 'withheld',
      reason: { code: 'self-check-disagreed', disagreements: 2 },
    });
    // Clusters are read, not modelled: they still stand.
    expect(result.clusters).toHaveLength(1);
  });

  it('counts a group-assigned user no assigned group contains as a disagreement', () => {
    const result = analyzeAssignmentProfiles(
      scanData({
        attributes: [role],
        appGroups: [appGroup(G1, 0, { role: 'Admin' })],
        memberships: { [G1]: ['00uFAKEg1'] },
        assignments: [
          assignment('00uFAKEg1', 'GROUP', { role: 'Admin' }),
          assignment('00uFAKEg2', 'GROUP', { role: 'Admin' }),
        ],
      }),
    );
    expect(result.selfCheck.disagreements).toBe(1);
    expect(result.alignment.kind).toBe('withheld');
  });

  it('withholds when groups are assigned but no group-assigned user can check the model', () => {
    const result = analyzeAssignmentProfiles(
      scanData({
        attributes: [role],
        appGroups: [appGroup(G1, 0, { role: 'Admin' })],
        memberships: { [G1]: ['00uFAKEd1'] },
        assignments: [assignment('00uFAKEd1', 'USER', { role: 'Admin' })],
      }),
    );
    expect(result.alignment).toEqual({ kind: 'withheld', reason: { code: 'no-group-evidence' } });
  });

  it('asserts no-fit for every direct user of an app with no group assignments at all', () => {
    const result = analyzeAssignmentProfiles(
      scanData({
        attributes: [role],
        assignments: [assignment('00uFAKEd1', 'USER', { role: 'A' })],
      }),
    );
    expect(assertedOutcomes(result).get('00uFAKEd1')).toEqual({ kind: 'no-fit' });
  });
});

describe('analyzeAssignmentProfiles — outcomes', () => {
  /** An app whose groups are checked by one agreeing group-assigned member each. */
  function analyze(
    directs: ReturnType<typeof assignment>[],
    directMemberships: Record<string, string[]> = {},
    attributes = [role, region],
  ) {
    const groups = [
      appGroup(G1, 0, { role: 'Admin', region: 'EU' }),
      appGroup(G2, 1, { role: 'User', region: 'US' }),
      appGroup(G3, 2, { role: 'User' }),
    ];
    const memberships: Record<string, string[]> = {
      [G1]: ['00uFAKEg1', ...(directMemberships[G1] ?? [])],
      [G2]: ['00uFAKEg2', ...(directMemberships[G2] ?? [])],
      [G3]: ['00uFAKEg3', ...(directMemberships[G3] ?? [])],
    };
    return analyzeAssignmentProfiles(
      scanData({
        attributes,
        appGroups: groups,
        memberships,
        assignments: [
          assignment('00uFAKEg1', 'GROUP', { role: 'Admin', region: 'EU' }),
          assignment('00uFAKEg2', 'GROUP', { role: 'User', region: 'US' }),
          assignment('00uFAKEg3', 'GROUP', { role: 'User' }),
          ...directs,
        ],
      }),
      {
        groupTypes: new Map([
          [G1, 'OKTA_GROUP'],
          [G2, 'APP_GROUP'],
        ]),
      },
    );
  }

  it('is redundant when the groups a direct user is already in resolve to exactly their profile', () => {
    const result = analyze([assignment('00uFAKEd1', 'USER', { role: 'Admin', region: 'EU' })], {
      [G1]: ['00uFAKEd1'],
    });
    expect(result.selfCheck).toEqual({ checked: 3, disagreements: 0 });
    expect(assertedOutcomes(result).get('00uFAKEd1')).toEqual({
      kind: 'redundant',
      groupIds: [G1],
    });
  });

  it('is one group away when joining one assigned group resolves to exactly it, naming its type', () => {
    const outcomes = assertedOutcomes(
      analyze([assignment('00uFAKEd1', 'USER', { role: 'User', region: 'US' })]),
    );
    expect(outcomes.get('00uFAKEd1')).toEqual({
      kind: 'one-group-away',
      fits: [{ groupId: G2, groupType: 'APP_GROUP' }],
    });
  });

  it('resolves the joined set together with the groups the user already holds', () => {
    // In G3 (role User, no region); adding G1 (higher priority) gives Admin/EU.
    const outcomes = assertedOutcomes(
      analyze([assignment('00uFAKEd1', 'USER', { role: 'Admin', region: 'EU' })], {
        [G3]: ['00uFAKEd1'],
      }),
    );
    expect(outcomes.get('00uFAKEd1')).toEqual({
      kind: 'one-group-away',
      fits: [{ groupId: G1, groupType: 'OKTA_GROUP' }],
    });
  });

  it('is near when the closest group differs on one attribute, carrying both values', () => {
    const outcome = assertedOutcomes(
      analyze([assignment('00uFAKEd1', 'USER', { role: 'Admin', region: 'US' })]),
    ).get('00uFAKEd1');
    expect(outcome).toEqual({
      kind: 'near',
      matches: [
        {
          groupId: G1,
          groupType: 'OKTA_GROUP',
          diff: {
            attribute: 'region',
            userValue: 'US',
            groupValue: { kind: 'value', value: 'EU' },
          },
        },
        {
          groupId: G2,
          groupType: 'APP_GROUP',
          diff: {
            attribute: 'role',
            userValue: 'Admin',
            groupValue: { kind: 'value', value: 'User' },
          },
        },
      ],
    });
  });

  it('reports a near match against the groups a user already holds as groupId null', () => {
    const outcome = assertedOutcomes(
      analyze([assignment('00uFAKEd1', 'USER', { role: 'User', region: 'APAC' })], {
        [G2]: ['00uFAKEd1'],
      }),
    ).get('00uFAKEd1') as Extract<DirectUserOutcome, { kind: 'near' }>;
    expect(outcome.kind).toBe('near');
    expect(outcome.matches[0]).toEqual({
      groupId: null,
      groupType: null,
      diff: { attribute: 'region', userValue: 'APAC', groupValue: { kind: 'value', value: 'US' } },
    });
  });

  it('is no-fit when nothing comes within one attribute', () => {
    expect(
      assertedOutcomes(
        analyze([assignment('00uFAKEd1', 'USER', { role: 'Guest', region: 'APAC' })]),
      ).get('00uFAKEd1'),
    ).toEqual({ kind: 'no-fit' });
  });

  it('compares an unset group attribute against absent: an empty string is not absent', () => {
    const outcomes = assertedOutcomes(
      analyze([
        assignment('00uFAKEd1', 'USER', { role: 'User' }),
        assignment('00uFAKEd2', 'USER', { role: 'User', region: '' }),
      ]),
    );
    expect(outcomes.get('00uFAKEd1')).toEqual({
      kind: 'one-group-away',
      fits: [{ groupId: G3, groupType: null }],
    });
    expect(outcomes.get('00uFAKEd2')?.kind).not.toBe('one-group-away');
  });

  it('summarises fits per group and outcomes per kind', () => {
    const result = analyze([
      assignment('00uFAKEd1', 'USER', { role: 'User', region: 'US' }),
      assignment('00uFAKEd2', 'USER', { role: 'User', region: 'US' }),
      assignment('00uFAKEd3', 'USER', { role: 'Guest', region: 'APAC' }),
    ]);
    const outcomes = assertedOutcomes(result);
    expect(fitsByGroup(outcomes)).toEqual(new Map([[G2, ['00uFAKEd1', '00uFAKEd2']]]));
    expect(countOutcomes(outcomes)).toEqual({
      redundant: 0,
      'one-group-away': 2,
      near: 0,
      'no-fit': 1,
      withheld: 0,
    });
    expect(result.directCount).toBe(3);
    expect(result.groupScopedCount).toBe(3);
  });
});

describe('analyzeAssignmentProfiles — mapped attributes', () => {
  const dept = mappedAttribute('dept', 'user.department');
  const follows = { status: 'follows-mapping' } as const;
  const differs = { status: 'differs-from-mapping', pushStatus: 'PUSH' } as const;

  function analyze(directs: ReturnType<typeof assignment>[], groupSetsDept = false) {
    return analyzeAssignmentProfiles(
      scanData({
        attributes: [role, dept],
        appGroups: [appGroup(G1, 0, { role: 'Admin', ...(groupSetsDept ? { dept: 'Ops' } : {}) })],
        memberships: { [G1]: ['00uFAKEg1'] },
        assignments: [
          assignment(
            '00uFAKEg1',
            'GROUP',
            { role: 'Admin', dept: groupSetsDept ? 'Ops' : 'Sales' },
            { dept: groupSetsDept ? differs : follows },
          ),
          ...directs,
        ],
      }),
    );
  }

  it('matches a group that leaves the attribute to the mapping only when the value follows it', () => {
    const outcomes = assertedOutcomes(
      analyze([
        assignment('00uFAKEd1', 'USER', { role: 'Admin', dept: 'Eng' }, { dept: follows }),
        assignment('00uFAKEd2', 'USER', { role: 'Admin', dept: 'Eng' }, { dept: differs }),
      ]),
    );
    expect(outcomes.get('00uFAKEd1')?.kind).toBe('one-group-away');
    expect(outcomes.get('00uFAKEd2')).toEqual({
      kind: 'near',
      matches: [
        {
          groupId: G1,
          groupType: null,
          diff: { attribute: 'dept', userValue: 'Eng', groupValue: { kind: 'mapping-default' } },
        },
      ],
    });
  });

  it('compares an overridden value against a group that sets the attribute by value', () => {
    const outcomes = assertedOutcomes(
      analyze(
        [assignment('00uFAKEd1', 'USER', { role: 'Admin', dept: 'Ops' }, { dept: differs })],
        true,
      ),
    );
    expect(outcomes.get('00uFAKEd1')?.kind).toBe('one-group-away');
  });

  it('withholds a user whose deciding mapped value could not be checked, naming the cause', () => {
    const outcomes = assertedOutcomes(
      analyze([
        assignment(
          '00uFAKEd1',
          'USER',
          { role: 'Admin', dept: 'Eng' },
          { dept: { status: 'unchecked', cause: 'okta-profile-not-read' } },
        ),
      ]),
    );
    expect(outcomes.get('00uFAKEd1')).toEqual({
      kind: 'withheld',
      attribute: 'dept',
      cause: 'okta-profile-not-read',
    });
  });

  it('splits each mapped attribute over the direct users: follows / differs / unchecked', () => {
    const result = analyze([
      assignment('00uFAKEd1', 'USER', { dept: 'a' }, { dept: follows }),
      assignment('00uFAKEd2', 'USER', { dept: 'b' }, { dept: differs }),
      assignment('00uFAKEd3', 'USER', { dept: 'c' }, { dept: differs }),
      assignment(
        '00uFAKEd4',
        'USER',
        { dept: null },
        { dept: { status: 'unchecked', cause: 'mapping-yields-null' } },
      ),
    ]);
    expect(result.mappingSplit).toEqual([
      { attribute: 'dept', followsMapping: 1, differsFromMapping: 2, unmapped: 0, unchecked: 1 },
    ]);
  });
});

describe('analyzeAssignmentProfiles — priority and union in outcomes', () => {
  it('withholds a user whose fit turns on two groups Okta sent no priority for', () => {
    const outcomes = assertedOutcomes(
      analyzeAssignmentProfiles(
        scanData({
          attributes: [role],
          appGroups: [appGroup(G1, null, { role: 'Admin' }), appGroup(G2, null, { role: 'User' })],
          memberships: { [G1]: ['00uFAKEg1', '00uFAKEd1'], [G2]: ['00uFAKEg2', '00uFAKEd1'] },
          assignments: [
            assignment('00uFAKEg1', 'GROUP', { role: 'Admin' }),
            assignment('00uFAKEg2', 'GROUP', { role: 'User' }),
            assignment('00uFAKEd1', 'USER', { role: 'Admin' }),
          ],
        }),
      ),
    );
    expect(outcomes.get('00uFAKEd1')).toEqual({
      kind: 'withheld',
      attribute: 'role',
      cause: 'priority-unknown',
    });
  });

  it('fits a combined array only to the union of the groups', () => {
    const outcomes = assertedOutcomes(
      analyzeAssignmentProfiles(
        scanData({
          attributes: [licenses],
          appGroups: [
            appGroup(G1, 0, { licenses: ['E3'] }),
            appGroup(G2, 1, { licenses: ['Visio'] }),
          ],
          memberships: { [G1]: ['00uFAKEg1', '00uFAKEd1'], [G2]: ['00uFAKEg2'] },
          assignments: [
            assignment('00uFAKEg1', 'GROUP', { licenses: ['E3'] }),
            assignment('00uFAKEg2', 'GROUP', { licenses: ['Visio'] }),
            assignment('00uFAKEd1', 'USER', { licenses: ['Visio', 'E3'] }),
          ],
        }),
      ),
    );
    expect(outcomes.get('00uFAKEd1')).toEqual({
      kind: 'one-group-away',
      fits: [{ groupId: G2, groupType: null }],
    });
  });
});
