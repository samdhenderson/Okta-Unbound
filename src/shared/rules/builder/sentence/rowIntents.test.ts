/**
 * Tests for the sentence editor's row intents: changing an operator (across
 * comparisons, test calls and their negations, with the right side adapted),
 * ignore case, delete and duplicate — and their refusals.
 */
import { describe, expect, it } from 'vitest';
import { createDoc } from '../document';
import { afterIntent, refusalOf } from '../../../../test/factories/sentence';
import type { SentenceContext } from './editKit';
import { deleteRow, duplicate, setIgnoreCase, setOperator } from './rowIntents';
import type { OperatorId } from './types';

const ctx: SentenceContext = { surface: 'groupRule' };
const op = (text: string, operator: OperatorId, path = [0], context = ctx) =>
  afterIntent(text, (doc) => setOperator(doc, context, path, operator));

describe('setOperator', () => {
  it('crosses between a comparison, a test call and its negation, keeping the subject as written', () => {
    expect(op('user["cost center"] == "x"', 'contains')).toBe(
      'String.stringContains(user["cost center"], "x")',
    );
    expect(op('String.stringContains(user.a, "x")', 'notContains')).toBe(
      '!String.stringContains(user.a, "x")',
    );
    expect(op('!String.stringContains(user.a, "x")', 'startsWith')).toBe(
      'String.startsWith(user.a, "x")',
    );
    expect(op('!(user.a == "x")', 'is')).toBe('user.a == "x"');
  });

  it('keeps the subject on the side it was written on', () => {
    expect(op('"x" == user.a', 'isNot')).toBe('"x" != user.a');
    expect(op('5 < user.n', 'gte')).toBe('5 <= user.n');
    expect(op('null == user.a', 'isSet')).toBe('null != user.a');
  });

  it('drops the right side for an operator that takes none, and writes an empty one back', () => {
    expect(op('user.a == "x"', 'isSet')).toBe('user.a != null');
    expect(op('user.a != null', 'is')).toBe('user.a == ""');
    expect(op('user.n != null', 'gt', [0], { surface: 'groupRule', schema: () => 'number' })).toBe(
      'user.n > 0',
    );
  });

  it('makes the right side a list for one-of, and keeps the first item on leaving it', () => {
    expect(op('user.a == "x"', 'oneOf')).toBe('Arrays.contains({"x"}, user.a)');
    expect(op('Arrays.contains({\'x\', "y"}, user.a)', 'isNot')).toBe("user.a != 'x'");
    expect(op('Arrays.contains({"x", "y"}, user.a)', 'notOneOf')).toBe(
      '!Arrays.contains({"x", "y"}, user.a)',
    );
    expect(op('user.a != null', 'oneOf')).toBe('Arrays.contains({""}, user.a)');
  });

  it('touches only the row', () => {
    expect(op('user.b == "y"  &&  user.a == "x"', 'contains', [1])).toBe(
      'user.b == "y"  &&  String.stringContains(user.a, "x")',
    );
  });

  it('changes nothing for the operator a row already has', () => {
    expect(op('user.a == "x"', 'is')).toBe('user.a == "x"');
  });

  it('refuses an operator the type does not offer, a withheld one, and a row that is not a condition', () => {
    const typed: SentenceContext = { surface: 'groupRule', schema: () => 'number' as const };
    expect(refusalOf('user.n == 5', (doc) => setOperator(doc, typed, [0], 'contains'))).toBe(
      'operator-not-offered',
    );
    expect(refusalOf('user.a == "x"', (doc) => setOperator(doc, ctx, [0], 'endsWith'))).toBe(
      'operator-not-offered',
    );
    expect(
      refusalOf('isMemberOfGroup("00gFAKE00000000000A1")', (doc) =>
        setOperator(doc, ctx, [0], 'is'),
      ),
    ).toBe('not-a-condition');
    expect(refusalOf('user.a == "x"', (doc) => setOperator(doc, ctx, [3], 'is'))).toBe(
      'no-such-row',
    );
    expect(refusalOf('user.a ==', (doc) => setOperator(doc, ctx, [0], 'is'))).toBe('unparseable');
  });

  it('reports the change for the status line', () => {
    expect(setOperator(createDoc('user.a == "x"'), ctx, [0], 'isNot')).toMatchObject({
      status: {
        code: 'operator-changed',
        from: 'is',
        to: 'isNot',
        row: { kind: 'condition', subject: { kind: 'attribute', attribute: 'a' }, operator: 'is' },
      },
    });
    expect(setOperator(createDoc('user.a == "x"'), ctx, [0], 'is')).toEqual({
      ok: true,
      patches: [],
      status: { code: 'unchanged' },
    });
  });
});

describe('setIgnoreCase', () => {
  it('folds and unfolds a condition through the tree edit, under a `!` too', () => {
    const fold = (text: string, on: boolean) =>
      afterIntent(text, (doc) => setIgnoreCase(doc, ctx, [0], on));
    expect(fold('user.a == "X"', true)).toBe('String.toLowerCase(user.a) == "x"');
    expect(fold('String.toLowerCase(user.a) == "x"', false)).toBe('user.a == "x"');
    expect(fold('!String.startsWith(user.a, "X")', true)).toBe(
      '!String.startsWith(String.toLowerCase(user.a), "x")',
    );
    expect(refusalOf('user.n > 3', (doc) => setIgnoreCase(doc, ctx, [0], true))).toBe(
      'not-case-foldable',
    );
  });
});

describe('deleteRow', () => {
  it('deletes a row with its connective, collapsing a group left with one', () => {
    expect(
      afterIntent('user.a == "x" && (user.b == "y" || user.c == "z")', (doc) =>
        deleteRow(doc, ctx, [1, 0]),
      ),
    ).toBe('user.a == "x" && user.c == "z"');
  });

  it('removes a none group its only row leaves empty', () => {
    expect(
      afterIntent('user.a == "x" && !(user.n > 3)', (doc) => deleteRow(doc, ctx, [1, 0])),
    ).toBe('user.a == "x"');
  });

  it('empties the document when the last row goes', () => {
    expect(afterIntent('user.a == "x"', (doc) => deleteRow(doc, ctx, [0]))).toBe('');
  });
});

describe('duplicate', () => {
  it('inserts a byte-for-byte copy right after the row', () => {
    expect(afterIntent('user.a==\'x\' && user.b == "y"', (doc) => duplicate(doc, ctx, [0]))).toBe(
      "user.a=='x' && user.a=='x' && user.b == \"y\"",
    );
    expect(afterIntent('user.a == "x"', (doc) => duplicate(doc, ctx, [0]))).toBe(
      'user.a == "x" && user.a == "x"',
    );
  });

  it('duplicates the lone row of a none group into an any group, keeping its meaning', () => {
    expect(
      afterIntent('user.a == "x" && !(user.n > 3)', (doc) => duplicate(doc, ctx, [1, 0])),
    ).toBe('user.a == "x" && !(user.n > 3 || user.n > 3)');
  });

  it('duplicates a group with its parentheses', () => {
    expect(
      afterIntent('user.a == "x" && (user.b == "y" || user.c == "z")', (doc) =>
        duplicate(doc, ctx, [1]),
      ),
    ).toBe('user.a == "x" && (user.b == "y" || user.c == "z") && (user.b == "y" || user.c == "z")');
  });
});
