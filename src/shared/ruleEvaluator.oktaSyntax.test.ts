/**
 * Tests for the Okta EL syntax the evaluator reads beyond jsep's own grammar:
 * brace list literals (`{1, 2, 3}`), the forms Okta's reference documents
 * them in, and the square-bracket list Okta does not write; reading a list
 * item by position (`x[0]`, `Arrays.get`); the Elvis operator (`a ?: b`).
 */
import { describe, expect, it } from 'vitest';
import {
  checkRuleNodeSupport,
  parseRuleExpression,
  tryEvaluateRuleExpressionDetailed,
} from './ruleEvaluator';
import type { OktaUser } from './types';

const user = {
  id: '00uFAKE',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    department: 'Engineering',
    roles: ['admin', 'auditor'],
    blank: '',
    nullable: null,
    headcount: 3,
  },
} as unknown as OktaUser;

/** The detailed outcome, for a compact `toEqual`. */
const evaluate = (expression: string) => tryEvaluateRuleExpressionDetailed(expression, user);

describe('brace list literals', () => {
  it('answers Arrays.contains over a brace list of strings and an attribute', () => {
    expect(evaluate('Arrays.contains({"Sales", "Engineering"}, user.department)')).toEqual({
      outcome: 'match',
    });
    expect(evaluate('Arrays.contains({"Sales", "Support"}, user.department)')).toEqual({
      outcome: 'no-match',
    });
  });

  it('still answers Arrays.contains over a multi-valued attribute', () => {
    expect(evaluate('Arrays.contains(user.roles, "admin")')).toEqual({ outcome: 'match' });
    expect(evaluate('Arrays.contains(user.roles, "x")')).toEqual({ outcome: 'no-match' });
  });

  it.each([
    ['Arrays.contains({10, 20, 30}, 10)', 'match'],
    ['Arrays.contains({10, 20, 30}, 50)', 'no-match'],
    ['Arrays.size({10, 20, 30}) == 3', 'match'],
    ['Arrays.isEmpty({10, 20})', 'no-match'],
    ['Arrays.isEmpty({})', 'match'],
    ['Arrays.isEmpty({ })', 'match'],
    ['Arrays.toCsvString({"This", "is", " a ", "test"}) == "This,is, a ,test"', 'match'],
  ])('answers Okta’s documented example %s', (expression, outcome) => {
    expect(evaluate(expression)).toEqual({ outcome });
  });

  it('resolves attribute reads inside the braces', () => {
    expect(evaluate('Arrays.contains({user.department, "x"}, "Engineering")')).toEqual({
      outcome: 'match',
    });
  });

  it('declines a list written in square brackets, which is not Okta list syntax', () => {
    expect(evaluate('Arrays.contains(["Sales", "Engineering"], user.department)')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'unsupported-node',
    });
  });

  it('declines a list literal nested in a list literal', () => {
    expect(evaluate('Arrays.contains({20, {30}}, 20)')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'unsupported-node',
    });
  });

  it('declines an element that resolves to a list rather than flattening it', () => {
    expect(evaluate('Arrays.contains({user.roles}, "admin")')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'operand-type',
    });
  });

  it('declines comparing a list with ==, as for a list attribute', () => {
    expect(evaluate('{"a"} == {"a"}')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'operand-type',
    });
  });

  it('reports malformed braces as a parse error', () => {
    for (const expression of ['{1,', '{]', '{1,}', '{1,,2}', '{', 'Arrays.contains({1, 2)']) {
      expect(evaluate(expression)).toEqual({ outcome: 'unevaluable', reasonCode: 'parse-error' });
    }
  });

  it('reads a brace inside a string as text', () => {
    expect(evaluate('user.department == "{Engineering}"')).toEqual({ outcome: 'no-match' });
  });
});

