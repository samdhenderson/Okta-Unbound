/**
 * @module shared/rules/builder/lint/functions.test
 * @description Pins the function lints: every refused function is reported
 * with its dialect reason, its remove-clause fix deletes the clause and one
 * adjacent connective (left or right operand, parenthesised or not) and the
 * result parses and evaluates as the remaining clauses do, no fix when the
 * clause is the whole condition or sits under a negation, and `unevaluable-here` carries the
 * evaluator's reason code and stays silent where `refused-function` speaks.
 */

import { describe, expect, it } from 'vitest';
import { tryEvaluateRuleExpressionDetailed } from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import { createDoc, editDoc } from '../document';
import { lintRefusedFunctions, lintUnevaluable } from './functions';
import type { Finding } from './types';

const user: OktaUser = {
  id: '00uFAKEuser00001',
  status: 'ACTIVE',
  profile: {
    login: 'user@example.com',
    firstName: 'Fake',
    lastName: 'User',
    email: 'user@example.com',
    department: 'Engineering',
  },
};

/** The source a fix produces. */
function applied(source: string, finding: Finding): string {
  if (!finding.fix) throw new Error('finding has no fix');
  const edit = editDoc(createDoc(source), finding.fix.patches);
  if (!edit.ok) throw new Error('fix refused');
  return edit.doc.source;
}

describe('lintRefusedFunctions', () => {
  it.each([
    ['Time.now("UTC") == "x"', 'Time.now', 'okta-rejects-in-group-rule'],
    ['Convert.toInt(user.level) > 3', 'Convert.toInt', 'okta-rejects-in-group-rule'],
    ['Instant.now() == "x"', 'Instant.now', 'org-timezone-unreadable'],
    ['String.replaceFirst(user.a, "x", "y") == "z"', 'String.replaceFirst', 'java-regex-target'],
    ['Arrays.isEmpty(Arrays.flatten(user.roles))', 'Arrays.flatten', 'returns-collection'],
  ])('reports %s', (source, fn, reason) => {
    const [finding] = lintRefusedFunctions(createDoc(source));
    expect(finding).toMatchObject({
      code: 'refused-function',
      severity: 'danger',
      data: { function: fn, reason },
    });
    // The clause is the whole condition: removing it would leave nothing.
    expect(finding.fix).toBeUndefined();
  });

  it.each([
    // left operand
    [
      'Time.now("UTC") == "x" and user.department == "Engineering"',
      'user.department == "Engineering"',
    ],
    // right operand
    [
      'user.department == "Engineering" AND Convert.toInt(user.level) > 3',
      'user.department == "Engineering"',
    ],
    // parenthesised and negated operand, middle of a chain
    [
      'user.department == "Engineering" || (not Instant.now() == "x") || user.login == "nobody@example.com"',
      'user.department == "Engineering" || user.login == "nobody@example.com"',
    ],
    // nested connective: only the inner clause goes
    [
      'user.department == "Engineering" and (Time.now() == "x" or user.email == "user@example.com")',
      'user.department == "Engineering" and (user.email == "user@example.com")',
    ],
  ])('removes the clause from %s', (source, expected) => {
    const [finding] = lintRefusedFunctions(createDoc(source));
    expect(finding.fix?.code).toBe('remove-clause');
    const fixed = applied(source, finding);
    expect(fixed).toBe(expected);
    expect(createDoc(fixed).parse.ok).toBe(true);
    expect(tryEvaluateRuleExpressionDetailed(fixed, user)).toEqual(
      tryEvaluateRuleExpressionDetailed(expected, user),
    );
    expect(tryEvaluateRuleExpressionDetailed(fixed, user).outcome).toBe('match');
  });

  it.each([
    'NOT (user.department == "Engineering" AND Time.now() == "x")',
    '!(user.department == "Engineering" and Time.now() == "x")',
    'not (user.department == "Engineering" or (user.a == "b" and Convert.toInt(user.level) > 3))',
    '(user.department == "Engineering" and Time.now() == "x") != true',
    '(user.department == "Engineering" and Time.now() == "x") == false',
  ])('offers no remove-clause fix under a negation: %s', (source) => {
    const [finding] = lintRefusedFunctions(createDoc(source));
    expect(finding.code).toBe('refused-function');
    expect(finding.fix).toBeUndefined();
  });

  it('still offers the fix through a polarity-preserving wrapper', () => {
    const source = '(user.department == "Engineering" and Time.now() == "x") == true';
    const [finding] = lintRefusedFunctions(createDoc(source));
    expect(applied(source, finding)).toBe('(user.department == "Engineering") == true');
  });

  it('reports nothing for supported functions or an unparseable source', () => {
    expect(lintRefusedFunctions(createDoc('String.toLowerCase(user.a) == "x"'))).toEqual([]);
    expect(lintRefusedFunctions(createDoc('Time.now( and'))).toEqual([]);
  });
});

describe('lintUnevaluable', () => {
  it('carries the evaluator reason code for the clause it cannot answer', () => {
    const source =
      'user.department == "Engineering" and user.getInternalProperty("status") == "ACTIVE"';
    const findings = lintUnevaluable(createDoc(source));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      code: 'unevaluable-here',
      severity: 'info',
      span: [37, source.length],
      data: { reasonCode: 'unknown-fn' },
    });
  });

  it('treats membership calls as answerable and leaves refused calls to their own lint', () => {
    const source =
      'isMemberOfGroupName("Engineering") or Time.now() == "x" or isMemberOfGroup("00gFAKE0000000000001")';
    expect(lintUnevaluable(createDoc(source))).toEqual([]);
  });

  it('reports nothing for a fully evaluable condition', () => {
    expect(
      lintUnevaluable(createDoc('String.startsWith(user.email, "a") and user.a != "b"')),
    ).toEqual([]);
  });
});

describe('lintRefusedFunctions, read through the typed tree', () => {
  it('reports the call the tree marks refused, at any depth of arguments', () => {
    const source = 'String.len(String.toLowerCase(Time.now())) > 3';
    expect(lintRefusedFunctions(createDoc(source))).toEqual([
      {
        code: 'refused-function',
        severity: 'danger',
        span: [30, 40],
        data: { function: 'Time.now', reason: 'okta-rejects-in-group-rule' },
      },
    ]);
  });

  it('still reports a refused call inside text the tree keeps as an island', () => {
    // `+` makes the left side an arithmetic island; Okta still sees the call.
    const source = 'Time.now() + 1 == 2 and user.department == "Engineering"';
    expect(lintRefusedFunctions(createDoc(source))).toMatchObject([
      { code: 'refused-function', span: [0, 10], data: { function: 'Time.now' } },
    ]);
  });

  it('reports nothing for an allowed call', () => {
    expect(lintRefusedFunctions(createDoc('String.len(user.department) > 3'))).toEqual([]);
  });
});
