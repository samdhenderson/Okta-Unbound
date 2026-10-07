/**
 * @module shared/rules/builder/tree/print.oie.test
 * @description Pins how the printer spells dialect-neutral drafts on the
 * Identity Engine `appSignIn` surface. Every printed text is also proved by the
 * printer's own parse-back, so a pass here means it reads back as the draft.
 */

import { describe, expect, it } from 'vitest';
import { stepOffered } from '../sentence/availability';
import { writeCondition } from '../sentence/operatorWriters';
import { writeStep } from '../sentence/steps';
import type { DraftNode } from './draft';
import { printNode } from './print';
import type { AttributeTypeLookup } from './types';

const schema: AttributeTypeLookup = (source, path) =>
  source === 'user' ? ({ department: 'string', roles: 'array' } as const)[path] : undefined;

/** The printed text on `appSignIn`, or the refusal reason. */
function text(draft: DraftNode): string {
  const printed = printNode(draft, 'appSignIn', schema);
  return printed.ok ? printed.text : `refused:${printed.reason}`;
}

const lit = (value: string | number | boolean | null): DraftNode => ({ kind: 'literal', value });
const user = (path: string): DraftNode => ({ kind: 'attribute', source: 'user', path });
const ctx = (source: 'security' | 'device' | 'session', path: string): DraftNode => ({
  kind: 'attribute',
  source,
  path,
});
const call = (callee: string, args: DraftNode[]): DraftNode => ({ kind: 'call', callee, args });
const eq = (left: DraftNode, right: DraftNode): DraftNode => ({
  kind: 'compare',
  operator: 'eq',
  left,
  right,
});

describe('printNode on appSignIn — attributes', () => {
  it('reads a user attribute through profile, a key with spaces as a computed key', () => {
    expect(text(eq(user('department'), lit('Sales')))).toBe('user.profile.department == "Sales"');
    expect(text(eq(user('cost center'), lit('7')))).toBe('user.profile["cost center"] == "7"');
  });

  it('writes a top-level user property as a member', () => {
    expect(text(eq({ kind: 'attribute', source: 'user', internal: 'status' }, lit('ACTIVE')))).toBe(
      'user.status == "ACTIVE"',
    );
  });

  it('writes a context attribute along its dotted path', () => {
    expect(text(eq(ctx('security', 'risk.level'), lit('HIGH')))).toBe(
      'security.risk.level == "HIGH"',
    );
    expect(text(eq(ctx('device', 'profile.managed'), lit(true)))).toBe(
      'device.profile.managed == true',
    );
  });
});

describe('printNode on appSignIn — calls', () => {
  it('writes a function as a method on its first argument', () => {
    expect(text(call('String.substringAfter', [user('department'), lit('-')]))).toBe(
      'user.profile.department.substringAfter("-")',
    );
    expect(text(eq(call('String.len', [user('department')]), lit(3)))).toBe(
      'user.profile.department.length() == 3',
    );
  });

  it('reads contains by its receiver, with the schema the edit holds', () => {
    expect(text(call('String.stringContains', [user('department'), lit('ales')]))).toBe(
      'user.profile.department.contains("ales")',
    );
    expect(text(call('Arrays.contains', [user('roles'), lit('admin')]))).toBe(
      'user.profile.roles.contains("admin")',
    );
    expect(text(call('Arrays.contains', [ctx('security', 'behaviors'), lit('New IP')]))).toBe(
      'security.behaviors.contains("New IP")',
    );
  });

  it('parenthesises a receiver that is not an atom', () => {
    const joined: DraftNode = { kind: 'concat', parts: [user('department'), lit('-x')] };
    expect(text(call('String.toLowerCase', [joined]))).toBe(
      '(user.profile.department + "-x").toLowerCase()',
    );
  });

  it('writes a version comparison as its method', () => {
    expect(
      text(call('Version.greaterThan', [ctx('device', 'profile.osVersion'), lit('14.2.1')])),
    ).toBe('device.profile.osVersion.versionGreaterThan("14.2.1")');
  });

  it('refuses a meaning Identity Engine EL has no method for', () => {
    expect(text(call('Arrays.toCsvString', [user('roles')]))).toBe('refused:no-dialect-spelling');
    expect(text(call('isMemberOfGroupNameContains', [lit('a')]))).toBe(
      'refused:no-dialect-spelling',
    );
  });

  it('refuses a Classic-only callee that is not a catalog name', () => {
    expect(text(call('Groups.startsWith', [lit('a')]))).toBe('refused:bad-callee');
  });
});

