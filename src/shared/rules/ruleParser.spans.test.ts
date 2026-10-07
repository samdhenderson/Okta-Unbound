/**
 * @module shared/rules/ruleParser.spans.test
 * @description Pins the span plugin: every node's span re-parses to that node,
 * parenthesised nodes record their parentheses, error offsets land in the
 * untrimmed text, and the evaluator's memoised parse is untouched.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type jsep from 'jsep';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { parseRuleExpression, type RuleUnevaluableReason } from '../ruleEvaluator';
import {
  MAX_EXPRESSION_LENGTH,
  parseOktaExpression,
  parseRuleSource,
  spanOf,
  type RuleParseFailureReason,
  type Span,
  type SpannedExpression,
} from './ruleParser';

/** Fake rule expressions covering every construct the span plugin must see. */
const EXPRESSIONS: readonly string[] = [
  'user.department == "Engineering"',
  'user.a eq "x" and user.b ne "y" or user.c == \'z\'',
  'user.a == "x" AND user.b == "y" OR NOT user.c',
  'user.a && user.b || !user.c',
  'user.a == "x" && user.b == "y" && user.c == "z"',
  'not user.isContractor',
  'NOT user.isContractor',
  '!(user.a == "x")',
  'not (user.a == "x" or user.b == "y")',
  '! ! user.a',
  '((user.a == "x"))',
  '(((user.a)))',
  '(user.a == "x") && ((user.b == "y") || (user.c == "z"))',
  '( user.a ) and ( user.b )',
  'user.level > 3 and user.level <= -2.5',
  'user.score >= .5',
  'user.x == 10',
  '-1 < user.n',
  '1e3 == user.n',
  'user.n == - 4',
  'user.path == "C:\\temp\\"',
  'String.matches(user.email, "^\\d+@example\\.com$")',
  "user.a == 'single\\'",
  'user.a == "it\'s"',
  'user["department"] == "x"',
  'user[\'a\'] == "b"',
  'user[ "x" ] == user [ \'y\' ]',
  'user[("x")] == "z"',
  'String.startsWith(user.email, "admin")',
  'String.stringContains(String.toLowerCase(user.title), "eng")',
  'Arrays.contains(user.roles, "x")',
  'f()',
  'f( )',
  'f ( a , b )',
  'isMemberOfAnyGroup("00gFAKE1", "00gFAKE2")',
  'user.a == "x" ? true : false',
  '(user.a ? user.b : user.c) == "q"',
  'user.a ? (user.b) : (user.c)',
  'Arrays.contains(["a", "b"], user.x)',
  '[1, 2][0]',
  '[ , 1]',
  'Arrays.contains({"a", "b"}, user.x)',
  'Arrays.contains({10, 20, 30}, 10)',
  'Arrays.toCsvString({"This", "is", " a ", "test"})',
  '{}',
  '{ }',
  '{1}',
  '{ 1 , 2 }',
  '{20, {30}}',
  '{{}, {1, {2}}}',
  '( {1} )',
  '({1, 2})[0]',
  '{1, 2, 3}[0]',
  '{"a"}.length',
  'user.a == "{" && user.b == \'}\'',
  'Arrays.contains({user.a, String.toLowerCase(user.b)}, "x") or user.c',
  'user.a ?: "x"',
  'user.a?:user.b',
  'user.a ?: user.b ?: "z"',
  'user.a ?: user.b ? "c" : "d"',
  'user.a ? user.b ?: "c" : "d"',
  '(user.a ?: "x") == "y"',
  'user.a || user.b ?: user.c && user.d',
  'f(user.a ?: {}) ?: {1}',
  'Groups.startsWith("OKTA", "TEST", 100) ?: {}',
  '   user.a == "x"   ',
  '\n\tuser.a\n',
  ' ( user.a ) ',
  '"abc".length',
  '"abc" . length',
  'user . a',
  'String . toLowerCase ( user . a )',
  'user.a . b',
  '(user.a).b',
  '(user.a && user.b).c',
  '(f)(x)',
  'f(x)(y)',
  'a?.b',
  'a ?. b',
  'a?.[0]',
  'a?.()',
  'this.x',
  'user.a == null',
  'true',
  'a, b',
  'a; b',
  '(a, b)',
  'user.a + user.b * 2',
  'user.a\n  and user.b\n  or user.c',
  "user.isMemberOf({'group.profile.name': 'Sales', 'operator': 'EXACT'})",
  "user.isMemberOf({'group.id': {'00gFAKE1', '00gFAKE2'}})",
  '{a: 1, "b": {c: 2}}',
  '{ : }',
  '{:}',
  "{'k' : user.a ?: 'x'}",
  "user.profile.department.toLowerCase().contains('sales')",
  "{'a', 'b'}.contains(user.profile.x)",
  "device.provider.oktaVerify.version.versionGreaterThan('9.43') == true",
  "session.amr.?[#this == 'mfa'].size() > 0",
  "user.getGroups({'group.profile.name': 'Everyone'}).![profile.name].contains('Everyone')",
  'a.^[x > 1] == a.$[y[0]]',
  "user.a EQ 'x' AnD NOT user.b oR user.n GT 3",
  'user.flag == TRUE || user.x == Null',
  'user.lastName == \'O\'\'Brien\' && user.q == "say ""hi"""',
];

