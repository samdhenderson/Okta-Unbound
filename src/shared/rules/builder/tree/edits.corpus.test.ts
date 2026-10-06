/**
 * Corpus property for the expression tree's edits: for every edit at every
 * applicable node of every parseable fixture, the patched text parses and the
 * evaluator gives every fixture user the same answer for it as for the
 * intended tree — built directly as a jsep AST, not through the printer.
 * Deletions never add a parenthesis.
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
  intentAt,
  intentChildren,
  intentOf,
  outcomesOf,
  outcomesOfText,
  rewriteAt,
  rewriteChildren,
  type EvaluationSubject,
} from '../../../../test/factories/treeIntent';
import {
  acceptsArgCount,
  FUNCTION_CATALOG,
  type CatalogName,
  type CatalogParam,
} from '../../dialect/catalog';
import { createDoc, type RuleDoc } from '../document';
import { applyPatches } from '../patch';
import type { DraftNode } from './draft';
import type { TreeEditContext, TreeEditResult } from './editKit';
import { changeFunction, replaceNode, setArg, setConnective, toggleNot } from './edits';
import { insertPart, movePart, removePart } from './concatEdits';
import { insertChild, insertGroup, insertMembership, unwrapGroup, wrapInGroup } from './groupEdits';
import { deleteNode, move, moveInto, moveOut } from './moveEdits';
import { allNodes, childrenOf, nodeAt } from './navigate';
import { projectTree } from './project';
import type { NodePath, TreeNode, TreeType } from './types';

const ctx: TreeEditContext = { surface: 'groupRule' };
const GROUP_ID = '00gFAKE00000000000A1';
const corpus = ruleCorpusExpressions();
const subjects: EvaluationSubject[] = ruleCorpusUsers.slice(0, 12).map((user) => ({
  user,
  groups: corpusGroupsFor(user, [...corpus, `isMemberOfGroup("${GROUP_ID}")`]),
}));
const parsed = corpus.filter((source) => createDoc(source).parse.ok);

const condition = (path: string, value: string): DraftNode => ({
  kind: 'compare',
  operator: 'eq',
  left: { kind: 'attribute', source: 'user', path },
  right: { kind: 'literal', value },
});
const CLAUSE = condition('department', 'Engineering');
const OTHER = condition('city', 'Berlin');

/** Same-signature function swaps, so the intended call keeps every argument. */
const SWAPS: Readonly<Record<string, string>> = {
  'String.toLowerCase': 'String.toUpperCase',
  'String.toUpperCase': 'String.toLowerCase',
  'String.startsWith': 'String.endsWith',
  'String.endsWith': 'String.stringContains',
  'String.stringContains': 'String.startsWith',
  'String.substringBefore': 'String.substringAfter',
  'String.substringAfter': 'String.substringBefore',
  isMemberOfGroupName: 'isMemberOfGroup',
  isMemberOfAnyGroup: 'isMemberOfAnyGroupName',
};

/** Whether an argument of a type fits the parameter at a position, variadic runs repeating. */
function argFits(type: TreeType, params: readonly CatalogParam[], index: number): boolean {
  const fixed = params.filter((param) => !param.variadic);
  const run = params.filter((param) => param.variadic);
  const param = index < fixed.length ? fixed[index] : run[(index - fixed.length) % run.length];
  if (!param) return false;
  if (type === 'unknown') return true;
  return param.type === 'any' ? type !== 'array' : param.type === type;
}

/** Accepted-edit counts per edit name, to prove each property ran. */
const accepted = new Map<string, number>();

/** How many nodes of a text are parenthesised. */
function parenthesisedCount(text: string): number {
  return allNodes(projectTree(createDoc(text), 'groupRule')).filter(
    ({ node }) => node.span[0] !== node.inner[0] || node.span[1] !== node.inner[1],
  ).length;
}

/**
 * Check one edit: refused, or a parseable text that evaluates as the intent.
 * Returns the patched text when accepted.
 */
function check(
  name: string,
  source: string,
  result: TreeEditResult,
  intent: DraftNode,
): string | undefined {
  if (!result.ok) return undefined;
  const applied = applyPatches(source, result.patches);
  expect(applied.ok, `${name}: ${source}`).toBe(true);
  if (!applied.ok) return undefined;
  const text = applied.text;
  const doc = createDoc(text);
  expect(doc.parse.ok || doc.parse.reasonCode === 'empty', `${name}: ${source}\n -> ${text}`).toBe(
    true,
  );
  expect(outcomesOfText(text, subjects), `${name}: ${source}\n -> ${text}`).toEqual(
    outcomesOf(astOf(intent), subjects),
  );
  accepted.set(name, (accepted.get(name) ?? 0) + 1);
  return text;
}

/** The paths of every node, with the tree and intent of one source. */
function cases(): { source: string; doc: RuleDoc; tree: TreeNode; intent: DraftNode }[] {
  return parsed.map((source) => {
    const doc = createDoc(source);
    const tree = projectTree(doc, 'groupRule');
    return { source, doc, tree, intent: intentOf(tree, source) };
  });
}

