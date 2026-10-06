/**
 * @module shared/rules/builder/document.test
 * @description Pins the builder's document model: the source survives
 * creation and an empty edit byte-for-byte (parseable or not), an edit that
 * swaps a node's text re-parses with the new node where the old one stood, a
 * refused patch set leaves no document, `nodeAt` finds the innermost node under
 * a caret, and `lineColOf` counts `\n`, `\r\n` and `\r` line ends.
 */

import type jsep from 'jsep';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../../test/factories/seededRandom';
import { asMemberExpression } from '../clauseShape';
import type { SpannedExpression } from '../ruleParser';
import { createDoc, editDoc, lineColOf, nodeAt, sliceOf, type RuleDoc } from './document';

/** Fake rule expressions with nesting, parentheses, calls and spacing. */
const EXPRESSIONS: readonly string[] = [
  'user.department == "Engineering"',
  '  user.a eq "x" and user.b ne "y" or user.c == \'z\'  ',
  '!(user.a == "x") && String.startsWith(user.email, "admin")',
  'not (user.a == "x" or user.b == "y")',
  '((user.a == "x"))',
  '( user.a ) and ( user.b )',
  'user.level > 3 and user.level <= -2.5',
  'String.stringContains(String.toLowerCase(user.title), "eng")',
  'Arrays.contains(user.roles, "x") || isMemberOfAnyGroup("00gFAKE0000000000001")',
  'user["department"] == "x"',
  'user.path == "C:\\temp\\"',
  'user.a == "x"\n  && user.b == "y"\r\n  && user.c == "z"',
];

/** Every node in a spanned tree, root first. */
function allNodes(node: SpannedExpression): SpannedExpression[] {
  const out: SpannedExpression[] = [node];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'span' || key === 'outer') continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (typeof child === 'object' && child !== null && typeof child.type === 'string') {
        out.push(...allNodes(child as SpannedExpression));
      }
    }
  }
  return out;
}

/** Non-computed member properties: a name, not an expression position. */
function propertyNames(root: SpannedExpression): Set<SpannedExpression> {
  const names = new Set<SpannedExpression>();
  for (const node of allNodes(root)) {
    const member = asMemberExpression(node);
    if (member && !member.computed) names.add(member.property as SpannedExpression);
  }
  return names;
}

/** The tree of a document that must parse. */
function astOf(doc: RuleDoc): SpannedExpression {
  if (!doc.parse.ok) throw new Error(`did not parse: ${doc.source}`);
  return doc.parse.ast;
}

/** A node's range including any parentheses. */
const extentOf = (node: SpannedExpression) => node.outer ?? node.span;

describe('createDoc / editDoc', () => {
  it('keeps any source byte-for-byte, and an empty edit changes nothing', () => {
    const random = seededRandom(99);
    const alphabet = [
      ' ',
      '\n',
      '\r\n',
      '\t',
      'user',
      '.',
      'a',
      '==',
      '"x"',
      "'",
      '(',
      ')',
      '&&',
      '!',
    ];
    const generated = Array.from({ length: 200 }, () => random.string(alphabet, random.int(0, 12)));
    for (const source of ['', '   \n\t ', 'user.a ==', '"unclosed', ...EXPRESSIONS, ...generated]) {
      const doc = createDoc(source);
      expect(doc.source).toBe(source);
      const edited = editDoc(doc, []);
      if (!edited.ok) throw new Error('empty edit refused');
      expect(edited.doc.source).toBe(source);
      expect(edited.doc.parse.ok).toBe(doc.parse.ok);
    }
  });

  it('holds an unparseable source as a document that says where it failed', () => {
    const doc = createDoc('user.a == ');
    expect(doc.parse).toMatchObject({ ok: false, reasonCode: 'parse-error' });
    expect(doc.source).toBe('user.a == ');
  });

  it('re-parses an edit that swaps any node for another expression, at the same offset', () => {
    const replacement = '(user.zz == "q")';
    for (const source of EXPRESSIONS) {
      const doc = createDoc(source);
      const root = astOf(doc);
      const names = propertyNames(root);
      for (const node of allNodes(root)) {
        if (names.has(node)) continue;
        const [start, end] = extentOf(node);
        const edited = editDoc(doc, [{ start, end, text: replacement }]);
        if (!edited.ok) throw new Error('edit refused');
        const next = edited.doc;
        const label = `${source} @ ${start}`;
        expect(next.source.slice(0, start), label).toBe(source.slice(0, start));
        expect(next.source.slice(start + replacement.length), label).toBe(source.slice(end));
        const swapped = allNodes(astOf(next)).find(
          (candidate) => candidate.outer?.[0] === start && candidate.type === 'BinaryExpression',
        );
        if (!swapped) throw new Error(`${label}: no swapped node`);
        expect(sliceOf(next, swapped.span), label).toBe('user.zz == "q"');
        expect(swapped.outer, label).toEqual([start, start + replacement.length]);
      }
    }
  });

  it('refuses an overlapping patch set and leaves the document as it was', () => {
    const doc = createDoc('user.a == "x"');
    const edited = editDoc(doc, [
      { start: 0, end: 6, text: 'user.b' },
      { start: 5, end: 8, text: '' },
    ]);
    expect(edited).toEqual({ ok: false, reason: 'overlap', patches: [0, 1] });
    expect(doc.source).toBe('user.a == "x"');
  });
});

