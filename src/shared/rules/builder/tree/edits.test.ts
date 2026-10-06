/**
 * Tests for the expression tree's edits, by example: what each one writes, the
 * parentheses it adds or removes, and what it refuses. The corpus-wide
 * semantics live in `edits.corpus.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { createDoc, editDoc, type RuleDoc } from '../document';
import { applyPatches } from '../patch';
import type { DraftNode } from './draft';
import type { TreeEditContext, TreeEditResult } from './editKit';
import { changeFunction, replaceNode, setArg, setConnective, toggleNot } from './edits';
import { insertChild, insertGroup, insertMembership, unwrapGroup, wrapInGroup } from './groupEdits';
import { deleteNode, move, moveInto, moveOut } from './moveEdits';

const ctx: TreeEditContext = { surface: 'groupRule' };

/** The edited text, asserting the edit was accepted. */
function edited(source: string, edit: (doc: RuleDoc) => TreeEditResult): string {
  const result = edit(createDoc(source));
  if (!result.ok) throw new Error(`edit refused: ${result.reason}`);
  const applied = applyPatches(source, result.patches);
  if (!applied.ok) throw new Error('patches refused');
  return applied.text;
}

/** The refusal reason, asserting the edit was refused. */
function refused(source: string, edit: (doc: RuleDoc) => TreeEditResult): string {
  const result = edit(createDoc(source));
  if (result.ok) throw new Error('edit accepted');
  return result.reason;
}

const cond = (path: string, value: string | number): DraftNode => ({
  kind: 'compare',
  operator: 'eq',
  left: { kind: 'attribute', source: 'user', path },
  right: { kind: 'literal', value },
});

describe('zero patches', () => {
  it('leaves the source byte for byte', () => {
    const source = '  user.a == 1 and\n (user.b  ==  "x" OR user.c) ';
    const result = editDoc(createDoc(source), []);
    expect(result.ok && result.doc.source).toBe(source);
    expect(edited(source, (doc) => setConnective(doc, ctx, [], 'all'))).toBe(source);
  });
});

describe('replaceNode', () => {
  it('replaces the node’s extent, parentheses included', () => {
    expect(
      edited('user.a == 1 && (user.b == 2)', (d) => replaceNode(d, ctx, [1], cond('c', 3))),
    ).toBe('user.a == 1 && user.c == 3');
  });

  it('parenthesises a replacement its slot needs to', () => {
    const anyGroup: DraftNode = {
      kind: 'group',
      connective: 'any',
      children: [cond('b', 2), cond('c', 3)],
    };
    expect(edited('user.a == 1 && user.x == 0', (d) => replaceNode(d, ctx, [1], anyGroup))).toBe(
      'user.a == 1 && (user.b == 2 || user.c == 3)',
    );
    expect(edited('!user.x', (d) => replaceNode(d, ctx, [0, 0], cond('b', 2)))).toBe(
      '!(user.b == 2)',
    );
  });

  it('refuses a path that leads nowhere and an unprintable draft', () => {
    expect(refused('user.a == 1', (d) => replaceNode(d, ctx, [3], cond('b', 1)))).toBe(
      'no-such-node',
    );
    const result = replaceNode(createDoc('user.a == 1'), ctx, [0], { kind: 'literal', value: -0 });
    expect(result).toEqual({ ok: false, reason: 'unprintable', print: 'negative-zero' });
    expect(refused('user.a ==', (d) => replaceNode(d, ctx, [], cond('b', 1)))).toBe('unparseable');
  });
});

describe('setArg', () => {
  it('replaces an argument, or appends one at the end', () => {
    const source = 'String.append(user.a, "x") == "y"';
    expect(edited(source, (d) => setArg(d, ctx, [0, 0], 1, { kind: 'literal', value: 'z' }))).toBe(
      'String.append(user.a, "z") == "y"',
    );
    expect(
      edited('String.join("-", user.a) == "y"', (d) =>
        setArg(d, ctx, [0, 0], 2, { kind: 'attribute', source: 'user', path: 'b' }),
      ),
    ).toBe('String.join("-", user.a, user.b) == "y"');
    expect(
      edited('String.len() == 0', (d) =>
        setArg(d, ctx, [0, 0], 0, { kind: 'attribute', source: 'user', path: 'b' }),
      ),
    ).toBe('String.len(user.b) == 0');
  });

  it('refuses a non-call and an index past the end', () => {
    expect(refused('user.a == 1', (d) => setArg(d, ctx, [0], 0, cond('b', 1)))).toBe('not-a-call');
    expect(refused('String.len(user.a) == 1', (d) => setArg(d, ctx, [0, 0], 2, cond('b', 1)))).toBe(
      'index-out-of-range',
    );
  });
});

