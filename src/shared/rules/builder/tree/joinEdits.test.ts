/**
 * Tests for `joinWith`, the add-by-And-or-Or edit: its three placements by
 * example, the parentheses it writes for the reader, its refusals, the user's
 * own example built from nothing, and a corpus property — every accepted join
 * parses, reads back to the draft where the plan says it lands, leaves every
 * byte outside the joined node as it was, and evaluates as the intended tree.
 */
import { describe, expect, it, vi } from 'vitest';

// The evaluator logs a reason code per unevaluable answer; the corpus earns thousands.
vi.mock('../../../utils/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import {
  corpusGroupsFor,
  ruleCorpusExpressions,
  ruleCorpusUsers,
} from '../../../../test/factories/ruleCorpus';
import {
  astOf,
  intentOf,
  outcomesOf,
  outcomesOfText,
  rewriteAt,
  rewriteChildren,
  type EvaluationSubject,
} from '../../../../test/factories/treeIntent';
import { createDoc, type RuleDoc } from '../document';
import { applyPatches } from '../patch';
import { matchesDraft, type DraftNode } from './draft';
import type { TreeEditContext, TreeEditResult } from './editKit';
import { joinWith, planJoin } from './joinEdits';
import { allNodes, nodeAt } from './navigate';
import { projectTree } from './project';
import type { GroupKind } from './types';

const ctx: TreeEditContext = { surface: 'groupRule' };

const cond = (path: string, value: string | number): DraftNode => ({
  kind: 'compare',
  operator: 'eq',
  left: { kind: 'attribute', source: 'user', path },
  right: { kind: 'literal', value },
});

/** The edited text, asserting the edit was accepted. */
function edited(source: string, edit: (doc: RuleDoc) => TreeEditResult): string {
  const result = edit(createDoc(source));
  if (!result.ok) throw new Error(`edit refused: ${result.reason}`);
  const applied = applyPatches(source, result.patches);
  if (!applied.ok) throw new Error('patches refused');
  return applied.text;
}

/** Join and return the text. */
const join = (source: string, path: number[], kind: GroupKind, draft: DraftNode): string =>
  edited(source, (doc) => joinWith(doc, ctx, path, kind, draft));

describe('joinWith — placements', () => {
  it('writes an empty document’s first clause', () => {
    expect(join('', [], 'all', cond('a', 1))).toBe('user.a == 1');
    expect(join('  ', [], 'any', cond('a', 1))).toBe('user.a == 1');
  });

  it('joins the implicit root’s one clause with either word', () => {
    expect(join('user.a == 1', [], 'all', cond('b', 2))).toBe('user.a == 1 && user.b == 2');
    expect(join('user.a == 1', [], 'any', cond('b', 2))).toBe('user.a == 1 || user.b == 2');
    expect(join('user.a == 1', [0], 'any', cond('b', 2))).toBe('user.a == 1 || user.b == 2');
  });

  it('appends to a group of the same kind, in its own spelling', () => {
    expect(join('user.a == 1 and user.b == 2', [], 'all', cond('c', 3))).toBe(
      'user.a == 1 and user.b == 2 and user.c == 3',
    );
  });

  it('places the draft right after a child of a group of the same kind', () => {
    expect(join('user.a == 1 || user.b == 2 || user.c == 3', [0], 'any', cond('d', 4))).toBe(
      'user.a == 1 || user.d == 4 || user.b == 2 || user.c == 3',
    );
  });

  it('wraps a whole group of the other kind, parenthesising the kept chain', () => {
    expect(join('user.a == 1 && user.b == 2', [], 'any', cond('c', 3))).toBe(
      '(user.a == 1 && user.b == 2) || user.c == 3',
    );
  });

  it('wraps just the block in a group of the other kind, in parentheses', () => {
    expect(join('user.a == 1 || user.b == 2', [1], 'all', cond('c', 3))).toBe(
      'user.a == 1 || (user.b == 2 && user.c == 3)',
    );
    expect(join('user.a == 1 && user.b == 2', [0], 'any', cond('c', 3))).toBe(
      '(user.a == 1 || user.c == 3) && user.b == 2',
    );
  });

  it('keeps the joined node exactly as written', () => {
    expect(join('user.a  ==  "x" AND user.b', [], 'any', cond('c', 3))).toBe(
      '(user.a  ==  "x" AND user.b) || user.c == 3',
    );
    expect(join('!(user.a == 1)', [0], 'all', cond('b', 2))).toBe('!(user.a == 1) && user.b == 2');
    expect(join('user.a ? true : false', [], 'all', cond('b', 2))).toBe(
      '(user.a ? true : false) && user.b == 2',
    );
  });

  it('refuses a node in a value slot, and a path to nothing', () => {
    const doc = createDoc('user.a == 1');
    expect(joinWith(doc, ctx, [0, 0], 'all', cond('b', 2))).toEqual({
      ok: false,
      reason: 'not-joinable',
    });
    expect(joinWith(doc, ctx, [3], 'all', cond('b', 2))).toEqual({
      ok: false,
      reason: 'no-such-node',
    });
  });
});