describe('sliceOf', () => {
  it('returns the text a node spans', () => {
    const doc = createDoc('  user.a == "x"');
    expect(sliceOf(doc, astOf(doc).span)).toBe('user.a == "x"');
  });
});

describe('nodeAt', () => {
  const source = '!(user.a == "x") && String.startsWith(user.email, "admin")';
  const doc = createDoc(source);

  it.each<[string, number, Partial<jsep.Expression>]>([
    ['the negation', 0, { type: 'UnaryExpression', operator: '!' }],
    ['the parenthesised comparison', 1, { type: 'BinaryExpression', operator: '==' }],
    ['the `user` head', source.indexOf('user'), { type: 'Identifier', name: 'user' }],
    ['the property name', source.indexOf('a =='), { type: 'Identifier', name: 'a' }],
    ['the comparison operator', source.indexOf('=='), { type: 'BinaryExpression', operator: '==' }],
    ['the string literal', source.indexOf('"x"') + 1, { type: 'Literal', value: 'x' }],
    ['the conjunction', source.indexOf('&&'), { type: 'BinaryExpression', operator: '&&' }],
    [
      'the callee method',
      source.indexOf('startsWith') + 3,
      { type: 'Identifier', name: 'startsWith' },
    ],
    ['the call argument', source.indexOf('"admin"') + 2, { type: 'Literal', value: 'admin' }],
    ['the gap between call arguments', source.indexOf(', "admin"') + 1, { type: 'CallExpression' }],
  ])('finds %s', (_label, offset, expected) => {
    expect(nodeAt(doc, offset)).toMatchObject(expected);
  });

  it('reads a caret at the end of a token as that token', () => {
    expect(nodeAt(doc, source.indexOf('user') + 4)).toMatchObject({
      type: 'Identifier',
      name: 'user',
    });
  });

  it('counts parentheses as part of the node they wrap', () => {
    expect(nodeAt(createDoc('( user.a )'), 1)).toMatchObject({ type: 'MemberExpression' });
  });

  it('returns null outside the expression and for an unparseable source', () => {
    expect(nodeAt(createDoc('   user.a'), 1)).toBeNull();
    expect(nodeAt(createDoc('user.a   '), 8)).toBeNull();
    expect(nodeAt(createDoc('user.a =='), 2)).toBeNull();
  });

  it('returns, at every offset, a node holding it with no child holding it', () => {
    for (const expression of EXPRESSIONS) {
      const expressionDoc = createDoc(expression);
      for (let offset = 0; offset <= expression.length; offset++) {
        const found = nodeAt(expressionDoc, offset);
        if (!found) continue;
        const [start, end] = extentOf(found);
        expect(start <= offset && offset <= end, `${expression} @ ${offset}`).toBe(true);
        const deeper = allNodes(found)
          .slice(1)
          .filter((child) => extentOf(child)[0] <= offset && offset <= extentOf(child)[1]);
        expect(deeper, `${expression} @ ${offset}`).toEqual([]);
      }
    }
  });
});

describe('lineColOf', () => {
  it.each<[string, number, number, number]>([
    ['', 0, 1, 1],
    ['abc', 2, 1, 3],
    ['a\nb', 1, 1, 2],
    ['a\nb', 2, 2, 1],
    ['a\nb', 3, 2, 2],
    ['a\r\nb', 3, 2, 1],
    ['a\r\nb\r\n', 6, 3, 1],
    ['a\rb', 2, 2, 1],
    ['\n\n', 2, 3, 1],
  ])('places %j offset %i at line %i column %i', (source, offset, line, column) => {
    expect(lineColOf(source, offset)).toEqual({ line, column });
  });

  it('gives the same line for a \\n source and its \\r\\n twin', () => {
    const lines = ['user.a == "x"', '  && user.b == "y"', '', '  || user.c'];
    const lf = lines.join('\n');
    const crlf = lines.join('\r\n');
    lines.forEach((text, index) => {
      const lfOffset = lines.slice(0, index).reduce((sum, l) => sum + l.length + 1, 0);
      const crlfOffset = lines.slice(0, index).reduce((sum, l) => sum + l.length + 2, 0);
      const at = text.length;
      expect(lineColOf(lf, lfOffset + at)).toEqual({ line: index + 1, column: at + 1 });
      expect(lineColOf(crlf, crlfOffset + at)).toEqual({ line: index + 1, column: at + 1 });
    });
  });

  it.each([-1, 4, 1.5])('refuses offset %s outside the source', (offset) => {
    expect(() => lineColOf('abc', offset)).toThrow(RangeError);
  });
});
