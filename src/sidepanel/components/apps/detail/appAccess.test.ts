/**
 * Unit tests for the app detail rung's pure Access builder: ordering, fills,
 * every health check (and the cases each must not fire on), absent versus zero,
 * and the priority-conflict winner rules.
 */
import { describe, it, expect } from 'vitest';
import type { GroupRuleStatus, OktaGroupRule } from '../../../../shared/types';
import type { OktaAppGroupAssignment, OktaAppListItem } from '../../../../shared/schemas/okta';
import type { RawOktaGroup } from '../../groups/groupSummary';
import { ACTIVE_DIRECTORY_APP_NAME, buildAppAccess, type AppAccessInput } from './appAccess';

const APP_ID = '0oaFAKEacmecrm';

function group(id: string, name: string, extra: Partial<RawOktaGroup> = {}): RawOktaGroup {
  return { id, type: 'OKTA_GROUP', profile: { name }, ...extra };
}

function withCount(g: RawOktaGroup, usersCount: number): RawOktaGroup {
  return { ...g, _embedded: { stats: { usersCount } } };
}

function rule(
  id: string,
  groupIds: string[],
  status: GroupRuleStatus = 'ACTIVE',
  expression = 'user.department == "Sales"',
): OktaGroupRule {
  return {
    id,
    name: `Rule ${id}`,
    status,
    type: 'group_rule',
    created: '2026-01-01T00:00:00.000Z',
    lastUpdated: '2026-01-01T00:00:00.000Z',
    conditions: { expression: { value: expression, type: 'urn:okta:expression:1.0' } },
    actions: { assignUserToGroups: { groupIds } },
  };
}

function assignment(
  id: string,
  priority?: number,
  profile?: Record<string, unknown>,
): OktaAppGroupAssignment {
  return { id, ...(priority === undefined ? {} : { priority }), ...(profile ? { profile } : {}) };
}

function app(id: string, label: string, name = 'acme_custom'): OktaAppListItem {
  return { id, label, name } as OktaAppListItem;
}

function input(
  over: Partial<AppAccessInput> & Pick<AppAccessInput, 'assignments'>,
): AppAccessInput {
  return {
    appId: APP_ID,
    groupsById: new Map(),
    rules: [],
    appsById: new Map(),
    ...over,
  };
}

function groupsMap(...groups: RawOktaGroup[]): Map<string, RawOktaGroup> {
  return new Map(groups.map((g) => [g.id, g]));
}

describe('buildAppAccess — ordering and rank', () => {
  it('orders by reported priority, lowest first, and ranks from 1', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gB', 5), assignment('00gA', 0), assignment('00gC', 2)],
        groupsById: groupsMap(
          group('00gA', 'Alpha'),
          group('00gB', 'Bravo'),
          group('00gC', 'Charlie'),
        ),
      }),
    );
    expect(model.groups.map((g) => [g.groupId, g.priority, g.rank])).toEqual([
      ['00gA', 0, 1],
      ['00gC', 2, 2],
      ['00gB', 5, 3],
    ]);
  });

  it('puts groups without a reported priority last, by name, with no rank', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gZ'), assignment('00gY'), assignment('00gX', 1)],
        groupsById: groupsMap(
          group('00gZ', 'Apple'),
          group('00gY', 'Zebra'),
          group('00gX', 'Mango'),
        ),
      }),
    );
    expect(model.groups.map((g) => [g.groupId, g.rank])).toEqual([
      ['00gX', 1],
      ['00gZ', null],
      ['00gY', null],
    ]);
  });

  it('gives tied priorities one rank, ordering them by name, then by id', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00g2', 1), assignment('00g1', 1), assignment('00g3', 1)],
        groupsById: groupsMap(
          group('00g1', 'Same'),
          group('00g2', 'Same'),
          group('00g3', 'Earlier'),
        ),
      }),
    );
    expect(model.groups.map((g) => g.groupId)).toEqual(['00g3', '00g1', '00g2']);
    expect(model.groups.map((g) => g.rank)).toEqual([1, 1, 1]);
  });

  it('draws a group listed twice once, keeping the first assignment', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 3), assignment('00gA', 0)],
        groupsById: groupsMap(group('00gA', 'Alpha')),
      }),
    );
    expect(model.groups).toHaveLength(1);
    expect(model.groups[0].priority).toBe(3);
  });

  it('keeps a group missing from the snapshot, with no name or type', () => {
    const model = buildAppAccess(input({ assignments: [assignment('00gGONE', 0)] }));
    expect(model.groups[0]).toMatchObject({
      groupId: '00gGONE',
      name: null,
      type: null,
      memberCount: null,
      fill: { kind: 'unknown' },
    });
    expect(model.tally.unknown).toBe(1);
  });

  it('falls back to the group id when the group has no name', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap({ id: '00gA', type: 'OKTA_GROUP' }),
      }),
    );
    expect(model.groups[0].name).toBe('00gA');
  });
});

