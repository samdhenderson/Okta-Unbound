/**
 * Tests for `relocate`, the drag's tree edit, and `composeEdits`: a node
 * carried byte for byte to any position of any group, re-ordered in place
 * within its own group, a group it leaves collapsed as `deleteNode` collapses
 * it — and the refusals. Composition plans each edit against the text the one
 * before produced and returns one patch.
 */
import { describe, expect, it } from 'vitest';
import { createDoc } from '../document';
import { applyPatches } from '../patch';
import { composeEdits, diffPatches } from './compose';
import type { TreeEditContext, TreeEditResult } from './editKit';
import { setConnective, toggleNot } from './edits';
import { isPathPrefix, relocate, shiftedByInsert } from './relocateEdits';

const ctx: TreeEditContext = { surface: 'groupRule' };
const A = 'user.a == "x"';
const B = 'user.b == "y"';
const C = 'user.c == "z"';

function textOf(source: string, result: TreeEditResult): string {
  if (!result.ok) throw new Error(result.reason);
  const applied = applyPatches(source, result.patches);
  if (!applied.ok) throw new Error('patches refused');
  return applied.text;
}

const moved = (source: string, from: number[], to: number[], index: number) =>
  textOf(source, relocate(createDoc(source), ctx, from, to, index));
const refusal = (source: string, from: number[], to: number[], index: number) => {
  const result = relocate(createDoc(source), ctx, from, to, index);
  return result.ok ? 'accepted' : result.reason;
};

describe('relocate', () => {
  it('re-orders a group’s children in place, keeping every connective token where it was', () => {
    expect(moved(`${A}  &&  ${B} and ${C}`, [0], [], 3)).toBe(`${B}  &&  ${C} and ${A}`);
    expect(moved(`${A} || ${B} || ${C}`, [2], [], 1)).toBe(`${A} || ${C} || ${B}`);
  });

  it('leaves a node dropped at its own position or the one after it where it is', () => {
    const doc = createDoc(`${A} || ${B}`);
    expect(relocate(doc, ctx, [0], [], 0)).toEqual({ ok: true, patches: [] });
    expect(relocate(doc, ctx, [0], [], 1)).toEqual({ ok: true, patches: [] });
  });

  it('moves across groups, collapsing a group left with one child', () => {
    expect(moved(`${A} && (${B} || ${C})`, [1, 1], [], 0)).toBe(`${C} && ${A} && ${B}`);
    // The root left with one child collapses, its parentheses going with it.
    expect(moved(`${A} && (${B} || ${C})`, [0], [1], 2)).toBe(`${B} || ${C} || ${A}`);
  });

  it('parenthesises a group carried into a group of the other connective', () => {
    expect(moved(`(${A} || ${B}) && (${C} && user.d == 1)`, [0], [1], 0)).toBe(
      `(${A} || ${B}) && ${C} && user.d == 1`,
    );
  });

  it('refuses a drop inside the node itself, a non-group target, and a bad index', () => {
    expect(refusal(`${A} && (${B} || ${C})`, [1], [1], 0)).toBe('into-itself');
    expect(refusal(`${A} && (${B} || (${C} && user.d == 1))`, [1], [1, 1], 0)).toBe('into-itself');
    expect(refusal(`${A} && ${B}`, [0], [1], 0)).toBe('not-a-group');
    expect(refusal(`${A} && ${B}`, [0], [], 3)).toBe('index-out-of-range');
    expect(refusal(`${A} && ${B}`, [], [], 0)).toBe('cannot-move');
  });
});

describe('path helpers', () => {
  it('knows a path’s ancestors', () => {
    expect(isPathPrefix([1], [1, 0])).toBe(true);
    expect(isPathPrefix([1], [1])).toBe(true);
    expect(isPathPrefix([1, 0], [1])).toBe(false);
    expect(isPathPrefix([0], [1, 0])).toBe(false);
  });

  it('shifts a later sibling, and anything inside one, past an insertion', () => {
    expect(shiftedByInsert([2, 1], [], 1)).toEqual([3, 1]);
    expect(shiftedByInsert([0], [], 1)).toEqual([0]);
    expect(shiftedByInsert([1], [1], 0)).toEqual([1]);
    expect(shiftedByInsert([0, 2], [1], 0)).toEqual([0, 2]);
  });
});

describe('composeEdits', () => {
  it('plans each edit against the text before it and returns one patch', () => {
    const source = `${A} && ${B}`;
    const result = composeEdits(createDoc(source), [
      (doc) => setConnective(doc, ctx, [], 'any'),
      (doc) => toggleNot(doc, ctx, []),
    ]);
    expect(result.ok && result.patches).toHaveLength(1);
    expect(textOf(source, result)).toBe(`!(${A} || ${B})`);
  });

  it('returns the first refusal as it is', () => {
    const result = composeEdits(createDoc(A), [
      (doc) => setConnective(doc, ctx, [3], 'any'),
      (doc) => toggleNot(doc, ctx, []),
    ]);
    expect(result.ok).toBe(false);
  });

  it('diffs to the one stretch between the common prefix and suffix', () => {
    expect(diffPatches('abcXdef', 'abcYYdef')).toEqual([{ start: 3, end: 4, text: 'YY' }]);
    expect(diffPatches('same', 'same')).toEqual([]);
    expect(diffPatches('aa', 'aaa')).toEqual([{ start: 2, end: 2, text: 'a' }]);
  });
});
