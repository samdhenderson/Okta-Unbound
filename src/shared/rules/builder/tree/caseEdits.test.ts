/**
 * Tests for "ignore case" as a tree edit: which text tests it applies to, the
 * text turning it on and off writes, and — over the fixture corpus — that the
 * result evaluates the same as the fold or unwrap it is meant to be, written
 * independently of the edit.
 */
import { describe, expect, it, vi } from 'vitest';

// The evaluator logs a reason code per unevaluable answer; the corpus earns many.
vi.mock('../../../utils/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import {
  corpusGroupsFor,
  ruleCorpusExpressions,
  ruleCorpusUsers,
} from '../../../../test/factories/ruleCorpus';
import { outcomesOfText, type EvaluationSubject } from '../../../../test/factories/treeIntent';
import { tryEvaluateRuleExpression } from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import { quoteLiteral } from '../../literal';
import { createDoc, type RuleDoc } from '../document';
import { applyPatches } from '../patch';
import { ignoreCaseOf, setIgnoreCase } from './caseEdits';
import { unwrapImplicit } from './draft';
import type { TreeEditContext, TreeEditResult } from './editKit';
import { allNodes, nodeAt } from './navigate';
import { projectTree } from './project';
import type { TreeNode } from './types';

const ctx: TreeEditContext = { surface: 'groupRule' };

/** The edited text, asserting the edit was accepted. */
function edited(source: string, edit: (doc: RuleDoc) => TreeEditResult): string {
  const result = edit(createDoc(source));
  if (!result.ok) throw new Error(`edit refused: ${result.reason}`);
  const applied = applyPatches(source, result.patches);
  if (!applied.ok) throw new Error('patches refused');
  return applied.text;
}

/** The state of the source's single clause. */
const stateOf = (source: string) =>
  ignoreCaseOf(unwrapImplicit(projectTree(createDoc(source), 'groupRule')));

const on = (source: string, path = [0]) =>
  edited(source, (doc) => setIgnoreCase(doc, ctx, path, true));
const off = (source: string, path = [0]) =>
  edited(source, (doc) => setIgnoreCase(doc, ctx, path, false));

const user = (department: string): OktaUser => ({
  id: '00uFAKECASE',
  status: 'ACTIVE',
  profile: {
    login: 'case@example.com',
    email: 'case@example.com',
    firstName: 'Case',
    lastName: 'Fold',
    department,
  },
});

describe('ignoreCaseOf', () => {
  it.each([
    ['String.toLowerCase(user.department) == "engineering"', 'on'],
    ['"engineering" != String.toLowerCase(user.department)', 'on'],
    ['String.startsWith(String.toLowerCase(user.title), "dev")', 'on'],
    ['user.department == "Engineering"', 'off'],
    ['String.toLowerCase(user.department) == "Engineering"', 'off'],
    ['user.department != ""', 'off'],
    ['String.stringContains(user.title, "Dev")', 'off'],
  ])('%s is %s', (source, state) => {
    expect(stateOf(source)).toBe(state);
  });

  it.each([
    'user.department == null',
    'user.headcount == 4',
    'user.department < "M"',
    'String.len(user.department) == 4',
    '"a" == "b"',
    'isMemberOfGroup("00gFAKE1")',
    'Arrays.contains(user.roles, "admin")',
    'String.startsWith(user.title, user.department)',
    'frobnicate(user.title) == "x"',
  ])('does not apply to %s', (source) => {
    expect(stateOf(source)).toBeUndefined();
  });
});

describe('setIgnoreCase', () => {
  it('wraps the attribute in String.toLowerCase and lowercases the literal', () => {
    expect(on('user.department == "Engineering"')).toBe(
      'String.toLowerCase(user.department) == "engineering"',
    );
  });

  it('writes the text first and keeps the operator', () => {
    expect(on('"Engineering" != user.department')).toBe(
      'String.toLowerCase(user.department) != "engineering"',
    );
  });

  it('keeps a computed key computed, re-quoted canonically', () => {
    expect(on(`user['department'] == 'Engineering'`)).toBe(
      'String.toLowerCase(user["department"]) == "engineering"',
    );
  });

  it('unwraps an outer String.toLowerCase, keeping the literal as written', () => {
    expect(off('String.toLowerCase(user.department) != "engineering"')).toBe(
      'user.department != "engineering"',
    );
  });

  it('folds inside a String.startsWith call, and unwraps it again', () => {
    const folded = on('!String.startsWith(user.title, "Dev")', [0, 0]);
    expect(folded).toBe('!String.startsWith(String.toLowerCase(user.title), "dev")');
    expect(off(folded, [0, 0])).toBe('!String.startsWith(user.title, "dev")');
  });

  it('lowercases the literal of already-wrapped text without wrapping it twice', () => {
    expect(on('String.toLowerCase(user.department) == "Engineering"')).toBe(
      'String.toLowerCase(user.department) == "engineering"',
    );
  });

  it('touches only the test it is asked about', () => {
    expect(on('user.title == "VP" && user.department == "Sales"', [1])).toBe(
      'user.title == "VP" && String.toLowerCase(user.department) == "sales"',
    );
  });

  it('changes nothing when the test is already in the state asked for', () => {
    const source = 'user.department == "Engineering"';
    expect(setIgnoreCase(createDoc(source), ctx, [0], false)).toEqual({ ok: true, patches: [] });
  });

  it.each([
    'user.headcount == 4',
    'user.department == null',
    'user.department < "M"',
    'String.len(user.department) == 4',
    'isMemberOfGroup("00gFAKE1")',
    'Arrays.contains(user.roles, "admin")',
  ])('refuses %s, whose subject is not case-foldable', (source) => {
    expect(setIgnoreCase(createDoc(source), ctx, [0], true)).toEqual({
      ok: false,
      reason: 'not-case-foldable',
    });
  });

  it('refuses a number-typed attribute when the schema types it', () => {
    const typed: TreeEditContext = {
      surface: 'groupRule',
      schema: (_source, path) => (path === 'costCenter' ? 'number' : undefined),
    };
    expect(setIgnoreCase(createDoc('user.costCenter == "12"'), typed, [0], true)).toEqual({
      ok: false,
      reason: 'not-case-foldable',
    });
  });

  it('evaluates as a case-insensitive comparison: every casing matches once folded', () => {
    const source = 'user.department == "Engineering"';
    const folded = on(source);
    for (const department of ['Engineering', 'engineering', 'ENGINEERING', 'eNgInEeRiNg']) {
      expect(tryEvaluateRuleExpression(folded, user(department))).toBe('match');
    }
    expect(tryEvaluateRuleExpression(folded, user('Engineers'))).toBe('no-match');
    expect(tryEvaluateRuleExpression(source, user('ENGINEERING'))).toBe('no-match');
  });
});