describe('printNode on appSignIn — membership', () => {
  it.each([
    [call('isMemberOfGroup', [lit('00gFAKE1')]), 'user.isMemberOf({\'group.id\': "00gFAKE1"})'],
    [
      call('isMemberOfAnyGroup', [lit('00gFAKE1'), lit('00gFAKE2')]),
      'user.isMemberOf({\'group.id\': {"00gFAKE1", "00gFAKE2"}})',
    ],
    [
      call('isMemberOfGroupName', [lit('Sales')]),
      "user.isMemberOf({'group.profile.name': \"Sales\", 'operator': 'EXACT'})",
    ],
    [
      call('isMemberOfAnyGroupName', [lit('Sales'), lit('Ops')]),
      "user.isMemberOf({'group.profile.name': {\"Sales\", \"Ops\"}, 'operator': 'EXACT'})",
    ],
    [
      call('isMemberOfGroupNameStartsWith', [lit('West')]),
      'user.isMemberOf({\'group.profile.name\': "West"})',
    ],
  ])('writes %j as its criteria map', (draft, expected) => {
    expect(text(draft)).toBe(expected);
  });

  it('refuses a single-value meaning given several values', () => {
    expect(text(call('isMemberOfGroup', [lit('00gFAKE1'), lit('00gFAKE2')]))).toBe(
      'refused:no-dialect-spelling',
    );
  });
});

describe('printNode on appSignIn — groups', () => {
  it('parenthesises every mix of && and ||, even where SpEL would not need it', () => {
    const risky = eq(ctx('security', 'risk.level'), lit('HIGH'));
    const managed = eq(ctx('device', 'profile.managed'), lit(true));
    const sales = eq(user('department'), lit('Sales'));
    const all: DraftNode = { kind: 'group', connective: 'all', children: [managed, sales] };
    expect(text({ kind: 'group', connective: 'any', children: [risky, all] })).toBe(
      'security.risk.level == "HIGH" || (device.profile.managed == true && user.profile.department == "Sales")',
    );
  });
});

describe('the oie writers', () => {
  it('write each operator as its Identity Engine spelling', () => {
    const write = (operator: Parameters<typeof writeCondition>[1], right?: DraftNode[]) => {
      const draft = writeCondition('oie', operator, user('department'), right);
      return draft ? text(draft) : 'unwritten';
    };
    expect(write('is', [lit('Sales')])).toBe('user.profile.department == "Sales"');
    expect(write('isSet')).toBe('user.profile.department != null');
    expect(write('contains', [lit('al')])).toBe('user.profile.department.contains("al")');
    expect(write('notContains', [lit('al')])).toBe('!user.profile.department.contains("al")');
    expect(write('oneOf', [lit('Sales'), lit('Ops')])).toBe(
      '{"Sales", "Ops"}.contains(user.profile.department)',
    );
  });

  it('write a step as a method around its subject', () => {
    const draft = writeStep('oie', 'lowerCase', user('department'));
    expect(draft && text(draft)).toBe('user.profile.department.toLowerCase()');
  });

  it('never offers the item step, which Identity Engine EL does not document', () => {
    expect(stepOffered('item', { surface: 'appSignIn' })).toBe(false);
    expect(stepOffered('item', { surface: 'groupRule' })).toBe(true);
    expect(stepOffered('lowerCase', { surface: 'appSignIn' })).toBe(true);
    expect(stepOffered('csv', { surface: 'appSignIn' })).toBe(false);
  });
});
