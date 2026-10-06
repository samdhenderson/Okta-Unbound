/**
 * Tests for the sentence editor's group intents: every mode transition
 * (all, any and none, a none group of one included), adding a row, grouping a
 * row with the next, and ungrouping — with their refusals.
 */
import { describe, expect, it } from 'vitest';
import { afterIntent, refusalOf, rootOf } from '../../../../test/factories/sentence';
import type { SentenceContext } from './editKit';
import { groupWithNext, insertRow, setGroupMode, ungroup } from './groupIntents';
import type { GroupMode } from './types';

const ctx: SentenceContext = { surface: 'groupRule' };
const mode = (text: string, path: number[], to: GroupMode) =>
  afterIntent(text, (doc) => setGroupMode(doc, ctx, path, to));

const A = 'user.a == "x"';
const B = 'user.b == "y"';

describe('setGroupMode', () => {
  it('switches all and any by re-spelling the connectives', () => {
    expect(mode(`${A} and ${B}`, [], 'any')).toBe(`${A} or ${B}`);
  });

  it('writes none as `!` around an || group, from all or any', () => {
    expect(mode(`${A} && ${B}`, [], 'none')).toBe(`!(${A} || ${B})`);
    expect(mode(`${A} || ${B}`, [], 'none')).toBe(`!(${A} || ${B})`);
    expect(rootOf(mode(`${A} && ${B}`, [], 'none')).mode).toBe('none');
  });

  it('takes none back to any or all', () => {
    expect(mode(`!(${A} || ${B})`, [0], 'any')).toBe(`(${A} || ${B})`);
    expect(mode(`!(${A} || ${B})`, [0], 'all')).toBe(`(${A} && ${B})`);
  });

  it('takes a none group of one back by removing its `!`', () => {
    expect(mode(`${B} && !(user.n > 3)`, [1], 'all')).toBe(`${B} && (user.n > 3)`);
  });

  it('negates the one row of the implicit root for none, and refuses all/any there', () => {
    expect(mode('user.n > 3', [], 'none')).toBe('!(user.n > 3)');
    expect(refusalOf(A, (doc) => setGroupMode(doc, ctx, [], 'any'))).toBe('nothing-to-join');
    expect(refusalOf('', (doc) => setGroupMode(doc, ctx, [], 'none'))).toBe('nothing-to-join');
  });

  it('refuses a path that names no group', () => {
    expect(refusalOf(`${A} && ${B}`, (doc) => setGroupMode(doc, ctx, [0], 'any'))).toBe(
      'no-such-group',
    );
  });

  it('round-trips all → none → all to the same rows', () => {
    const back = mode(mode(`${A} && ${B}`, [], 'none'), [0], 'all');
    expect(rootOf(back)).toMatchObject({
      mode: 'all',
      children: [{ operator: 'is' }, { operator: 'is' }],
    });
  });
});

describe('insertRow', () => {
  const ROW = { kind: 'text', text: 'user.c == "z"' } as const;

  it('adds a row to a group with its own connective', () => {
    expect(afterIntent(`${A} || ${B}`, (doc) => insertRow(doc, ctx, [], 1, ROW))).toBe(
      `${A} || user.c == "z" || ${B}`,
    );
    expect(afterIntent('', (doc) => insertRow(doc, ctx, [], 0, ROW))).toBe('user.c == "z"');
  });

  it('adds to a none group of one by making its row an || group', () => {
    expect(afterIntent('!(user.n > 3)', (doc) => insertRow(doc, ctx, [0], 1, ROW))).toBe(
      '!(user.n > 3 || user.c == "z")',
    );
  });

  it('refuses a position outside the group', () => {
    expect(refusalOf(A, (doc) => insertRow(doc, ctx, [], 5, ROW))).toBe('index-out-of-range');
  });
});

describe('groupWithNext', () => {
  it('groups with the opposite mode: all → any, any → all, none → all', () => {
    const C = 'user.c == "z"';
    expect(afterIntent(`${A} && ${B} && ${C}`, (doc) => groupWithNext(doc, ctx, [0]))).toBe(
      `(${A} || ${B}) && ${C}`,
    );
    expect(
      afterIntent(`!(${A} || ${B} || ${C})`, (doc) => groupWithNext(doc, ctx, [0, 0, 1])),
    ).toBe(`!(${A} || (${B} && ${C}))`);
  });

  it('changes the group’s own connective when the two are its only rows, never nesting a group of one', () => {
    expect(afterIntent(`${A} || ${B}`, (doc) => groupWithNext(doc, ctx, [0]))).toBe(`${A} && ${B}`);
    expect(
      afterIntent(`user.c == "z" && (${A} || ${B})`, (doc) => groupWithNext(doc, ctx, [1, 0])),
    ).toBe(`user.c == "z" && (${A} && ${B})`);
    expect(afterIntent(`!(${A} || ${B})`, (doc) => groupWithNext(doc, ctx, [0, 0, 0]))).toBe(
      `!(${A} && ${B})`,
    );
  });

  it('refuses the last row', () => {
    expect(refusalOf(`${A} && ${B}`, (doc) => groupWithNext(doc, ctx, [1]))).toBe(
      'too-few-to-wrap',
    );
  });
});

describe('ungroup', () => {
  it('moves a group’s rows up into its parent', () => {
    expect(afterIntent(`${A} || (${B} && user.c == "z")`, (doc) => ungroup(doc, ctx, [1]))).toBe(
      `${A} || ${B} || user.c == "z"`,
    );
  });

  it('makes an all group under a none group of one that none group’s own rows', () => {
    expect(afterIntent(`!(${A} && ${B})`, (doc) => ungroup(doc, ctx, [0, 0]))).toBe(
      `!(${A} || ${B})`,
    );
  });

  it('refuses a none group, and a group with nothing above it', () => {
    expect(refusalOf(`user.c == "z" && !(${A} || ${B})`, (doc) => ungroup(doc, ctx, [1]))).toBe(
      'ungroup-none',
    );
    expect(refusalOf(`${A} && ${B}`, (doc) => ungroup(doc, ctx, []))).toBe('no-parent-group');
  });
});