describe('changeFunction', () => {
  it('keeps arguments that fit by position and type, and adds typed empty slots', () => {
    expect(
      edited('String.toLowerCase(user.a) == "x"', (d) =>
        changeFunction(d, ctx, [0, 0], 'String.toUpperCase'),
      ),
    ).toBe('String.toUpperCase(user.a) == "x"');
    expect(
      edited('String.len(user.a) > 1', (d) => changeFunction(d, ctx, [0, 0], 'String.substring')),
    ).toBe('String.substring(user.a, 0, 0) > 1');
    expect(
      edited("String.startsWith(user.a, 'x')", (d) => changeFunction(d, ctx, [0], 'String.len')),
    ).toBe('String.len(user.a)');
  });

  it('drops an argument whose known type does not fit', () => {
    const typed: TreeEditContext = {
      surface: 'groupRule',
      schema: (_source, path) => (path === 'headcount' ? 'number' : undefined),
    };
    expect(
      edited('String.len(user.headcount) > 1', (d) =>
        changeFunction(d, typed, [0, 0], 'String.toLowerCase'),
      ),
    ).toBe('String.toLowerCase("") > 1');
  });

  it('keeps whole variadic runs that fit', () => {
    expect(
      edited('isMemberOfGroup("00gFAKE1")', (d) =>
        changeFunction(d, ctx, [0], 'isMemberOfAnyGroup'),
      ),
    ).toBe('isMemberOfAnyGroup("00gFAKE1")');
    expect(
      edited('isMemberOfAnyGroup("00gFAKE1", "00gFAKE2")', (d) =>
        changeFunction(d, ctx, [0], 'isMemberOfAnyGroupName'),
      ),
    ).toBe('isMemberOfAnyGroupName("00gFAKE1", "00gFAKE2")');
  });

  it('refuses unknown and unpinned functions, and a non-call', () => {
    const source = 'String.len(user.a) > 1';
    expect(refused(source, (d) => changeFunction(d, ctx, [0, 0], 'String.nope'))).toBe(
      'unknown-function',
    );
    expect(refused(source, (d) => changeFunction(d, ctx, [0, 0], 'Time.*'))).toBe(
      'unpinned-function',
    );
    expect(refused(source, (d) => changeFunction(d, ctx, [0], 'String.len'))).toBe('not-a-call');
  });
});

describe('toggleNot', () => {
  it('negates an atom with !, and anything looser in parentheses', () => {
    expect(edited('isMemberOfGroup("00gFAKE1")', (d) => toggleNot(d, ctx, [0]))).toBe(
      '!isMemberOfGroup("00gFAKE1")',
    );
    expect(edited('user.a == 1 && user.b == 2', (d) => toggleNot(d, ctx, [1]))).toBe(
      'user.a == 1 && !(user.b == 2)',
    );
    expect(edited('user.a == 1 && user.b == 2', (d) => toggleNot(d, ctx, []))).toBe(
      '!(user.a == 1 && user.b == 2)',
    );
  });

  it('removes a negation token of any spelling', () => {
    expect(edited('not user.x', (d) => toggleNot(d, ctx, [0]))).toBe('user.x');
    expect(edited('user.a and NOT(user.b || user.c)', (d) => toggleNot(d, ctx, [1]))).toBe(
      'user.a and (user.b || user.c)',
    );
  });

  it('refuses the implicit root wrapper', () => {
    expect(refused('user.x', (d) => toggleNot(d, ctx, []))).toBe('not-negatable');
  });
});

describe('setConnective', () => {
  it('re-spells every token in the author’s style', () => {
    expect(edited('user.a and user.b AND user.c', (d) => setConnective(d, ctx, [], 'any'))).toBe(
      'user.a or user.b OR user.c',
    );
  });

  it('parenthesises a child or the group itself where it would regroup', () => {
    expect(edited('user.a || user.b && user.c', (d) => setConnective(d, ctx, [1], 'any'))).toBe(
      'user.a || (user.b || user.c)',
    );
    expect(edited('user.a && user.b || user.c', (d) => setConnective(d, ctx, [], 'all'))).toBe(
      '(user.a && user.b) && user.c',
    );
  });

  it('refuses a group of one and a non-group', () => {
    expect(refused('user.x', (d) => setConnective(d, ctx, [], 'any'))).toBe('nothing-to-join');
    expect(refused('user.x', (d) => setConnective(d, ctx, [0], 'any'))).toBe('not-a-group');
  });
});

