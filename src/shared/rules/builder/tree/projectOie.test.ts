/**
 * @module shared/rules/builder/tree/projectOie.test
 * @description Pins how the `appSignIn` surface reads Identity Engine EL: each
 * spelling lands on the dialect-neutral node Classic text of the same meaning
 * produces, and every shape it does not state exactly is an island with a reason.
 */

import { describe, expect, it } from 'vitest';
import { projectAlone, shapeOf } from '../../../../test/factories/treeShape';
import type { AttributeTypeLookup, TreeNode } from './types';

const oie = (text: string, schema?: AttributeTypeLookup): TreeNode =>
  projectAlone(text, 'appSignIn', schema);

/** The island reason a text projects to, or the node kind when it is not an island. */
const verdict = (text: string, schema?: AttributeTypeLookup): string => {
  const node = oie(text, schema);
  return node.kind === 'island' ? `island:${node.reason}` : node.kind;
};

const schema: AttributeTypeLookup = (source, path) =>
  source === 'user' ? ({ department: 'string', roles: 'array' } as const)[path] : undefined;

describe('appSignIn attribute reads', () => {
  it('reads user.profile.<attr> as the user attribute', () => {
    expect(shapeOf(oie('user.profile.department', schema))).toEqual({
      kind: 'attribute',
      source: 'user',
      path: 'department',
      type: 'string',
    });
  });

  it('keeps a computed profile key computed', () => {
    expect(shapeOf(oie('user.profile["cost center"]'))).toMatchObject({
      path: 'cost center',
      computed: true,
    });
  });

  it('reads a top-level user property as a member-form internal property', () => {
    expect(shapeOf(oie('user.status'))).toEqual({
      kind: 'attribute',
      source: 'user',
      internal: 'status',
      type: 'unknown',
    });
  });

  it('reads context attributes along their dotted path, typed from the reference', () => {
    expect(shapeOf(oie('security.risk.level'))).toEqual({
      kind: 'attribute',
      source: 'security',
      path: 'risk.level',
      type: 'string',
    });
    expect(oie('device.profile.managed').type).toBe('boolean');
    expect(oie('session.amr').type).toBe('array');
    expect(shapeOf(oie('device.provider.zta.overall'))).toMatchObject({
      path: 'provider.zta.overall',
      type: 'unknown',
    });
  });

  it.each([
    ['a classic attribute spelling', 'user.department', 'island:unsupported-member'],
    ['a profile path one level too deep', 'user.profile.a.b', 'island:unsupported-member'],
    ['an unlisted context path', 'security.risk.score', 'island:unknown-context-attribute'],
    ['a source the surface does not offer', 'appuser.email', 'island:outside-sources'],
    ['safe navigation', 'user?.profile.department', 'island:safe-navigation'],
  ])('withholds %s', (_label, text, expected) => {
    expect(verdict(text)).toBe(expected);
  });
});

describe('appSignIn method calls', () => {
  it('reads a method as the catalog call with its receiver first', () => {
    expect(shapeOf(oie("user.profile.department.substringAfter('-')", schema))).toMatchObject({
      kind: 'call',
      name: 'String.substringAfter',
      callee: 'String.substringAfter',
      form: 'method',
      args: [
        { kind: 'attribute', path: 'department' },
        { kind: 'literal', value: '-' },
      ],
    });
  });

  it('reads contains by its receiver type', () => {
    expect(oie("user.profile.department.contains('x')", schema)).toMatchObject({
      name: 'String.stringContains',
    });
    expect(oie("security.behaviors.contains('New IP')")).toMatchObject({
      name: 'Arrays.contains',
    });
    expect(oie("{'a', 'b'}.contains(user.profile.department)", schema)).toMatchObject({
      name: 'Arrays.contains',
    });
    expect(verdict("user.profile.unknownAttr.contains('x')")).toBe('island:receiver-type-unknown');
  });

  it('reads a chain of methods inside-out', () => {
    expect(
      shapeOf(oie("user.profile.department.toLowerCase().contains('eng')", schema)),
    ).toMatchObject({
      name: 'String.stringContains',
      args: [{ kind: 'call', name: 'String.toLowerCase', form: 'method' }, { value: 'eng' }],
    });
  });

  it('reads a version comparison as its own test', () => {
    expect(oie("device.profile.osVersion.versionGreaterThan('14.2.1')")).toMatchObject({
      name: 'Version.greaterThan',
      role: 'test',
    });
  });

  it('reads, and marks refused, a method the reference does not list', () => {
    expect(oie("user.profile.department.startsWith('A')", schema)).toMatchObject({
      name: 'String.startsWith',
      refused: 'not-in-oie-reference',
    });
  });

  it.each([
    ['a Classic function spelling', 'String.toLowerCase(user.profile.department)'],
    ['a Classic membership spelling', 'isMemberOfGroup("00gFAKE1")'],
    ['an unknown method', 'user.profile.department.reverse()'],
    ['getLinkedObject', 'user.getLinkedObject("manager")'],
  ])('withholds %s as an unknown function', (_label, text) => {
    expect(verdict(text, schema)).toBe('island:unknown-function');
  });
});