describe('buildAppAccess — fills', () => {
  it('names the rules that target a group', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap(group('00gA', 'Sales')),
        rules: [rule('0prR1', ['00gA']), rule('0prR2', ['00gOTHER'])],
      }),
    );
    expect(model.groups[0].fill).toEqual({
      kind: 'rules',
      rules: [
        {
          id: '0prR1',
          name: 'Rule 0prR1',
          status: 'ACTIVE',
          expression: 'user.department == "Sales"',
        },
      ],
    });
  });

  it('lists a rule once even when it names the group twice', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap(group('00gA', 'Sales')),
        rules: [rule('0prR1', ['00gA', '00gA'])],
      }),
    );
    expect(model.groups[0].fill).toMatchObject({ kind: 'rules', rules: [{ id: '0prR1' }] });
    expect((model.groups[0].fill as { rules: unknown[] }).rules).toHaveLength(1);
  });

  it('reads an Okta group no rule targets as filled directly', () => {
    const model = buildAppAccess(
      input({ assignments: [assignment('00gA', 0)], groupsById: groupsMap(group('00gA', 'Ops')) }),
    );
    expect(model.groups[0].fill).toEqual({ kind: 'direct' });
    expect(model.tally.direct).toBe(1);
  });

  it('reads the built-in group as built-in, even when a rule names it', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gEVERY', 0)],
        groupsById: groupsMap(group('00gEVERY', 'Everyone', { type: 'BUILT_IN' })),
        rules: [rule('0prR1', ['00gEVERY'])],
      }),
    );
    expect(model.groups[0].fill).toEqual({ kind: 'built-in' });
  });

  it('reads an app group sourced from Active Directory as directory, by type key', () => {
    const ad = app('0oaFAKEad', 'corp.example.com', ACTIVE_DIRECTORY_APP_NAME);
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gAD', 0)],
        groupsById: groupsMap(
          group('00gAD', 'Engineers', { type: 'APP_GROUP', source: { id: ad.id } }),
        ),
        appsById: new Map([[ad.id, ad]]),
      }),
    );
    expect(model.groups[0].fill).toEqual({
      kind: 'directory',
      appId: '0oaFAKEad',
      appLabel: 'corp.example.com',
    });
    expect(model.findings).toEqual([]);
  });

  it('does not read an app labelled "Active Directory" as a directory', () => {
    const lookalike = app('0oaFAKElook', 'Active Directory', 'acme_custom');
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gL', 0)],
        groupsById: groupsMap(
          group('00gL', 'Lookalike', { type: 'APP_GROUP', source: { id: lookalike.id } }),
        ),
        appsById: new Map([[lookalike.id, lookalike]]),
      }),
    );
    expect(model.groups[0].fill.kind).toBe('app');
  });

  it('reads an app group sourced from this app as its own', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gOWN', 0)],
        groupsById: groupsMap(
          group('00gOWN', 'Own', { type: 'APP_GROUP', source: { id: APP_ID } }),
        ),
      }),
    );
    expect(model.groups[0].fill).toEqual({ kind: 'own-app' });
    expect(model.findings).toEqual([]);
  });

  it('finds the source app from the apps link when source is absent', () => {
    const hr = app('0oaFAKEhr', 'Acme HR');
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gH', 0)],
        groupsById: groupsMap(
          group('00gH', 'HR feed', {
            type: 'APP_GROUP',
            _links: { apps: { href: 'https://example.okta.com/api/v1/apps/0oaFAKEhr' } },
          }),
        ),
        appsById: new Map([[hr.id, hr]]),
      }),
    );
    expect(model.groups[0].fill).toEqual({ kind: 'app', appId: '0oaFAKEhr', appLabel: 'Acme HR' });
  });

  it('leaves the source app unnamed when the snapshot does not hold it', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gH', 0)],
        groupsById: groupsMap(
          group('00gH', 'HR feed', { type: 'APP_GROUP', source: { id: '0oaFAKEx' } }),
        ),
      }),
    );
    expect(model.groups[0].fill).toEqual({ kind: 'app', appId: '0oaFAKEx', appLabel: null });
  });

  it('tallies every fill and counts distinct rules', () => {
    const hr = app('0oaFAKEhr', 'Acme HR');
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00g1', 0),
          assignment('00g2', 1),
          assignment('00g3', 2),
          assignment('00g4', 3),
          assignment('00g5', 4),
          assignment('00g6', 5),
        ],
        groupsById: groupsMap(
          group('00g1', 'One'),
          group('00g2', 'Two'),
          group('00g3', 'Three'),
          group('00g4', 'Four', { type: 'APP_GROUP', source: { id: hr.id } }),
          group('00g5', 'Everyone', { type: 'BUILT_IN' }),
        ),
        rules: [rule('0prA', ['00g1', '00g2']), rule('0prB', ['00g2'])],
        appsById: new Map([[hr.id, hr]]),
      }),
    );
    expect(model.tally).toEqual({
      ruleGroups: 2,
      rules: 2,
      direct: 1,
      directory: 0,
      app: 1,
      ownApp: 0,
      builtIn: 1,
      unknown: 1,
    });
  });
});