/** Deep copy of a node with every `span`/`outer` dropped. */
function stripSpans(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSpans);
  if (typeof value !== 'object' || value === null) return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === 'span' || key === 'outer') continue;
    out[key] = stripSpans(child);
  }
  return out;
}

/** Every node in a tree, root first. */
function allNodes(node: jsep.Expression): jsep.Expression[] {
  const found: jsep.Expression[] = [node];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'span' || key === 'outer') continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (typeof child === 'object' && child !== null && 'type' in child) {
        found.push(...allNodes(child as jsep.Expression));
      }
    }
  }
  return found;
}

/** The parenthesis-inclusive span, when the plugin recorded one. */
function outerOf(node: jsep.Expression): Span | undefined {
  return (node as Partial<SpannedExpression>).outer;
}

/** Parse, failing the test when the text does not parse. */
function mustParse(text: string): jsep.Expression {
  const parsed = parseRuleSource(text);
  if (!parsed.ok) throw new Error(`expected ${JSON.stringify(text)} to parse`);
  return parsed.ast;
}

/** The structure the slice parses to, spans dropped. */
function reparsed(slice: string): unknown {
  return stripSpans(mustParse(slice));
}

describe('parseRuleSource spans', () => {
  it.each(EXPRESSIONS)('every node of %j re-parses from its own span', (text) => {
    const ast = mustParse(text);
    for (const node of allNodes(ast)) {
      const [start, end] = spanOf(node);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(end).toBeLessThanOrEqual(text.length);
      expect(start).toBeLessThan(end);
      const slice = text.slice(start, end);
      expect(slice).toBe(slice.trim());
      if (node.type === 'SequenceExpression') {
        // A bare `a, b` is a top-level Compound; the parenthesised slice is the sequence.
        const outer = outerOf(node);
        expect(outer).toBeDefined();
        if (outer) expect(reparsed(text.slice(...outer))).toEqual(stripSpans(node));
        continue;
      }
      expect(reparsed(slice)).toEqual(stripSpans(node));
    }
  });

  it.each(EXPRESSIONS)('every parenthesised node of %j records its parentheses', (text) => {
    for (const node of allNodes(mustParse(text))) {
      const outer = outerOf(node);
      if (!outer) continue;
      const [start, end] = spanOf(node);
      expect(outer[0]).toBeLessThan(start);
      expect(outer[1]).toBeGreaterThan(end);
      expect(text[outer[0]]).toBe('(');
      expect(text[outer[1] - 1]).toBe(')');
      expect(reparsed(text.slice(...outer))).toEqual(stripSpans(node));
    }
  });

  it.each(EXPRESSIONS)('%j parses to the evaluator tree, spans aside', (text) => {
    const memoised = parseRuleExpression(text);
    expect(memoised.ok).toBe(true);
    if (memoised.ok) expect(stripSpans(mustParse(text))).toEqual(memoised.ast);
  });

  it('measures spans against the untrimmed text', () => {
    const text = '  user.a == "x"  ';
    const ast = mustParse(text);
    expect(spanOf(ast)).toEqual([2, 15]);
    const binary = ast as jsep.BinaryExpression;
    expect(spanOf(binary.left)).toEqual([2, 8]);
    expect(spanOf(binary.right)).toEqual([12, 15]);
  });

  it('keeps the inner span of a parenthesised node and records the outermost pair', () => {
    const text = ' ((user.a)) ';
    const ast = mustParse(text);
    expect(spanOf(ast)).toEqual([3, 9]);
    expect(outerOf(ast)).toEqual([1, 11]);
  });

  it('spans a binary from its parenthesised operands, parentheses included', () => {
    const text = '(user.a) && (user.b)';
    expect(spanOf(mustParse(text))).toEqual([0, text.length]);
  });

  it('gives a numeric literal its own span', () => {
    const ast = mustParse('user.n > 12.5') as jsep.BinaryExpression;
    expect(spanOf(ast.right)).toEqual([9, 13]);
  });

  it('spans a brace list from brace to brace, and records which bracket was written', () => {
    const text = 'Arrays.contains( {"a", {1}} , user.x)';
    const call = mustParse(text) as jsep.CallExpression;
    const list = call.arguments[0] as jsep.ArrayExpression;
    expect(text.slice(...spanOf(list))).toBe('{"a", {1}}');
    expect(list).toMatchObject({ type: 'ArrayExpression', brace: true });
    const inner = list.elements[1] as jsep.ArrayExpression;
    expect(text.slice(...spanOf(inner))).toBe('{1}');
    expect(inner).toMatchObject({ brace: true });
    expect(mustParse('["a"]')).not.toHaveProperty('brace');
  });

  it('spans an empty brace list and the index after one', () => {
    expect(spanOf(mustParse(' {} '))).toEqual([1, 3]);
    const member = mustParse('{1, 2}[0]') as jsep.MemberExpression;
    expect(spanOf(member)).toEqual([0, 9]);
    expect(spanOf(member.object)).toEqual([0, 6]);
    expect(spanOf(member.property)).toEqual([7, 8]);
  });

  it('reads ?: as Elvis, right-associative, and never as a broken ternary', () => {
    const elvis = mustParse('a ?: b ?: c') as jsep.Expression & {
      left: jsep.Expression;
      right: jsep.Expression;
    };
    expect(stripSpans(elvis)).toEqual({
      type: 'ElvisExpression',
      left: { type: 'Identifier', name: 'a' },
      right: {
        type: 'ElvisExpression',
        left: { type: 'Identifier', name: 'b' },
        right: { type: 'Identifier', name: 'c' },
      },
    });
    expect(stripSpans(mustParse('a ?: b ? c : d'))).toMatchObject({
      type: 'ElvisExpression',
      right: { type: 'ConditionalExpression' },
    });
    expect(stripSpans(mustParse('a ? b ?: c : d'))).toMatchObject({
      type: 'ConditionalExpression',
      consequent: { type: 'ElvisExpression' },
    });
    expect(stripSpans(mustParse('a ? b : c'))).toMatchObject({ type: 'ConditionalExpression' });
    expect(spanOf(elvis)).toEqual([0, 11]);
    expect(spanOf(elvis.right)).toEqual([5, 11]);
  });

  it('spans a bare empty group as the whole text', () => {
    const ast = mustParse(' () ');
    expect(ast.type).toBe('Compound');
    expect(spanOf(ast)).toEqual([1, 3]);
  });
});