describe('insertChild / insertGroup / insertMembership', () => {
  it('inserts with the group’s own spelling, at either end or between', () => {
    const source = 'user.a == 1 and user.b == 2';
    expect(edited(source, (d) => insertChild(d, ctx, [], 2, cond('c', 'x')))).toBe(
      'user.a == 1 and user.b == 2 and user.c == "x"',
    );
    expect(edited(source, (d) => insertChild(d, ctx, [], 0, cond('c', 'x')))).toBe(
      'user.c == "x" and user.a == 1 and user.b == 2',
    );
    expect(edited(source, (d) => insertChild(d, ctx, [], 1, cond('c', 'x')))).toBe(
      'user.a == 1 and user.c == "x" and user.b == 2',
    );
  });

  it('writes an empty document’s first clause, and wraps a lone ternary before joining it', () => {
    expect(edited('  ', (d) => insertChild(d, ctx, [], 0, cond('a', 1)))).toBe('user.a == 1');
    expect(edited('user.a ? true : false', (d) => insertChild(d, ctx, [], 1, cond('b', 2)))).toBe(
      '(user.a ? true : false) && user.b == 2',
    );
  });

  it('inserts a group with its children, parenthesised where it would regroup', () => {
    const children = [cond('b', 2), cond('c', 3)];
    expect(
      edited('user.a == 1 && user.x', (d) => insertGroup(d, ctx, [], 2, 'any', children)),
    ).toBe('user.a == 1 && user.x && (user.b == 2 || user.c == 3)');
    expect(
      edited('user.a == 1 || user.x', (d) => insertGroup(d, ctx, [], 2, 'all', children)),
    ).toBe('user.a == 1 || user.x || user.b == 2 && user.c == 3');
    expect(insertGroup(createDoc('user.a'), ctx, [], 1, 'any', [cond('b', 2)])).toEqual({
      ok: false,
      reason: 'unprintable',
      print: 'group-too-small',
    });
  });

  it('inserts membership by id: one id or several', () => {
    expect(edited('user.a == 1', (d) => insertMembership(d, ctx, [], 1, ['00gFAKE1']))).toBe(
      'user.a == 1 && isMemberOfGroup("00gFAKE1")',
    );
    expect(
      edited('user.a == 1 || user.b == 2', (d) =>
        insertMembership(d, ctx, [], 0, ['00gFAKE1', '00gFAKE2']),
      ),
    ).toBe('isMemberOfAnyGroup("00gFAKE1", "00gFAKE2") || user.a == 1 || user.b == 2');
    expect(refused('user.a == 1', (d) => insertMembership(d, ctx, [], 0, []))).toBe('no-group-ids');
  });

  it('refuses a non-group and a position outside it', () => {
    expect(refused('user.a == 1', (d) => insertChild(d, ctx, [0], 0, cond('b', 1)))).toBe(
      'not-a-group',
    );
    expect(refused('user.a == 1', (d) => insertChild(d, ctx, [], 3, cond('b', 1)))).toBe(
      'index-out-of-range',
    );
  });
});

describe('wrapInGroup / unwrapGroup', () => {
  const source = 'user.a && user.b && user.c';

  it('wraps contiguous siblings, re-spelling their tokens for the other kind', () => {
    expect(edited(source, (d) => wrapInGroup(d, ctx, [[2], [1]], 'any'))).toBe(
      'user.a && (user.b || user.c)',
    );
    expect(edited(source, (d) => wrapInGroup(d, ctx, [[0], [1]], 'all'))).toBe(
      '(user.a && user.b) && user.c',
    );
    expect(
      edited('user.a || user.b && user.c || user.d', (d) => wrapInGroup(d, ctx, [[0], [1]], 'all')),
    ).toBe('(user.a && (user.b && user.c)) || user.d');
  });

  it('refuses one sibling, a gap, and paths under different parents', () => {
    expect(refused(source, (d) => wrapInGroup(d, ctx, [[1]], 'any'))).toBe('too-few-to-wrap');
    expect(refused(source, (d) => wrapInGroup(d, ctx, [[0], [2]], 'any'))).toBe('not-siblings');
    expect(
      refused('user.a && (user.b || user.c)', (d) => wrapInGroup(d, ctx, [[0], [1, 0]], 'any')),
    ).toBe('not-siblings');
  });

  it('unwraps a group into its parent, re-spelling its tokens to the parent’s', () => {
    expect(edited('user.a && (user.b && user.c)', (d) => unwrapGroup(d, ctx, [1]))).toBe(
      'user.a && user.b && user.c',
    );
    expect(edited('user.x and(user.a or user.b)', (d) => unwrapGroup(d, ctx, [1]))).toBe(
      'user.x and user.a and user.b',
    );
    expect(edited('user.x || user.a && user.b', (d) => unwrapGroup(d, ctx, [1]))).toBe(
      'user.x || user.a || user.b',
    );
  });

  it('refuses the root and a non-group', () => {
    expect(refused(source, (d) => unwrapGroup(d, ctx, []))).toBe('no-parent-group');
    expect(refused(source, (d) => unwrapGroup(d, ctx, [0]))).toBe('not-a-group');
  });
});

