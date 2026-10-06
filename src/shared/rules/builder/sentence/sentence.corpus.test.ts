/**
 * Corpus property for the sentence lens, mirroring `tree/edits.corpus.test`:
 * over every parseable fixture of the rule corpus,
 *
 * (a) every row projects once — none lost, none duplicated;
 * (b) every intent's result re-projects to the lens the intent promised;
 * (c) every patch lies inside the region the intent edits, so every byte
 *     outside it is carried through unchanged;
 * (d) the result parses, and for the meaning-preserving intents — a row
 *     moved within its group, a row duplicated in an all group, contains →
 *     not contains → contains — the evaluator gives every fixture user the
 *     same answer as for the original.
 */
import { describe, expect, it, vi } from 'vitest';

// The evaluator logs a reason code per unevaluable answer; the corpus earns thousands.
vi.mock('../../../utils/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { leafCount, rowPaths } from '../../../../test/factories/sentence';
import {
  checkIntent,
  expectSameVerdict,
  region,
  rootOf,
  rowsOf,
  sentenceCases,
  type AcceptedCounts,
  type SentenceCase,
} from '../../../../test/factories/sentenceCorpus';
import { createDoc } from '../document';
import { applyPatches } from '../patch';
import { allNodes, nodeAt } from '../tree/navigate';
import type { NodePath } from '../tree/types';
import { offeredOperators } from './availability';
import { allPlaced, findGroup, findRow, samePath, type SentenceEditResult } from './editKit';
import { groupWithNext, setGroupMode, ungroup } from './groupIntents';
import { moveRow } from './moveIntents';
import { OPERATORS } from './operators';
import { duplicate, setOperator } from './rowIntents';
import { summarizeRow } from './summary';
import type { GroupMode, Sentence, SentenceGroup } from './types';

const ctx = { surface: 'groupRule' } as const;
const cases = sentenceCases();
const accepted: AcceptedCounts = new Map();
const check = (
  name: string,
  c: SentenceCase,
  result: SentenceEditResult,
  within: readonly [number, number],
) => checkIntent(accepted, name, c, result, within);
const sameVerdict = (c: SentenceCase, text: string, name: string) =>
  expectSameVerdict(c, text, name);

/** The group whose rows the tree group at a path holds. */
const groupHolding = (sentence: Sentence, container: NodePath) =>
  allPlaced(sentence)
    .map(({ item }) => item)
    .find(
      (item): item is SentenceGroup =>
        item.kind === 'group' &&
        item.container !== undefined &&
        samePath(item.container, container),
    );

/**
 * A group's mode as its tree group is written: a `none` read over an `||`
 * group (`!` around it) holds an `any` group — an `any` group made under a `!`
 * re-reads as `none` of its rows, which is the same thing.
 */
const modeRead = (group: SentenceGroup): GroupMode =>
  group.mode === 'none' && group.container !== undefined && !samePath(group.path, group.container)
    ? 'any'
    : group.mode;

describe('sentence lens — corpus property', () => {
  it('has a broad corpus to read', () => {
    expect(cases.length).toBeGreaterThan(150);
  });

  it('(a) projects every row once: every child of every group is a row, and no path repeats', () => {
    for (const { source, tree, sentence } of cases) {
      const paths = rowPaths(sentence).map((path) => path.join('.'));
      expect(new Set(paths).size, source).toBe(paths.length);
      const promoted = sentence.shape === 'condition' && sentence.root.path.length > 0;
      for (const { node, path } of allNodes(tree)) {
        if (node.kind !== 'group') continue;
        node.children.forEach((_, i) => {
          const child = [...path, i];
          if (
            promoted &&
            sentence.shape === 'condition' &&
            child.join('.') === sentence.root.path.join('.')
          )
            return;
          expect(paths, `${source} @ ${child.join('.')}`).toContain(child.join('.'));
        });
      }
      for (const path of rowPaths(sentence)) expect(nodeAt(tree, path), source).toBeDefined();
    }
  });

  it('(b, c) setOperator re-reads as the operator chosen, touching only the row', () => {
    for (const c of cases) {
      for (const { item, parent } of rowsOf(c.sentence)) {
        if (item.kind !== 'condition') continue;
        // A condition alone under a `!` re-reads with it as the inverse operator.
        const lone = parent?.mode === 'none' && parent.container === undefined ? parent : undefined;
        for (const operator of offeredOperators(item.type, ctx)) {
          const done = check(
            'setOperator',
            c,
            setOperator(c.doc, ctx, item.path, operator),
            region(c.tree, item.path),
          );
          if (!done) continue;
          const row = findRow(done.sentence, item.path)?.item;
          const absorbed = lone && findRow(done.sentence, lone.path)?.item;
          const read =
            row?.kind === 'condition'
              ? row.operator
              : absorbed?.kind === 'condition'
                ? OPERATORS[absorbed.operator].inverse
                : undefined;
          expect(read, `${c.source} -> ${done.text}`).toBe(operator);
        }
      }
    }
  });

  it('(d) contains → not contains → contains keeps every verdict', () => {
    for (const c of cases) {
      for (const { item } of rowsOf(c.sentence)) {
        if (item.kind !== 'condition' || item.operator !== 'contains') continue;
        const there = check(
          'notContains',
          c,
          setOperator(c.doc, ctx, item.path, 'notContains'),
          region(c.tree, item.path),
        );
        if (!there) continue;
        const back = setOperator(createDoc(there.text), ctx, item.path, 'contains');
        expect(back.ok, c.source).toBe(true);
        if (!back.ok) continue;
        const applied = applyPatches(there.text, back.patches);
        if (!applied.ok) throw new Error('patches refused');
        sameVerdict(c, applied.text, 'contains round trip');
        accepted.set('containsRoundTrip', (accepted.get('containsRoundTrip') ?? 0) + 1);
      }
    }
  });

  it('(b, c) setGroupMode re-reads the group in the mode chosen, its rows kept', () => {
    for (const c of cases) {
      for (const { item } of allPlaced(c.sentence)) {
        if (item.kind !== 'group' || item.container === undefined || item.implicit) continue;
        for (const mode of ['all', 'any', 'none'] as GroupMode[]) {
          if (mode === item.mode) continue;
          const done = check(
            'setGroupMode',
            c,
            setGroupMode(c.doc, ctx, item.path, mode),
            region(c.tree, item.path),
          );
          if (!done) continue;
          // The root is wherever the new root is; `none` is the `!` written at
          // the group's path; all and any are the tree group left at that path.
          const root = rootOf(c.sentence) === item;
          const group = root
            ? rootOf(done.sentence)
            : mode === 'none'
              ? findGroup(done.sentence, item.path)?.item
              : groupHolding(done.sentence, item.path);
          const read = group && (root || mode === 'none' ? group.mode : modeRead(group));
          expect(read, `${c.source} -> ${done.text}`).toBe(mode);
          expect(group?.children.length).toBe(item.children.length);
          expect(leafCount(done.sentence)).toBe(leafCount(c.sentence));
        }
      }
    }
  });

  it('(b, c) groupWithNext and ungroup regroup without losing a row', () => {
    for (const c of cases) {
      for (const { item, parent, index } of rowsOf(c.sentence)) {
        const outer = parent?.container ?? parent?.path ?? [];
        const grouped = check(
          'groupWithNext',
          c,
          groupWithNext(c.doc, ctx, item.path),
          region(c.tree, outer),
        );
        if (grouped && parent) {
          const want = parent.mode === 'all' ? 'any' : 'all';
          const next = parent.children[index + 1];
          // The two being the whole group, its own connective changed instead.
          const whole = parent.children.length === 2 && parent.container !== undefined;
          const group = whole
            ? groupHolding(grouped.sentence, parent.container ?? [])
            : findGroup(grouped.sentence, item.path)?.item;
          expect(group && modeRead(group), `${c.source} -> ${grouped.text}`).toBe(want);
          expect(group?.children.map(summarizeRow)).toEqual([item, next].map(summarizeRow));
          expect(leafCount(grouped.sentence)).toBe(leafCount(c.sentence));
        }
        if (item.kind !== 'group') continue;
        const flat = check(
          'ungroup',
          c,
          ungroup(c.doc, ctx, item.path),
          region(c.tree, parent?.path ?? []),
        );
        if (flat)
          expect(leafCount(flat.sentence), `${c.source} -> ${flat.text}`).toBe(
            leafCount(c.sentence),
          );
      }
    }
  });

  it('(b, c, d) duplicate adds a copy right after the row, and keeps every verdict in an all group', () => {
    for (const c of cases) {
      for (const { item, parent, index } of rowsOf(c.sentence)) {
        if (!parent) continue;
        const done = check(
          'duplicate',
          c,
          duplicate(c.doc, ctx, item.path),
          region(c.tree, parent.path),
        );
        if (!done) continue;
        expect(leafCount(done.sentence), `${c.source} -> ${done.text}`).toBe(
          leafCount(c.sentence) + leafCount(item),
        );
        // Only a condition is idempotent under &&: a value row standing where a
        // condition goes (`user.department`) is not a boolean, and the
        // evaluator declines it alone but reads it inside `&&`.
        const boolean = item.kind !== 'value' && item.kind !== 'kept';
        if (boolean && parent.mode === 'all' && parent.container !== undefined) {
          const copy = findGroup(done.sentence, parent.path)?.item.children[index + 1];
          expect(copy && summarizeRow(copy)).toEqual(summarizeRow(item));
          sameVerdict(c, done.text, 'duplicate');
        }
      }
    }
  });

  it('(b, c, d) Alt+↑/↓ keeps every row, and a move within a group keeps every verdict', () => {
    for (const c of cases) {
      for (const { item, parent } of rowsOf(c.sentence)) {
        if (!parent) continue;
        for (const direction of ['up', 'down'] as const) {
          const result = moveRow(c.doc, ctx, item.path, direction);
          const done = check('moveRow', c, result, region(c.tree, []));
          if (!done || !result.ok) continue;
          expect(leafCount(done.sentence), `${c.source} -> ${done.text}`).toBe(
            leafCount(c.sentence),
          );
          const moved = rowsOf(done.sentence).some(
            (placed) =>
              JSON.stringify(summarizeRow(placed.item)) === JSON.stringify(summarizeRow(item)),
          );
          expect(moved, `${c.source} -> ${done.text}`).toBe(true);
          if (result.status.code === 'moved-up' || result.status.code === 'moved-down') {
            expect(
              result.patches.every(
                (p) => p.start >= region(c.tree, parent.container ?? parent.path)[0],
              ),
            ).toBe(true);
            sameVerdict(c, done.text, 'moveRow within a group');
            accepted.set('moveWithin', (accepted.get('moveWithin') ?? 0) + 1);
          }
        }
      }
    }
  });

  it('ran every intent over the corpus', () => {
    for (const name of [
      'setOperator',
      'notContains',
      'containsRoundTrip',
      'setGroupMode',
      'groupWithNext',
      'ungroup',
      'duplicate',
      'moveRow',
      'moveWithin',
    ]) {
      expect(accepted.get(name) ?? 0, name).toBeGreaterThan(5);
    }
  });
});