describe('buildAppAccess — empty-group check', () => {
  it('fires on a known zero', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap(withCount(group('00gA', 'Contractors'), 0)),
      }),
    );
    expect(model.groups[0].memberCount).toBe(0);
    expect(model.findings).toContainEqual({
      code: 'empty-group',
      groupId: '00gA',
      groupName: 'Contractors',
    });
  });

  it('does not fire on an unread count — absent is not zero', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap(group('00gA', 'Contractors')),
      }),
    );
    expect(model.groups[0].memberCount).toBeNull();
    expect(model.findings.filter((f) => f.code === 'empty-group')).toEqual([]);
  });

  it('does not fire on a group with members', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap(withCount(group('00gA', 'Sales'), 12)),
      }),
    );
    expect(model.groups[0].memberCount).toBe(12);
    expect(model.findings).toEqual([]);
  });
});

describe('buildAppAccess — rules-not-active check', () => {
  it.each<GroupRuleStatus>(['INACTIVE', 'INVALID'])('fires when the only rule is %s', (status) => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap(group('00gA', 'Sales')),
        rules: [rule('0prR1', ['00gA'], status)],
      }),
    );
    expect(model.findings).toEqual([
      {
        code: 'rules-not-active',
        groupId: '00gA',
        groupName: 'Sales',
        rules: [{ id: '0prR1', name: 'Rule 0prR1', status }],
      },
    ]);
  });

  it('fires when every rule is inactive or invalid, naming them all', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap(group('00gA', 'Sales')),
        rules: [rule('0prR1', ['00gA'], 'INACTIVE'), rule('0prR2', ['00gA'], 'INVALID')],
      }),
    );
    expect(model.findings).toHaveLength(1);
    expect(model.findings[0]).toMatchObject({
      code: 'rules-not-active',
      rules: [{ id: '0prR1' }, { id: '0prR2' }],
    });
  });

  it('does not fire while one targeting rule is active', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap(group('00gA', 'Sales')),
        rules: [rule('0prR1', ['00gA'], 'INACTIVE'), rule('0prR2', ['00gA'], 'ACTIVE')],
      }),
    );
    expect(model.findings).toEqual([]);
  });

  it('does not fire on a group no rule targets', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 0)],
        groupsById: groupsMap(group('00gA', 'Sales')),
        rules: [rule('0prR1', ['00gOTHER'], 'INACTIVE')],
      }),
    );
    expect(model.findings).toEqual([]);
  });
});