const parentOf = (path: NodePath): NodePath => path.slice(0, -1);
const last = (path: NodePath): number => path[path.length - 1];
const isGroup = (node: TreeNode | undefined): boolean => node?.kind === 'group' && !node.implicit;

describe('tree edits — corpus property', () => {
  it('has a broad corpus to edit', () => {
    expect(parsed.length).toBeGreaterThan(150);
  });

  it('delete ≡ the parent without that child, and never adds a parenthesis', () => {
    for (const { source, doc, tree, intent } of cases()) {
      for (const { path } of allNodes(tree)) {
        const want =
          path.length === 0
            ? ({ kind: 'group', connective: 'all', children: [] } as DraftNode)
            : rewriteChildren(intent, parentOf(path), (kids) =>
                kids.filter((_, i) => i !== last(path)),
              );
        const text = check('delete', source, deleteNode(doc, ctx, path), want);
        if (text !== undefined) {
          expect(parenthesisedCount(text), `${source}\n -> ${text}`).toBeLessThanOrEqual(
            parenthesisedCount(source),
          );
        }
      }
    }
  });

  it('toggleNot ≡ !(node), or the operand of a negation', () => {
    for (const { source, doc, tree, intent } of cases()) {
      for (const { node, path } of allNodes(tree)) {
        const want = rewriteAt(intent, path, (draft) =>
          draft.kind === 'not' ? draft.operand : { kind: 'not', operand: draft },
        );
        check(
          'toggleNot',
          source,
          toggleNot(doc, ctx, path),
          node.kind === 'group' && node.implicit ? intent : want,
        );
      }
    }
  });

  it('replaceNode ≡ the tree with that node replaced', () => {
    for (const { source, doc, tree, intent } of cases()) {
      for (const { path } of allNodes(tree)) {
        check(
          'replaceNode',
          source,
          replaceNode(doc, ctx, path, OTHER),
          rewriteAt(intent, path, () => OTHER),
        );
      }
    }
  });

  it('setArg and changeFunction ≡ the call with that argument or callee', () => {
    for (const { source, doc, tree, intent } of cases()) {
      for (const { node, path } of allNodes(tree)) {
        if (node.kind !== 'call') continue;
        if (node.args.length > 0) {
          const value: DraftNode = { kind: 'literal', value: 'Engineering' };
          check(
            'setArg',
            source,
            setArg(doc, ctx, path, 0, value),
            rewriteAt(intent, [...path, 0], () => value),
          );
        }
        const swap = SWAPS[node.callee];
        const target = swap === undefined ? undefined : FUNCTION_CATALOG[swap as CatalogName];
        // With a full argument list every argument is kept; a short one gains
        // empty slots, which the example tests pin.
        if (
          swap &&
          target?.kind === 'function' &&
          acceptsArgCount(target.params, node.args.length) &&
          node.args.every((arg, k) => argFits(arg.type, target.params, k))
        ) {
          check(
            'changeFunction',
            source,
            changeFunction(doc, ctx, path, swap),
            rewriteAt(intent, path, (draft) =>
              draft.kind === 'call' ? { ...draft, callee: swap } : draft,
            ),
          );
        }
      }
    }
  });

  it('insertChild, insertGroup and insertMembership ≡ the group with the new child', () => {
    for (const { source, doc, tree, intent } of cases()) {
      for (const { node, path } of allNodes(tree)) {
        if (node.kind !== 'group') continue;
        const insertAt = (index: number, child: DraftNode): DraftNode =>
          rewriteChildren(intent, path, (kids) => [
            ...kids.slice(0, index),
            child,
            ...kids.slice(index),
          ]);
        for (let index = 0; index <= node.children.length; index++) {
          check(
            'insertChild',
            source,
            insertChild(doc, ctx, path, index, CLAUSE),
            insertAt(index, CLAUSE),
          );
        }
        const end = node.children.length;
        for (const kind of ['all', 'any'] as const) {
          const group: DraftNode = { kind: 'group', connective: kind, children: [CLAUSE, OTHER] };
          check(
            'insertGroup',
            source,
            insertGroup(doc, ctx, path, end, kind, [CLAUSE, OTHER]),
            insertAt(end, group),
          );
        }
        const membership: DraftNode = {
          kind: 'call',
          callee: 'isMemberOfGroup',
          args: [{ kind: 'literal', value: GROUP_ID }],
        };
        check(
          'insertMembership',
          source,
          insertMembership(doc, ctx, path, 0, [GROUP_ID]),
          insertAt(0, membership),
        );
      }
    }
  });

  it('setConnective, wrapInGroup and unwrapGroup ≡ the regrouped tree', () => {
    for (const { source, doc, tree, intent } of cases()) {
      for (const { node, path } of allNodes(tree)) {
        if (node.kind !== 'group' || node.implicit) continue;
        const other = node.connective === 'all' ? 'any' : 'all';
        check(
          'setConnective',
          source,
          setConnective(doc, ctx, path, other),
          rewriteAt(intent, path, (draft) =>
            draft.kind === 'group' ? { ...draft, connective: other } : draft,
          ),
        );
        for (let i = 0; i + 1 < node.children.length; i++) {
          for (const kind of ['all', 'any'] as const) {
            const want = rewriteChildren(intent, path, (kids) => [
              ...kids.slice(0, i),
              { kind: 'group', connective: kind, children: kids.slice(i, i + 2) },
              ...kids.slice(i + 2),
            ]);
            check(
              'wrapInGroup',
              source,
              wrapInGroup(
                doc,
                ctx,
                [
                  [...path, i],
                  [...path, i + 1],
                ],
                kind,
              ),
              want,
            );
          }
        }
        if (path.length > 0 && isGroup(nodeAt(tree, parentOf(path)))) {
          const want = rewriteChildren(intent, parentOf(path), (kids) => [
            ...kids.slice(0, last(path)),
            ...intentChildren(intentAt(intent, path)),
            ...kids.slice(last(path) + 1),
          ]);
          check('unwrapGroup', source, unwrapGroup(doc, ctx, path), want);
        }
      }
    }
  });

  it('move, moveInto and moveOut ≡ the tree with the node relocated', () => {
    for (const { source, doc, tree, intent } of cases()) {
      for (const { path } of allNodes(tree)) {
        if (path.length === 0) continue;
        const parent = nodeAt(tree, parentOf(path));
        const i = last(path);
        for (const direction of ['up', 'down'] as const) {
          const j = direction === 'up' ? i - 1 : i + 1;
          const want = rewriteChildren(intent, parentOf(path), (kids) =>
            kids.map((kid, k) => (k === i ? kids[j] : k === j ? kids[i] : kid)),
          );
          if (j >= 0 && parent && j < childrenOf(parent).length) {
            check('move', source, move(doc, ctx, path, direction), want);
          }
        }
        if (!isGroup(parent) || !parent) continue;
        childrenOf(parent).forEach((sibling, j) => {
          if (j === i || !isGroup(sibling)) return;
          const want = rewriteChildren(intent, parentOf(path), (kids) =>
            kids
              .map((kid, k) =>
                k === j && kid.kind === 'group'
                  ? { ...kid, children: [...kid.children, kids[i]] }
                  : kid,
              )
              .filter((_, k) => k !== i),
          );
          check('moveInto', source, moveInto(doc, ctx, path, [...parentOf(path), j]), want);
        });
        const groupPath = parentOf(path);
        if (groupPath.length > 0 && isGroup(nodeAt(tree, parentOf(groupPath)))) {
          const g = last(groupPath);
          const want = rewriteChildren(intent, parentOf(groupPath), (kids) => [
            ...kids.slice(0, g),
            rewriteChildren(kids[g], [], (inner) => inner.filter((_, k) => k !== i)),
            intentAt(intent, path),
            ...kids.slice(g + 1),
          ]);
          check('moveOut', source, moveOut(doc, ctx, path), want);
        }
      }
    }
  });

  it('insertPart, removePart and movePart ≡ the concatenation with that part changed', () => {
    const part: DraftNode = { kind: 'literal', value: '-' };
    for (const { source, doc, tree, intent } of cases()) {
      for (const { node, path } of allNodes(tree)) {
        if (node.kind !== 'concat') continue;
        const n = node.parts.length;
        for (let index = 0; index <= n; index++) {
          check(
            'insertPart',
            source,
            insertPart(doc, ctx, path, index, part),
            rewriteChildren(intent, path, (kids) => [
              ...kids.slice(0, index),
              part,
              ...kids.slice(index),
            ]),
          );
        }
        for (let index = 0; index < n; index++) {
          check(
            'removePart',
            source,
            removePart(doc, ctx, path, index),
            rewriteChildren(intent, path, (kids) => kids.filter((_, k) => k !== index)),
          );
          for (const direction of ['up', 'down'] as const) {
            const j = direction === 'up' ? index - 1 : index + 1;
            if (j < 0 || j >= n) continue;
            check(
              'movePart',
              source,
              movePart(doc, ctx, path, index, direction),
              rewriteChildren(intent, path, (kids) =>
                kids.map((kid, k) => (k === index ? kids[j] : k === j ? kids[index] : kid)),
              ),
            );
          }
        }
      }
    }
  });

  it('ran every edit over the corpus', () => {
    for (const name of [
      'delete',
      'toggleNot',
      'replaceNode',
      'setArg',
      'changeFunction',
      'insertChild',
      'insertGroup',
      'insertMembership',
      'setConnective',
      'wrapInGroup',
      'unwrapGroup',
      'move',
      'moveInto',
      'moveOut',
      'insertPart',
      'removePart',
      'movePart',
    ]) {
      expect(accepted.get(name) ?? 0, name).toBeGreaterThan(10);
    }
  });
});