describe('joinWith — building mixed And and Or from nothing', () => {
  const membership: DraftNode = {
    kind: 'call',
    callee: 'isMemberOfAnyGroup',
    args: [
      { kind: 'literal', value: '00gFAKE000000000000A' },
      { kind: 'literal', value: '00gFAKE000000000000B' },
    ],
  };

  it('builds the admin’s example: Doctor and Dermatology, or one of two groups', () => {
    let text = join('', [], 'all', cond('title', 'Doctor'));
    text = join(text, [0], 'all', cond('department', 'Dermatology'));
    text = join(text, [], 'any', membership);
    expect(text).toBe(
      '(user.title == "Doctor" && user.department == "Dermatology") || isMemberOfAnyGroup("00gFAKE000000000000A", "00gFAKE000000000000B")',
    );
  });

  it('builds two nested groups joined by or, then nests that whole thing under and', () => {
    let text = join('', [], 'all', cond('a', 1));
    text = join(text, [], 'all', cond('b', 2));
    text = join(text, [], 'any', cond('c', 3));
    text = join(text, [1], 'all', cond('d', 4));
    expect(text).toBe('(user.a == 1 && user.b == 2) || (user.c == 3 && user.d == 4)');
    text = join(text, [], 'all', cond('e', 5));
    expect(text).toBe(
      '((user.a == 1 && user.b == 2) || (user.c == 3 && user.d == 4)) && user.e == 5',
    );
    const tree = projectTree(createDoc(text), 'groupRule');
    expect(tree.kind === 'group' && tree.connective).toBe('all');
  });
});

describe('planJoin', () => {
  const tree = (source: string) => projectTree(createDoc(source), 'groupRule');

  it('names where the new node lands for each placement', () => {
    expect(planJoin(tree(''), [], 'all')).toEqual({ mode: 'empty', landed: [0] });
    expect(planJoin(tree('user.a == 1'), [], 'any')).toMatchObject({ mode: 'wrap', landed: [1] });
    expect(planJoin(tree('user.a == 1 && user.b == 2'), [], 'all')).toMatchObject({
      mode: 'append',
      landed: [2],
    });
    expect(planJoin(tree('user.a == 1 && user.b == 2'), [0], 'all')).toMatchObject({
      mode: 'after',
      landed: [1],
    });
    expect(planJoin(tree('user.a == 1 && user.b == 2'), [1], 'any')).toMatchObject({
      mode: 'wrap',
      landed: [1, 1],
    });
  });
});

describe('joinWith — corpus property', () => {
  const GROUP_ID = '00gFAKE00000000000A1';
  const corpus = ruleCorpusExpressions();
  const subjects: EvaluationSubject[] = ruleCorpusUsers.slice(0, 12).map((user) => ({
    user,
    groups: corpusGroupsFor(user, [...corpus, `isMemberOfGroup("${GROUP_ID}")`]),
  }));
  const parsed = corpus.filter((source) => createDoc(source).parse.ok);
  const CLAUSE = cond('department', 'Engineering');

  it('parses, reads back, keeps outside bytes, and evaluates as intended', () => {
    const accepted = { empty: 0, append: 0, after: 0, wrap: 0 };
    for (const source of ['', ...parsed]) {
      const doc = createDoc(source);
      const tree = projectTree(doc, 'groupRule');
      const intent = intentOf(tree, source);
      for (const { node, path } of allNodes(tree)) {
        for (const kind of ['all', 'any'] as const) {
          const plan = planJoin(tree, path, kind);
          const result = joinWith(doc, ctx, path, kind, CLAUSE);
          if (!plan) {
            expect(result.ok, `${source} @ ${path.join('.')}`).toBe(false);
            continue;
          }
          if (!result.ok) continue;
          const applied = applyPatches(source, result.patches);
          expect(applied.ok).toBe(true);
          if (!applied.ok) continue;
          const text = applied.text;
          const where = `${kind} @ [${path.join('.')}] ${source}\n -> ${text}`;
          expect(createDoc(text).parse.ok, where).toBe(true);
          // The new node is where the plan says, and it is the draft.
          const after = projectTree(createDoc(text), 'groupRule');
          const landed = nodeAt(after, plan.landed);
          expect(landed && matchesDraft(landed, text, CLAUSE, 'groupRule'), where).toBe(true);
          // Bytes outside the joined node never change.
          if (plan.mode === 'wrap') {
            const target = nodeAt(tree, plan.path) ?? node;
            expect(text.startsWith(source.slice(0, target.span[0])), where).toBe(true);
            expect(text.endsWith(source.slice(target.span[1])), where).toBe(true);
          } else if (plan.mode !== 'empty') {
            for (const patch of result.patches) expect(patch.start, where).toBe(patch.end);
          }
          const want =
            plan.mode === 'empty'
              ? rewriteChildren(intent, [], () => [CLAUSE])
              : plan.mode === 'wrap'
                ? rewriteAt(intent, plan.path, (draft) => ({
                    kind: 'group',
                    connective: kind,
                    children: [draft, CLAUSE],
                  }))
                : rewriteChildren(intent, plan.groupPath, (kids) => [
                    ...kids.slice(0, plan.index),
                    CLAUSE,
                    ...kids.slice(plan.index),
                  ]);
          expect(outcomesOfText(text, subjects), where).toEqual(outcomesOf(astOf(want), subjects));
          accepted[plan.mode]++;
        }
      }
    }
    expect(accepted.empty).toBeGreaterThan(0);
    expect(accepted.append).toBeGreaterThan(10);
    expect(accepted.after).toBeGreaterThan(10);
    expect(accepted.wrap).toBeGreaterThan(10);
  });
});