describe('reading a list item by position', () => {
  it.each([
    ['{1, 2, 3}[0] == 1', 'match'],
    ['{1, 2, 3}[2] == 3', 'match'],
    ['user.roles[0] == "admin"', 'match'],
    ['user.roles[1] == "admin"', 'no-match'],
    ['user["roles"][1] == "auditor"', 'match'],
    ['({"a", "b"})[1] == "b"', 'match'],
    ['String.toUpperCase(user.roles[0]) == "ADMIN"', 'match'],
  ])('answers %s', (expression, outcome) => {
    expect(evaluate(expression)).toEqual({ outcome });
  });

  it.each([
    ['user.roles[2] == "x"', 'index-out-of-range'],
    ['{1, 2, 3}[3] == 1', 'index-out-of-range'],
    ['user.roles[-1] == "auditor"', 'index-out-of-range'],
    ['{}[0] == 1', 'index-out-of-range'],
    ['user.roles[1.5] == "x"', 'index-not-integer'],
    ['user.nullable[0] == "x"', 'index-on-null'],
    ['user.costCenter[0] == "x"', 'index-on-null'],
    ['user.department[0] == "E"', 'operand-type'],
    ['user.headcount[0] == 3', 'operand-type'],
  ])('declines %s — Okta does not document it — as %s', (expression, reasonCode) => {
    expect(evaluate(expression)).toEqual({ outcome: 'unevaluable', reasonCode });
  });

  it('keeps an undocumented index from deciding a conjunction it does not settle', () => {
    expect(evaluate('user.roles[5] == "x" && user.department == "Sales"')).toEqual({
      outcome: 'no-match',
    });
    expect(evaluate('user.roles[5] == "x" || user.department == "Sales"')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'index-out-of-range',
    });
  });

  it('leaves a computed member by string as it was, and user[0] unsupported', () => {
    expect(evaluate('user["department"] == "Engineering"')).toEqual({ outcome: 'match' });
    expect(evaluate('user[0] == "x"')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'unsupported-node',
    });
    expect(evaluate('user.roles[user.headcount] == "x"')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'unsupported-node',
    });
    expect(evaluate('user.roles["0"] == "x"')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'unsupported-node',
    });
  });

  it('passes the grammar gate exactly when the list read from does', () => {
    const gate = (expression: string) => {
      const parsed = parseRuleExpression(expression);
      if (!parsed.ok) throw new Error('did not parse');
      return checkRuleNodeSupport(parsed.ast);
    };
    expect(gate('user.roles[9]')).toEqual({ supported: true });
    expect(gate('app.roles[0]')).toEqual({ supported: false, reasonCode: 'unsupported-node' });
    expect(gate('["a"][0]')).toEqual({ supported: false, reasonCode: 'unsupported-node' });
  });
});

describe('Arrays.get', () => {
  it.each([
    ['Arrays.get({0, 1, 2}, 0) == 0', 'match'],
    ['Arrays.get(user.roles, 1) == "auditor"', 'match'],
    ['Arrays.get(user.roles, 0) == "auditor"', 'no-match'],
  ])('answers %s', (expression, outcome) => {
    expect(evaluate(expression)).toEqual({ outcome });
  });

  it.each([
    ['Arrays.get(user.roles, 2) == "x"', 'index-out-of-range'],
    ['Arrays.get(user.roles, -1) == "x"', 'index-out-of-range'],
    ['Arrays.get(user.roles, 0.5) == "x"', 'index-not-integer'],
    ['Arrays.get(user.nullable, 0) == "x"', 'index-on-null'],
    ['Arrays.get(user.department, 0) == "x"', 'operand-type'],
    ['Arrays.get(user.roles, "0") == "x"', 'operand-type'],
    ['Arrays.get(user.roles) == "x"', 'fn-arity'],
  ])('declines %s as %s', (expression, reasonCode) => {
    expect(evaluate(expression)).toEqual({ outcome: 'unevaluable', reasonCode });
  });
});

describe('the Elvis operator', () => {
  // Okta: "a default value if an expression evaluates to null or an empty string".
  it.each([
    ['(user.department ?: "none") == "Engineering"', 'match'],
    ['(user.nullable ?: "none") == "none"', 'match'],
    ['(user.costCenter ?: "none") == "none"', 'match'],
    ['(user.blank ?: "none") == "none"', 'match'],
    ['(user.headcount ?: 0) == 3', 'match'],
    ['(user.costCenter ?: user.nullable ?: "z") == "z"', 'match'],
    ['Arrays.contains(user.costCenter ?: {"a"}, "a")', 'match'],
    ['Arrays.contains(user.roles ?: {}, "admin")', 'match'],
    ['(user.department ?: "none") == "none"', 'no-match'],
  ])('answers %s', (expression, outcome) => {
    expect(evaluate(expression)).toEqual({ outcome });
  });

  it('keeps a false or zero value rather than falling back', () => {
    expect(evaluate('(false ?: true) == false')).toEqual({ outcome: 'match' });
    expect(evaluate('(0 ?: 1) == 0')).toEqual({ outcome: 'match' });
  });

  it('declines when the value is unresolved, whatever the fallback', () => {
    expect(evaluate('(user.roles[9] ?: "x") == "x"')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'index-out-of-range',
    });
  });

  it('does not walk a fallback it does not select', () => {
    expect(evaluate('(user.department ?: user.roles[9]) == "Engineering"')).toEqual({
      outcome: 'match',
    });
  });

  it('passes the grammar gate only when both sides do', () => {
    expect(evaluate('(user.department ?: app.name) == "x"')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'unsupported-node',
    });
  });
});