describe('buildAppAccess — filled-by-app check', () => {
  it('fires on a group another app fills, naming the app', () => {
    const hr = app('0oaFAKEhr', 'Acme HR');
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gH', 0)],
        groupsById: groupsMap(
          group('00gH', 'HR feed', { type: 'APP_GROUP', source: { id: hr.id } }),
        ),
        appsById: new Map([[hr.id, hr]]),
      }),
    );
    expect(model.findings).toEqual([
      {
        code: 'filled-by-app',
        groupId: '00gH',
        groupName: 'HR feed',
        appId: '0oaFAKEhr',
        appLabel: 'Acme HR',
      },
    ]);
  });

  it('does not fire on a directory group, this app’s own group, or a group not in the snapshot', () => {
    const ad = app('0oaFAKEad', 'corp.example.com', ACTIVE_DIRECTORY_APP_NAME);
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gAD', 0), assignment('00gOWN', 1), assignment('00gGONE', 2)],
        groupsById: groupsMap(
          group('00gAD', 'AD', { type: 'APP_GROUP', source: { id: ad.id } }),
          group('00gOWN', 'Own', { type: 'APP_GROUP', source: { id: APP_ID } }),
        ),
        appsById: new Map([[ad.id, ad]]),
      }),
    );
    expect(model.findings.filter((f) => f.code === 'filled-by-app')).toEqual([]);
  });
});

describe('buildAppAccess — individual-assignment check', () => {
  const base = {
    assignments: [assignment('00gA', 0), assignment('00gB', 1)],
    groupsById: groupsMap(group('00gA', 'Alpha'), group('00gB', 'Bravo')),
  };

  it('is pending before the people are counted, and claims nothing', () => {
    const model = buildAppAccess(input(base));
    expect(model.individualCheck).toBe('pending');
    expect(model.findings).toEqual([]);
  });

  it('fires once counted with a positive count, stating both counts', () => {
    const model = buildAppAccess(input({ ...base, individualCount: 7 }));
    expect(model.individualCheck).toBe('ran');
    expect(model.findings).toEqual([
      { code: 'individual-alongside-groups', individualCount: 7, groupCount: 2 },
    ]);
  });

  it('ran and passed on a counted zero', () => {
    const model = buildAppAccess(input({ ...base, individualCount: 0 }));
    expect(model.individualCheck).toBe('ran');
    expect(model.findings).toEqual([]);
  });

  it('does not apply with no group assigned, whatever the count', () => {
    const model = buildAppAccess(input({ assignments: [], individualCount: 40 }));
    expect(model.individualCheck).toBe('not-applicable');
    expect(model.findings).toEqual([]);
    expect(model.groups).toEqual([]);
  });
});