describe('parseRuleSource failures', () => {
  it.each([
    ['user.a ==', 9],
    ['  user.a ==  ', 11],
    ['user.a == "unclosed', 10],
    ['\t user.a == "unclosed', 12],
    ['user.a = "x"', 7],
    ['(user.a', 7],
    ['{1,', 3],
    ['{]', 1],
    ['{1,}', 3],
    ['{1,,2}', 3],
    ['{1 2}', 3],
    [' {', 2],
    ['user.a ?:', 9],
    ['user.a ? : "x"', 9],
  ])('reports where %j stopped, in the untrimmed text', (text, index) => {
    expect(parseRuleSource(text)).toEqual({ ok: false, reasonCode: 'parse-error', index });
  });

  it('reports the same failure the evaluator does', () => {
    for (const text of ['user.a ==', '(user.a', 'user.a = "x"']) {
      const memoised = parseRuleExpression(text);
      const source = parseRuleSource(text);
      expect(memoised.ok).toBe(false);
      expect(source.ok).toBe(false);
      if (!memoised.ok && !source.ok) expect(source.reasonCode).toBe(memoised.reasonCode);
    }
  });

  it('declines empty and whitespace-only text with no position', () => {
    expect(parseRuleSource('')).toEqual({ ok: false, reasonCode: 'empty', index: null });
    expect(parseRuleSource(' \n\t ')).toEqual({ ok: false, reasonCode: 'empty', index: null });
  });

  it('applies the evaluator length cap', () => {
    const atCap = `user.a == "${'x'.repeat(MAX_EXPRESSION_LENGTH - 12)}"`;
    expect(atCap).toHaveLength(MAX_EXPRESSION_LENGTH);
    expect(parseRuleSource(atCap).ok).toBe(true);
    expect(parseRuleSource(`${atCap} `)).toEqual({
      ok: false,
      reasonCode: 'too-long',
      index: null,
    });
  });

  it('reports failure reasons the evaluator vocabulary already holds', () => {
    expectTypeOf<RuleParseFailureReason>().toExtend<RuleUnevaluableReason>();
  });
});

