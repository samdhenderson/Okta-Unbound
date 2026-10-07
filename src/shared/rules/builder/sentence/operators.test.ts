/**
 * Tests for the sentence lens's operators: every operator's classic writing
 * reads back as itself, the tolerant reads (subject on the right, `!` around
 * an equality, `!` before a test call), and the shapes that are deliberately
 * not read as an operator.
 */
import { describe, expect, it } from 'vitest';
import { createDoc } from '../document';
import { unwrapImplicit, type DraftNode } from '../tree/draft';
import { printNode } from '../tree/print';
import { projectTree } from '../tree/project';
import { OPERATORS, OPERATORS_BY_TYPE, readCondition } from './operators';
import { writeCondition } from './operatorWriters';
import type { OperatorId } from './types';

const SUBJECT: DraftNode = { kind: 'attribute', source: 'user', path: 'department' };
const VALUE: DraftNode = { kind: 'literal', value: 'Sales' };
const ITEMS: DraftNode[] = [VALUE, { kind: 'literal', value: 'Support' }];

/** The reading of a text's single clause. */
function read(text: string) {
  const reading = readCondition(unwrapImplicit(projectTree(createDoc(text), 'groupRule')));
  if (!reading) return undefined;
  return {
    operator: reading.operator,
    subject: reading.subject.path,
    side: reading.subjectSide,
    via: reading.negatedVia,
  };
}

/** The text an operator writes. */
function written(operator: OperatorId, side: 'left' | 'right' = 'left'): string {
  const right = OPERATORS[operator].takesRight === 'list' ? ITEMS : VALUE;
  const draft = writeCondition('classic', operator, SUBJECT, right, side);
  if (!draft) throw new Error('no classic writer');
  const printed = printNode(draft, 'groupRule');
  if (!printed.ok) throw new Error(printed.reason);
  return printed.text;
}

const ALL = Object.keys(OPERATORS) as OperatorId[];

describe('operators', () => {
  it('lists every operator under at least one type', () => {
    const listed = new Set(Object.values(OPERATORS_BY_TYPE).flat());
    expect(ALL.filter((operator) => !listed.has(operator))).toEqual([]);
  });

  it('writes the handoff’s EL for every operator', () => {
    expect(Object.fromEntries(ALL.map((operator) => [operator, written(operator)]))).toEqual({
      is: 'user.department == "Sales"',
      isNot: 'user.department != "Sales"',
      oneOf: 'Arrays.contains({"Sales", "Support"}, user.department)',
      notOneOf: '!Arrays.contains({"Sales", "Support"}, user.department)',
      contains: 'String.stringContains(user.department, "Sales")',
      notContains: '!String.stringContains(user.department, "Sales")',
      startsWith: 'String.startsWith(user.department, "Sales")',
      notStartsWith: '!String.startsWith(user.department, "Sales")',
      endsWith: 'String.endsWith(user.department, "Sales")',
      notEndsWith: '!String.endsWith(user.department, "Sales")',
      isSet: 'user.department != null',
      isNotSet: 'user.department == null',
      gt: 'user.department > "Sales"',
      gte: 'user.department >= "Sales"',
      lt: 'user.department < "Sales"',
      lte: 'user.department <= "Sales"',
      isTrue: 'user.department == true',
      isFalse: 'user.department == false',
      includes: 'Arrays.contains(user.department, "Sales")',
      notIncludes: '!Arrays.contains(user.department, "Sales")',
      isEmpty: 'Arrays.isEmpty(user.department)',
      isNotEmpty: '!Arrays.isEmpty(user.department)',
    });
  });

  it('reads every operator’s writing back as that operator, subject first', () => {
    for (const operator of ALL) {
      expect(read(written(operator)), operator).toMatchObject({ operator, side: 'left' });
    }
  });

  it('keeps the subject on the right where it was, mirroring an ordering', () => {
    expect(written('gt', 'right')).toBe('"Sales" < user.department');
    expect(written('isSet', 'right')).toBe('null != user.department');
    for (const operator of [
      'is',
      'isNot',
      'gt',
      'gte',
      'lt',
      'lte',
      'isSet',
      'isNotSet',
    ] as const) {
      expect(read(written(operator, 'right')), operator).toEqual({
        operator,
        subject: [1],
        side: 'right',
        via: undefined,
      });
    }
  });

  it('reads tolerantly: the subject on either side, a `!` around an equality or a test', () => {
    expect(read('null == user.a')).toMatchObject({ operator: 'isNotSet', subject: [1] });
    expect(read('true == user.a')).toMatchObject({ operator: 'isTrue', subject: [1] });
    expect(read('5 < user.n')).toMatchObject({ operator: 'gt', subject: [1] });
    expect(read('"x" == user.a')).toMatchObject({ operator: 'is', side: 'right' });
    expect(read('!(user.a == "x")')).toEqual({
      operator: 'isNot',
      subject: [0, 0],
      side: 'left',
      via: 'not',
    });
    expect(read('not (user.a != null)')).toMatchObject({ operator: 'isNotSet', via: 'not' });
    expect(read('!(user.a != true)')).toMatchObject({ operator: 'isTrue', via: 'not' });
    expect(read('!(String.stringContains(user.a, "x"))')).toMatchObject({
      operator: 'notContains',
      subject: [0, 0],
      via: undefined,
    });
    expect(read('!Arrays.isEmpty(user.roles)')).toMatchObject({ operator: 'isNotEmpty' });
  });

  it('reads `!= true` as is-not, never as is-false: a user with no value matches only the first', () => {
    expect(read('user.a != true')).toMatchObject({ operator: 'isNot' });
    expect(read('user.a != false')).toMatchObject({ operator: 'isNot' });
  });

  it('reads Arrays.contains as one-of over a list literal and includes otherwise', () => {
    expect(read('Arrays.contains({"a", "b"}, user.a)')).toMatchObject({
      operator: 'oneOf',
      subject: [1],
    });
    expect(read('Arrays.contains(user.roles, "admin")')).toMatchObject({
      operator: 'includes',
      subject: [0],
    });
  });

  it('does not read an ordering under `!`, a test with the wrong arity, or a non-test', () => {
    expect(read('!(user.n > 5)')).toBeUndefined();
    expect(read('String.startsWith(user.a)')).toBeUndefined();
    expect(read('isMemberOfGroup("00gFAKE00000000000A1")')).toBeUndefined();
    expect(read('!!String.startsWith(user.a, "x")')).toBeUndefined();
    expect(read('user.a')).toBeUndefined();
  });

  it('writes the same meaning for the Identity Engine dialect, which the printer spells', () => {
    const oie = writeCondition('oie', 'is', SUBJECT, VALUE);
    expect(oie).toBeDefined();
    expect(oie).toEqual(writeCondition('classic', 'is', SUBJECT, VALUE));
  });
});