// ---------------------------------------------------------------------------
// Corpus property: the fold or unwrap evaluates as written independently.
// ---------------------------------------------------------------------------

const corpus = ruleCorpusExpressions();
const subjects: EvaluationSubject[] = ruleCorpusUsers.map((corpusUser) => ({
  user: corpusUser,
  groups: corpusGroupsFor(corpusUser, corpus),
}));
const parsed = corpus.filter((source) => createDoc(source).parse.ok);

const textOf = (node: TreeNode, source: string): string => source.slice(node.span[0], node.span[1]);
const isFolded = (node: TreeNode): node is Extract<TreeNode, { kind: 'call' }> =>
  node.kind === 'call' && node.name === 'String.toLowerCase' && node.args.length === 1;

/**
 * What toggling should write, built from source slices rather than the printer:
 * on, `String.toLowerCase(text)` (or the folded text as is) against the literal
 * in lower case; off, the folded text's argument against the literal as written.
 */
function expectedToggle(node: TreeNode, source: string, turnOn: boolean): string {
  const [subject, literal] =
    node.kind === 'compare'
      ? node.right.kind === 'literal' && typeof node.right.value === 'string'
        ? [node.left, node.right]
        : [node.right, node.left]
      : node.kind === 'call'
        ? [node.args[0], node.args[1]]
        : [node, node];
  if (literal.kind !== 'literal' || typeof literal.value !== 'string') {
    throw new Error('not a foldable shape');
  }
  let text: string;
  let value: string;
  if (turnOn) {
    text = isFolded(subject)
      ? textOf(subject, source)
      : `String.toLowerCase(${textOf(subject, source)})`;
    const quoted = quoteLiteral(literal.value.toLowerCase());
    if (!quoted.ok) throw new Error('unquotable literal');
    value = quoted.text;
  } else {
    if (!isFolded(subject)) throw new Error('unwrap of unfolded text');
    text = `(${textOf(subject.args[0], source)})`;
    value = textOf(literal, source);
  }
  const rebuilt =
    node.kind === 'compare'
      ? `${text} ${node.operator === 'eq' ? '==' : '!='} ${value}`
      : `${(node as Extract<TreeNode, { kind: 'call' }>).callee}(${text}, ${value})`;
  return source.slice(0, node.span[0]) + `(${rebuilt})` + source.slice(node.span[1]);
}

describe('setIgnoreCase — corpus property', () => {
  it('folds and unwraps to text that evaluates as the intended rewrite for every user', () => {
    let folded = 0;
    let unwrapped = 0;
    for (const source of parsed) {
      const doc = createDoc(source);
      const root = projectTree(doc, 'groupRule');
      for (const { node, path } of allNodes(root)) {
        const state = ignoreCaseOf(node);
        if (!state) continue;
        for (const turnOn of state === 'on' ? [false] : [true]) {
          const label = `${turnOn ? 'fold' : 'unwrap'} ${textOf(node, source)} in ${source}`;
          const result = setIgnoreCase(doc, ctx, path, turnOn);
          expect(result.ok, label).toBe(true);
          if (!result.ok) continue;
          const applied = applyPatches(source, result.patches);
          expect(applied.ok, label).toBe(true);
          if (!applied.ok) continue;
          // Bytes outside the test's extent never move.
          expect(applied.text.startsWith(source.slice(0, node.span[0])), label).toBe(true);
          expect(applied.text.endsWith(source.slice(node.span[1])), label).toBe(true);
          expect(createDoc(applied.text).parse.ok, label).toBe(true);
          expect(outcomesOfText(applied.text, subjects), label).toEqual(
            outcomesOfText(expectedToggle(node, source, turnOn), subjects),
          );
          // A fold reads back as on; an unwrap as off.
          const after = nodeAt(projectTree(createDoc(applied.text), 'groupRule'), path);
          expect(after && ignoreCaseOf(after), label).toBe(turnOn ? 'on' : 'off');
          if (turnOn) folded++;
          else unwrapped++;
        }
      }
    }
    expect(folded).toBeGreaterThan(50);
    expect(unwrapped).toBeGreaterThan(0);
  });
});