describe('parseRuleSource on hostile input', () => {
  const half = Math.floor((MAX_EXPRESSION_LENGTH - 6) / 2);
  it.each([
    ['deep negation', '!'.repeat(MAX_EXPRESSION_LENGTH - 6) + 'user.a'],
    ['deep parens', '('.repeat(half) + 'user.a' + ')'.repeat(half)],
    ['long member chain', 'user' + '.a'.repeat(half)],
    ['long binary chain', 'user.a' + ' + user.a'.repeat(Math.floor(MAX_EXPRESSION_LENGTH / 10))],
    ['optional member with spaces', 'user ?. a'],
    ['optional computed', 'user?.[ "a" ]'],
    ['optional call', 'user?.( )'],
    ['member after parens', '( user ) . a'],
    ['member on a literal', '"x" .length'],
    ['deep braces', '{'.repeat(half) + '1' + '}'.repeat(half)],
    ['unclosed braces', '{'.repeat(MAX_EXPRESSION_LENGTH - 1)],
    ['brace then bracket', '{]'],
    ['brace with trailing comma', '{1,}'],
  ])('returns a result for %s instead of throwing', (_name, text) => {
    expect(text.length).toBeLessThanOrEqual(MAX_EXPRESSION_LENGTH);
    expect(() => parseRuleSource(text)).not.toThrow();
  });
});

describe('the evaluator parse', () => {
  it('refuses text past the cap even when the caller forgot to check', () => {
    expect(() => parseOktaExpression('a'.repeat(MAX_EXPRESSION_LENGTH + 1))).toThrow(RangeError);
  });

  it('carries no span fields', () => {
    const memoised = parseRuleExpression('(user.a == "x") && f(user.b)');
    expect(memoised.ok).toBe(true);
    if (!memoised.ok) return;
    for (const node of allNodes(memoised.ast)) {
      expect(node).not.toHaveProperty('span');
      expect(node).not.toHaveProperty('outer');
    }
  });

  it('throws when a span is read off an unspanned node', () => {
    const memoised = parseRuleExpression('user.a');
    expect(memoised.ok).toBe(true);
    if (memoised.ok) expect(() => spanOf(memoised.ast)).toThrow();
  });
});

describe('jsep version guard', () => {
  it('is the 1.4.0 the span plugin was written against', () => {
    // The span plugin depends on jsep 1.4.0's hook order (numeric literals skip
    // `after-token`, groups return their inner node). A version change must
    // re-verify those mechanics against node_modules/jsep/dist/jsep.js.
    const entry = createRequire(import.meta.url).resolve('jsep');
    const pkg = z
      .object({ name: z.literal('jsep'), version: z.string() })
      .parse(JSON.parse(readFileSync(join(dirname(entry), '..', '..', 'package.json'), 'utf8')));
    expect(pkg.version).toBe('1.4.0');
    const root = z
      .object({ dependencies: z.object({ jsep: z.string() }) })
      .parse(
        JSON.parse(
          readFileSync(
            resolve(dirname(fileURLToPath(import.meta.url)), '../../../package.json'),
            'utf8',
          ),
        ),
      );
    expect(root.dependencies.jsep).toBe('1.4.0');
  });
});