describe('appSignIn membership criteria', () => {
  it.each([
    ["{'group.id': '00gFAKE1'}", 'isMemberOfGroup', ['00gFAKE1']],
    ["{'group.id': {'00gFAKE1', '00gFAKE2'}}", 'isMemberOfAnyGroup', ['00gFAKE1', '00gFAKE2']],
    ["{'group.profile.name': 'Sales', 'operator': 'EXACT'}", 'isMemberOfGroupName', ['Sales']],
    [
      "{'group.profile.name': {'Sales', 'Ops'}, operator: 'EXACT'}",
      'isMemberOfAnyGroupName',
      ['Sales', 'Ops'],
    ],
    ["{'group.profile.name': 'West'}", 'isMemberOfGroupNameStartsWith', ['West']],
    [
      "{'group.profile.name': 'West', 'operator': 'STARTS_WITH'}",
      'isMemberOfGroupNameStartsWith',
      ['West'],
    ],
  ])('reads user.isMemberOf(%s) as %s', (criteria, name, values) => {
    const node = oie(`user.isMemberOf(${criteria})`);
    expect(node).toMatchObject({ kind: 'call', name, form: 'criteria', role: 'test' });
    expect(
      node.kind === 'call' && node.args.map((arg) => arg.kind === 'literal' && arg.value),
    ).toEqual(values);
  });

  it('never reads a name with no operator as an exact match', () => {
    expect(oie("user.isMemberOf({'group.profile.name': 'Sales'})")).toMatchObject({
      name: 'isMemberOfGroupNameStartsWith',
    });
  });

  it.each([
    ['two criteria keys', "{'group.id': '00gFAKE1', 'group.type': 'APP_GROUP'}"],
    ['a pattern-like starts-with name', "{'group.profile.name': 'Engineering.*'}"],
    ['an operator on a key other than the name', "{'group.id': '00gFAKE1', 'operator': 'EXACT'}"],
    ['an unknown key', "{'group.owner': 'x'}"],
    ['no criteria', ''],
    ['an unknown operator', "{'group.profile.name': 'A', 'operator': 'CONTAINS'}"],
    ['a non-literal value', "{'group.id': user.profile.groupId}"],
  ])('withholds %s', (_label, criteria) => {
    expect(verdict(`user.isMemberOf(${criteria})`)).toBe('island:membership-criteria');
  });
});

describe('classic surfaces are unchanged', () => {
  it('still island Identity Engine spellings on a group rule', () => {
    expect(projectAlone('user.profile.department').kind).toBe('island');
    expect(projectAlone('user.profile.department.toLowerCase()').kind).toBe('island');
    expect(projectAlone('security.risk.level').kind).toBe('island');
  });
});