describe('buildAppAccess — attribute-priority check', () => {
  const groups = groupsMap(
    group('00gA', 'Alpha'),
    group('00gB', 'Bravo'),
    group('00gC', 'Charlie'),
  );

  it('names the highest-priority group as the winner', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gB', 4, { role: 'viewer' }),
          assignment('00gA', 1, { role: 'admin' }),
        ],
        groupsById: groups,
      }),
    );
    expect(model.findings).toEqual([
      {
        code: 'attribute-priority',
        attribute: 'role',
        setters: [
          { groupId: '00gA', groupName: 'Alpha', value: 'admin', rank: 1 },
          { groupId: '00gB', groupName: 'Bravo', value: 'viewer', rank: 2 },
        ],
        winnerGroupId: '00gA',
      },
    ]);
  });

  it('names no winner when a setter has no reported priority', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gA', 1, { role: 'admin' }),
          assignment('00gB', undefined, { role: 'viewer' }),
        ],
        groupsById: groups,
      }),
    );
    expect(model.findings).toHaveLength(1);
    expect(model.findings[0]).toMatchObject({ code: 'attribute-priority', winnerGroupId: null });
    // The unranked setter sorts after the ranked one.
    expect(
      (model.findings[0] as { setters: Array<{ groupId: string }> }).setters.map((s) => s.groupId),
    ).toEqual(['00gA', '00gB']);
  });

  it('names no winner when the highest priority is tied', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gB', 1, { role: 'viewer' }),
          assignment('00gA', 1, { role: 'admin' }),
          assignment('00gC', 2, { role: 'guest' }),
        ],
        groupsById: groups,
      }),
    );
    expect(model.findings).toHaveLength(1);
    expect(model.findings[0]).toMatchObject({ code: 'attribute-priority', winnerGroupId: null });
  });

  it('names a winner below a tie, when the tie is not at the top', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gA', 0, { role: 'admin' }),
          assignment('00gB', 1, { role: 'viewer' }),
          assignment('00gC', 1, { role: 'guest' }),
        ],
        groupsById: groups,
      }),
    );
    expect(model.findings[0]).toMatchObject({ winnerGroupId: '00gA' });
    expect(model.groups.map((g) => g.rank)).toEqual([1, 2, 2]);
  });

  it('does not fire when every group sets the same value', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gA', 1, { role: 'admin', region: 'EU' }),
          assignment('00gB', 2, { role: 'admin', region: 'EU' }),
        ],
        groupsById: groups,
      }),
    );
    expect(model.findings).toEqual([]);
  });

  it('compares structured values by content, not identity', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gA', 1, { limits: { seats: 2 } }),
          assignment('00gB', 2, { limits: { seats: 2 } }),
        ],
        groupsById: groups,
      }),
    );
    expect(model.findings).toEqual([]);
  });

  it('distinguishes a number from the same digits as a string', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 1, { level: 2 }), assignment('00gB', 2, { level: '2' })],
        groupsById: groups,
      }),
    );
    expect(model.findings).toHaveLength(1);
  });

  it('skips an array attribute, which Okta may combine rather than rank', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gA', 1, { roles: ['admin'] }),
          assignment('00gB', 2, { roles: ['viewer'] }),
        ],
        groupsById: groups,
      }),
    );
    expect(model.findings).toEqual([]);
  });

  it('ignores null values — a null is not set', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gA', 1, { role: 'admin' }),
          assignment('00gB', 2, { role: null }),
        ],
        groupsById: groups,
      }),
    );
    expect(model.findings).toEqual([]);
    expect(model.groups[1].attributes).toEqual([]);
  });

  it('does not fire on an attribute only one group sets', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gA', 1, { role: 'admin' }),
          assignment('00gB', 2, { region: 'EU' }),
        ],
        groupsById: groups,
      }),
    );
    expect(model.findings).toEqual([]);
  });

  it('reports each contested attribute once, in name order, across three setters', () => {
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gC', 3, { zone: 'c', role: 'admin' }),
          assignment('00gA', 1, { zone: 'a', role: 'admin' }),
          assignment('00gB', 2, { zone: 'b', role: 'viewer' }),
        ],
        groupsById: groups,
      }),
    );
    expect(
      model.findings.map((f) => (f.code === 'attribute-priority' ? f.attribute : f.code)),
    ).toEqual(['role', 'zone']);
    const zone = model.findings[1] as { setters: unknown[]; winnerGroupId: string };
    expect(zone.setters).toHaveLength(3);
    expect(zone.winnerGroupId).toBe('00gA');
  });

  it('reads attributes in key order', () => {
    const model = buildAppAccess(
      input({
        assignments: [assignment('00gA', 1, { zeta: 'z', alpha: 'a' })],
        groupsById: groups,
      }),
    );
    expect(model.groups[0].attributes).toEqual([
      { key: 'alpha', value: 'a' },
      { key: 'zeta', value: 'z' },
    ]);
  });
});

describe('buildAppAccess — finding order', () => {
  it('emits findings in check order: empty, rules, app, individual, attributes', () => {
    const hr = app('0oaFAKEhr', 'Acme HR');
    const model = buildAppAccess(
      input({
        assignments: [
          assignment('00gATTR', 0, { role: 'admin' }),
          assignment('00gAPP', 1, { role: 'viewer' }),
          assignment('00gRULE', 2),
          assignment('00gEMPTY', 3),
        ],
        groupsById: groupsMap(
          group('00gATTR', 'Attr'),
          group('00gAPP', 'App', { type: 'APP_GROUP', source: { id: hr.id } }),
          group('00gRULE', 'Rule'),
          withCount(group('00gEMPTY', 'Empty'), 0),
        ),
        rules: [rule('0prR1', ['00gRULE'], 'INACTIVE')],
        appsById: new Map([[hr.id, hr]]),
        individualCount: 3,
      }),
    );
    expect(model.findings.map((f) => f.code)).toEqual([
      'empty-group',
      'rules-not-active',
      'filled-by-app',
      'individual-alongside-groups',
      'attribute-priority',
    ]);
  });
});
