/**
 * @module shared/rules/literal.test
 * @description Pins literal quoting against the parser: every string
 * `quoteLiteral` writes parses back to a Literal carrying the same value, a
 * value holding both quote kinds is refused, and scalars print to text the
 * parser reads back to the same value.
 */

import type jsep from 'jsep';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../test/factories/seededRandom';
import { asBinaryExpression, asLiteral } from './clauseShape';
import { printScalarLiteral, quoteLiteral } from './literal';
import { parseRuleSource } from './ruleParser';

/** Parse `text` and return the Literal it must be, failing otherwise. */
function literalOf(text: string): jsep.Literal {
  const parsed = parseRuleSource(text);
  if (!parsed.ok) throw new Error(`did not parse: ${text}`);
  const literal = asLiteral(parsed.ast);
  if (!literal) throw new Error(`not a literal: ${text}`);
  return literal;
}

/** The right-hand operand of `user.a == <text>`, which must parse. */
function comparedLiteral(text: string): jsep.Literal {
  const parsed = parseRuleSource(`user.a == ${text}`);
  if (!parsed.ok) throw new Error(`did not parse beside a comparison: ${text}`);
  const comparison = asBinaryExpression(parsed.ast);
  const literal = comparison && asLiteral(comparison.right);
  if (!literal) throw new Error(`not compared to a literal: ${text}`);
  return literal;
}

const TRICKY: readonly string[] = [
  '',
  ' ',
  '\\',
  '\\\\',
  'C:\\temp\\',
  'XDOMAIN\\',
  '^\\d+@example\\.com$',
  "it's",
  'say "hi"',
  '\\"',
  "\\'",
  '"',
  "'",
  'é漢字🙂',
  'tab\there',
  'line\nbreak',
  '  padded  ',
  'a == "b" || true',
  'user.department',
];

describe('quoteLiteral', () => {
  it.each(TRICKY)('round-trips %j through the parser', (value) => {
    const quoted = quoteLiteral(value);
    if (!quoted.ok) throw new Error('refused');
    expect(literalOf(quoted.text).value).toBe(value);
    expect(comparedLiteral(quoted.text).value).toBe(value);
  });

  it('writes double quotes unless the value holds one', () => {
    expect(quoteLiteral('Engineering')).toEqual({ ok: true, text: '"Engineering"' });
    expect(quoteLiteral('say "hi"')).toEqual({ ok: true, text: `'say "hi"'` });
  });

  it.each([`a"b'c`, `"'`, `it's "quoted"`])('refuses %j, which holds both quote kinds', (value) => {
    expect(quoteLiteral(value)).toEqual({ ok: false, reason: 'both-quotes' });
  });

  it('round-trips or refuses every string in a seeded set', () => {
    const alphabet = ['a', 'Z', '0', ' ', '\\', '"', "'", 'é', '🙂', '\n', '.', '(', ')', '=', '$'];
    for (const seed of [1, 7, 42, 1337]) {
      const random = seededRandom(seed);
      for (let i = 0; i < 250; i++) {
        const value = random.string(alphabet, random.int(0, 12));
        const quoted = quoteLiteral(value);
        if (value.includes('"') && value.includes("'")) {
          expect(quoted, `seed ${seed} #${i}`).toEqual({ ok: false, reason: 'both-quotes' });
        } else {
          if (!quoted.ok) throw new Error(`seed ${seed} #${i}: refused ${JSON.stringify(value)}`);
          expect(literalOf(quoted.text).value, `seed ${seed} #${i}`).toBe(value);
        }
      }
    }
  });
});

describe('printScalarLiteral', () => {
  it.each([true, false, null])('prints %s as a keyword the parser reads back', (value) => {
    const printed = printScalarLiteral(value);
    if (!printed.ok) throw new Error('refused');
    expect(literalOf(printed.text).value).toBe(value);
  });

  it('round-trips seeded non-negative finite numbers', () => {
    const fixed = [0, 1, 0.1, 0.5, 3, 1e21, 1e-7, 123456789.125, Number.MAX_SAFE_INTEGER, 5e-324];
    const random = seededRandom(2026);
    const generated = Array.from({ length: 200 }, () => random.next() * 10 ** random.int(-12, 25));
    for (const value of [...fixed, ...generated]) {
      const printed = printScalarLiteral(value);
      if (!printed.ok) throw new Error(`refused ${value}`);
      expect(literalOf(printed.text).value, printed.text).toBe(value);
    }
  });

  it('prints a negative number as unary minus over its magnitude', () => {
    const printed = printScalarLiteral(-2.5);
    expect(printed).toEqual({ ok: true, text: '-2.5' });
    const parsed = parseRuleSource('-2.5');
    if (!parsed.ok) throw new Error('did not parse');
    expect(parsed.ast).toMatchObject({
      type: 'UnaryExpression',
      operator: '-',
      argument: { type: 'Literal', value: 2.5 },
    });
  });

  it('prints -0 as 0', () => {
    expect(printScalarLiteral(-0)).toEqual({ ok: true, text: '0' });
  });

  it.each([NaN, Infinity, -Infinity])('refuses %s, which has no literal spelling', (value) => {
    expect(printScalarLiteral(value)).toEqual({ ok: false, reason: 'non-finite' });
  });
});