describe('appSignIn criteria beyond one Classic meaning', () => {
  it.each([
    [
      'several criteria',
      "user.isMemberOf({'group.id': {'00gFAKE1', '00gFAKE2'}}, {'group.type': 'APP_GROUP'})",
      [
        { key: 'group.id', list: true, count: 2 },
        { key: 'group.type', list: false, count: 1 },
      ],
    ],
    [
      'a source id and a name list',
      "user.isMemberOf({'group.source.id': '0oaFAKE1'}, {'group.profile.name': {'Engineering Users'}})",
      [
        { key: 'group.source.id', list: false, count: 1 },
        { key: 'group.profile.name', list: true, count: 1 },
      ],
    ],
    [
      'a group type',
      "user.isMemberOf({'group.type': 'OKTA_GROUP'})",
      [{ key: 'group.type', list: false, count: 1 }],
    ],
    [
      'several name prefixes',
      "user.isMemberOf({'group.profile.name': {'A', 'B'}})",
      [{ key: 'group.profile.name', list: true, count: 2 }],
    ],
    [
      'an explicit starts-with with a type',
      "user.isMemberOf({'group.type': {'OKTA_GROUP'}}, {'group.profile.name': 'Sales', 'operator': 'STARTS_WITH'})",
      [
        { key: 'group.type', list: true, count: 1 },
        { key: 'group.profile.name', operator: 'STARTS_WITH', list: false, count: 1 },
      ],
    ],
  ])('reads %s as isMemberOfCriteria with its criteria as written', (_label, text, criteria) => {
    expect(oie(text)).toMatchObject({
      kind: 'call',
      name: 'isMemberOfCriteria',
      form: 'criteria',
      role: 'test',
      refused: 'read-only-shape',
      criteria,
    });
  });

  it('reads getGroups as a list of groups, so size and isEmpty read on it', () => {
    expect(oie("user.getGroups({'group.type': 'OKTA_GROUP'})")).toMatchObject({
      name: 'getGroupsCriteria',
      type: 'array',
      criteria: [{ key: 'group.type', list: false, count: 1 }],
    });
    expect(oie("user.getGroups({'group.profile.name': 'Admins'}).size() > 0")).toMatchObject({
      kind: 'compare',
      left: { kind: 'call', name: 'Arrays.size', args: [{ name: 'getGroupsCriteria' }] },
    });
  });
});

describe('appSignIn reads what Okta documents and refuses what SpEL lacks', () => {
  it('reads the date-time tests on the user’s time properties', () => {
    expect(oie('user.created.withinDays(7)')).toMatchObject({
      kind: 'call',
      name: 'Within.days',
      form: 'method',
      role: 'test',
      args: [
        { kind: 'attribute', internal: 'created' },
        { kind: 'literal', value: 7 },
      ],
    });
    expect(oie('user.lastLogin.withinHours(12)')).toMatchObject({ name: 'Within.hours' });
  });

  it.each([
    ["security.risk.level === 'HIGH'", 'island:not-spel'],
    ["security.risk.level !== 'LOW'", 'island:not-spel'],
    ["['a', 'b'].contains(security.risk.level)", 'island:not-spel'],
    ['user.profile?.department', 'island:safe-navigation'],
    ['user.profile.department?.toLowerCase()', 'island:safe-navigation'],
  ])('keeps %s as written: %s', (text, expected) => {
    expect(verdict(text)).toBe(expected);
  });

  it('reads a trailing semicolon as unparseable, which SpEL has no use for', () => {
    expect(verdict("security.risk.level == 'HIGH';")).toBe('island:unparseable');
  });
});

describe('appSignIn second-pass review (S1, S2)', () => {
  it.each([
    "'abc'.withinDays(1)",
    'security.behaviors.withinDays(1)',
    'user.profile.department.withinDays(7)',
    'user.status.withinDays(7)',
  ])('reads within* only on a user time property, not %s', (text) => {
    expect(verdict(text, schema)).toBe('island:unknown-function');
  });

  it('reads a starts-with name holding a dot or a parenthesis as the literal prefix', () => {
    for (const name of ['Dept.Finance', 'Sales (EMEA)']) {
      expect(oie(`user.isMemberOf({'group.profile.name': '${name}'})`)).toMatchObject({
        name: 'isMemberOfGroupNameStartsWith',
      });
    }
    expect(verdict("user.isMemberOf({'group.profile.name': 'Engineering.*'})")).toBe(
      'island:membership-criteria',
    );
  });
});
