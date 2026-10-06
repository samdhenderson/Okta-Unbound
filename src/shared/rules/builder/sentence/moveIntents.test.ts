/**
 * Tests for moving rows: where Alt+↑/↓ takes a row (`moveTargets`: swap,
 * into a neighbouring group at its near end, out at a group's edge), the move
 * itself, and a drag's drop (`relocateRow`) with its refusals.
 */
import { describe, expect, it } from 'vitest';
import { afterIntent, refusalOf, sentenceOf } from '../../../../test/factories/sentence';
import { createDoc } from '../document';
import type { SentenceContext } from './editKit';
import { moveRow, moveTargets, relocateRow } from './moveIntents';

const ctx: SentenceContext = { surface: 'groupRule' };
const A = 'user.a == "x"';
const B = 'user.b == "y"';
const C = 'user.c == "z"';
const D = 'user.d == "w"';

describe('moveTargets', () => {
  const NESTED = `${A} && (${B} || ${C}) && ${D}`;
  const target = (text: string, path: number[], direction: 'up' | 'down', top?: number[]) =>
    moveTargets(sentenceOf(text), path, direction, top);

  it('swaps a row with a neighbour that is not a group', () => {
    expect(target(`${A} && ${B} && ${C}`, [1], 'up')).toEqual({
      group: [],
      index: 0,
      code: 'moved-up',
      mode: 'all',
    });
    expect(target(`${A} && ${B} && ${C}`, [1], 'down')).toEqual({
      group: [],
      index: 3,
      code: 'moved-down',
      mode: 'all',
    });
  });

  it('moves into a neighbouring group: at its end moving up, at its start moving down', () => {
    expect(target(NESTED, [2], 'up')).toEqual({
      group: [1],
      index: 2,
      code: 'moved-into',
      mode: 'any',
    });
    expect(target(NESTED, [0], 'down')).toEqual({
      group: [1],
      index: 0,
      code: 'moved-into',
      mode: 'any',
    });
  });

  it('moves out of a group at its edge, just before or after it', () => {
    expect(target(NESTED, [1, 0], 'up')).toEqual({
      group: [],
      index: 1,
      code: 'moved-out',
      mode: 'any',
    });
    expect(target(NESTED, [1, 1], 'down')).toEqual({
      group: [],
      index: 2,
      code: 'moved-out',
      mode: 'any',
    });
  });

  it('stops at the root, and at the group a folded view opens', () => {
    expect(target(`${A} && ${B}`, [0], 'up')).toBe('already-first');
    expect(target(`${A} && ${B}`, [1], 'down')).toBe('already-last');
    expect(target(NESTED, [1, 0], 'up', [1])).toBe('already-first');
    expect(target(NESTED, [5], 'up')).toBe('no-such-row');
  });
});

describe('moveRow', () => {
  const NESTED = `${A} && (${B} || ${C}) && ${D}`;
  const moved = (text: string, path: number[], direction: 'up' | 'down') =>
    afterIntent(text, (doc) => moveRow(doc, ctx, path, direction));

  it('swaps within a group, every connective where it was', () => {
    expect(moved(`${A}  &&  ${B} and ${C}`, [2], 'up')).toBe(`${A}  &&  ${C} and ${B}`);
  });

  it('moves into a neighbouring group and out of one, as written', () => {
    expect(moved(NESTED, [2], 'up')).toBe(`${A} && (${B} || ${C} || ${D})`);
    expect(moved(NESTED, [0], 'down')).toBe(`(${A} || ${B} || ${C}) && ${D}`);
    expect(moved(NESTED, [1, 0], 'up')).toBe(`${A} && ${B} && ${C} && ${D}`);
  });

  it('names the move for the status line', () => {
    expect(moveRow(createDoc(NESTED), ctx, [2], 'up')).toMatchObject({
      ok: true,
      status: { code: 'moved-into', mode: 'any', side: 'above', row: { kind: 'condition' } },
    });
    expect(moveRow(createDoc(NESTED), ctx, [1, 1], 'down')).toMatchObject({
      status: { code: 'moved-out', mode: 'any' },
    });
  });

  it('refuses at the edges', () => {
    expect(refusalOf(`${A} && ${B}`, (doc) => moveRow(doc, ctx, [0], 'up'))).toBe('already-first');
    expect(refusalOf(`${A} && ${B}`, (doc) => moveRow(doc, ctx, [1], 'down'))).toBe('already-last');
  });
});

describe('relocateRow', () => {
  const relocated = (text: string, from: number[], to: number[], index: number) =>
    afterIntent(text, (doc) => relocateRow(doc, ctx, from, to, index));

  it('re-orders within a group in place', () => {
    expect(relocated(`${A} || ${B} || ${C}`, [0], [], 3)).toBe(`${B} || ${C} || ${A}`);
    expect(relocated(`${A} || ${B} || ${C}`, [2], [], 0)).toBe(`${C} || ${A} || ${B}`);
  });

  it('drops into another group with its connective, collapsing the group it leaves', () => {
    expect(relocated(`${A} && (${B} || ${C})`, [1, 0], [], 0)).toBe(`${B} && ${A} && ${C}`);
    expect(relocated(`(${A} || ${B}) && ${C} && ${D}`, [2], [0], 1)).toBe(
      `(${A} || ${D} || ${B}) && ${C}`,
    );
  });

  it('drops into a none group of one, making its row an || group', () => {
    expect(relocated(`${A} && !(user.n > 3)`, [0], [1], 1)).toBe(`!(user.n > 3 || ${A})`);
  });

  it('removes a none group a drop leaves empty', () => {
    expect(relocated(`${A} && (${B} || !(user.n > 3))`, [1, 1, 0], [], 0)).toBe(
      `user.n > 3 && ${A} && ${B}`,
    );
  });

  it('carries a group with its parentheses', () => {
    expect(relocated(`${A} && (${B} || ${C}) && ${D}`, [1], [], 0)).toBe(
      `(${B} || ${C}) && ${A} && ${D}`,
    );
  });

  it('refuses a drop into itself, a position outside the group, and a missing group', () => {
    expect(
      refusalOf(`${A} && (${B} || (${C} && ${D}))`, (doc) => relocateRow(doc, ctx, [1], [1, 1], 0)),
    ).toBe('into-itself');
    expect(refusalOf(`${A} && ${B}`, (doc) => relocateRow(doc, ctx, [0], [], 7))).toBe(
      'index-out-of-range',
    );
    expect(refusalOf(`${A} && ${B}`, (doc) => relocateRow(doc, ctx, [0], [1], 0))).toBe(
      'no-such-group',
    );
    expect(refusalOf(`${A} && ${B}`, (doc) => relocateRow(doc, ctx, [4], [], 0))).toBe(
      'no-such-row',
    );
  });
});