describe('move / moveInto / moveOut', () => {
  it('swaps a node with its neighbour', () => {
    expect(edited('user.a && (user.b || user.c) && user.d', (d) => move(d, ctx, [1], 'up'))).toBe(
      '(user.b || user.c) && user.a && user.d',
    );
    expect(edited('String.append(user.a, "x")', (d) => move(d, ctx, [0, 0], 'down'))).toBe(
      'String.append("x", user.a)',
    );
    expect(refused('user.a && user.b', (d) => move(d, ctx, [1], 'down'))).toBe('cannot-move');
    expect(refused('user.a == 1', (d) => move(d, ctx, [0, 1], 'up'))).toBe('cannot-move');
  });

  it('moves a node into a sibling group, collapsing what it left', () => {
    expect(
      edited('user.x && user.a && (user.b || user.c)', (d) => moveInto(d, ctx, [1], [2])),
    ).toBe('user.x && (user.b || user.c || user.a)');
    expect(edited('user.a && (user.b || user.c)', (d) => moveInto(d, ctx, [0], [1], 0))).toBe(
      'user.a || user.b || user.c',
    );
    expect(refused('user.a && user.b', (d) => moveInto(d, ctx, [0], [1]))).toBe(
      'not-a-sibling-group',
    );
  });

  it('moves a node out to the enclosing group, just after its group', () => {
    expect(edited('user.x && (user.a || user.b || user.c)', (d) => moveOut(d, ctx, [1, 2]))).toBe(
      'user.x && (user.a || user.b) && user.c',
    );
    expect(edited('user.x && (user.a || user.b)', (d) => moveOut(d, ctx, [1, 0]))).toBe(
      'user.x && user.b && user.a',
    );
    expect(refused('user.a && user.b', (d) => moveOut(d, ctx, [0]))).toBe('no-parent-group');
  });
});

describe('deleteNode', () => {
  it.each([
    ['user.a == 1 && user.b == 2 && user.c == 3', [1], 'user.a == 1 && user.c == 3'],
    ['user.a == 1 && user.b == 2 && user.c == 3', [0], 'user.b == 2 && user.c == 3'],
    ['user.a == 1 and\n  user.b == 2 and\n  user.c == 3', [1], 'user.a == 1 and\n  user.c == 3'],
    ['(user.a == 1)and(user.b == 2)', [1], 'user.a == 1'],
    ['String.join("-", user.a, user.b) == "x"', [0, 0, 1], 'String.join("-", user.b) == "x"'],
    ['Arrays.contains(["a"], user.x)', [0, 0, 0], 'Arrays.contains([], user.x)'],
  ])('deletes %s at %j', (source, path, expected) => {
    expect(edited(source, (d) => deleteNode(d, ctx, path))).toBe(expected);
  });

  it('collapses a group of one, leaving no stray parenthesis', () => {
    expect(
      edited('user.x == 0 || (user.a == 1 && user.b == 2)', (d) => deleteNode(d, ctx, [1, 0])),
    ).toBe('user.x == 0 || user.b == 2');
    expect(
      edited('user.x && (user.a && (user.b || user.c))', (d) => deleteNode(d, ctx, [1, 0])),
    ).toBe('user.x && (user.b || user.c)');
    expect(
      edited('user.x || (user.a && (user.b || user.c))', (d) => deleteNode(d, ctx, [1, 0])),
    ).toBe('user.x || (user.b || user.c)');
  });

  it('empties the document when the only clause goes', () => {
    expect(edited('  user.a == 1 ', (d) => deleteNode(d, ctx, [0]))).toBe('   ');
    expect(edited('user.a == 1 || user.b == 2', (d) => deleteNode(d, ctx, []))).toBe('');
  });

  it('refuses a slot that cannot be empty', () => {
    expect(refused('user.a == 1', (d) => deleteNode(d, ctx, [0, 1]))).toBe('not-removable');
    expect(refused('!user.a', (d) => deleteNode(d, ctx, [0, 0]))).toBe('not-removable');
  });
});
