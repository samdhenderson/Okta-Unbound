/**
 * @module shared/rules/ruleParser.map.test
 * @description Pins the inline map literal (`{key: value}`) — SpEL's grammar,
 * which Identity Engine EL's `isMemberOf` criteria use — and that the
 * evaluator declines it rather than reading it as a list.
 */

import { describe, expect, it } from 'vitest';
import { tryEvaluateRuleExpressionDetailed } from '../ruleEvaluator';
import type { OktaUser } from '../types';
import { isMapExpression, parseRuleSource, type MapExpression } from './ruleParser';

const user: OktaUser = {
  id: '00uFAKEuser00001',
  status: 'ACTIVE',
  profile: { login: 'ada@example.com', email: 'ada@example.com', firstName: 'Ada', lastName: 'L' },
};

function parseMap(text: string): MapExpression {
  const parsed = parseRuleSource(text);
  if (!parsed.ok) throw new Error(`did not parse: ${text}`);
  if (!isMapExpression(parsed.ast)) throw new Error(`not a map: ${parsed.ast.type}`);
  return parsed.ast;
}

describe('inline map literal', () => {
  it('reads string and identifier keys with their values at the same index', () => {
    const map = parseMap("{'group.profile.name': 'Sales', operator: 'EXACT'}");
    expect(map.keys.map((key) => key.type)).toEqual(['Literal', 'Identifier']);
    expect(map.values.map((value) => (value as { value?: unknown }).value)).toEqual([
      'Sales',
      'EXACT',
    ]);
  });

  it('reads a brace list as an entry value', () => {
    const map = parseMap("{'group.id': {'00gFAKE1', '00gFAKE2'}}");
    expect(map.values[0].type).toBe('ArrayExpression');
  });

  it('reads {:} as the empty map and {} as the empty list', () => {
    expect(parseMap('{:}').keys).toEqual([]);
    const list = parseRuleSource('{}');
    expect(list.ok && list.ast.type).toBe('ArrayExpression');
  });

  it.each([
    ['an unquoted key holding a period', '{group.id: 1}'],
    ['a number key', '{1: 2}'],
    ['list items mixed with entries', "{'a', 'b': 1}"],
    ['entries mixed with list items', "{'a': 1, 'b'}"],
    ['a trailing comma', "{'a': 1,}"],
    ['a missing value', "{'a': }"],
    ['an unclosed map', "{'a': 1"],
  ])('refuses %s', (_label, text) => {
    expect(parseRuleSource(text).ok).toBe(false);
  });

  it('is declined by the evaluator, never read as a list', () => {
    const result = tryEvaluateRuleExpressionDetailed("Arrays.contains({'a': 1}, 'a')", user);
    expect(result).toEqual({ outcome: 'unevaluable', reasonCode: 'unsupported-node' });
  });
});
