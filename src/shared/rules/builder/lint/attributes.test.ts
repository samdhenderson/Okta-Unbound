/**
 * @module shared/rules/builder/lint/attributes.test
 * @description Pins the schema lints: an unknown attribute with its
 * did-you-mean (case-insensitive exact first, then edit distance ≤ 2, nothing
 * on a tie) and a name-only fix in both the dotted and computed forms; a list
 * attribute compared with `==` rewritten to `Arrays.contains`; boolean and
 * number literals mismatched with the attribute's type, fixed only when
 * lossless. Every fix's result parses and evaluates as intended. Nothing is
 * emitted without a schema.
 */

import { describe, expect, it } from 'vitest';
import type { OktaUserProfileSchema } from '../../../schemas/okta';
import { tryEvaluateRuleExpressionDetailed } from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import { createDoc, editDoc } from '../document';
import {
  lintListEquality,
  lintLiteralTypes,
  lintUnknownAttributes,
  suggestAttribute,
} from './attributes';
import type { Finding, LintContext } from './types';

const schema: OktaUserProfileSchema = {
  definitions: {
    base: {
      properties: {
        login: { type: 'string' },
        email: { type: 'string' },
        department: { type: 'string' },
        employeeNumber: { type: 'string' },
      },
    },
    custom: {
      properties: {
        isContractor: { type: 'boolean' },
        roles: { type: 'array' },
        level: { type: 'integer' },
        score: { type: 'number' },
        'cost-center': { type: 'string' },
        costA: { type: 'string' },
        costB: { type: 'string' },
      },
    },
  },
};

const ctx: LintContext = { schema };

const user: OktaUser = {
  id: '00uFAKEuser00001',
  status: 'ACTIVE',
  profile: {
    login: 'user@example.com',
    firstName: 'Fake',
    lastName: 'User',
    email: 'user@example.com',
    department: 'Engineering',
    employeeNumber: '42',
    isContractor: true,
    roles: ['admin', 'viewer'],
    level: 42,
    score: 1.5,
    'cost-center': 'CC1',
  },
};

/** The source a fix produces. */
function applied(source: string, finding: Finding): string {
  if (!finding.fix) throw new Error('finding has no fix');
  const edit = editDoc(createDoc(source), finding.fix.patches);
  if (!edit.ok) throw new Error('fix refused');
  return edit.doc.source;
}

/** The evaluator's outcome for a source against the fake user. */
function outcome(source: string): string {
  return tryEvaluateRuleExpressionDetailed(source, user).outcome;
}

describe('suggestAttribute', () => {
  const known = ['department', 'Department2', 'email', 'costA', 'costB'];
  it.each([
    ['DEPARTMENT', 'department'],
    ['departmnt', 'department'],
    ['emial', 'email'],
    ['costC', null], // costA and costB tie at distance 1
    ['somethingElse', null],
  ])('%s → %s', (name, expected) => {
    expect(suggestAttribute(name, known)).toBe(expected);
  });

  it('suggests nothing when two names match ignoring case', () => {
    expect(suggestAttribute('title', ['Title', 'TITLE'])).toBeNull();
  });
});

describe('lintUnknownAttributes', () => {
  it('emits nothing without a schema', () => {
    const doc = createDoc('user.departmnt == "Engineering"');
    expect(lintUnknownAttributes(doc, {})).toEqual([]);
    expect(lintUnknownAttributes(doc, { schema: null })).toEqual([]);
  });

  it('passes schema properties and top-level user fields', () => {
    const doc = createDoc(
      'user.department == "x" and user.status == "ACTIVE" and user.lastLogin != null',
    );
    expect(lintUnknownAttributes(doc, ctx)).toEqual([]);
  });

  it('does not read a method callee as an attribute', () => {
    const doc = createDoc('user.getInternalProperty("status") == "ACTIVE"');
    expect(lintUnknownAttributes(doc, ctx)).toEqual([]);
  });

  it('fixes the dotted form by rewriting the name after the last dot', () => {
    const source = 'user.departmnt == "Engineering"';
    const [finding] = lintUnknownAttributes(createDoc(source), ctx);
    expect(finding).toMatchObject({
      code: 'unknown-attribute',
      severity: 'warning',
      span: [0, 14],
      data: { attribute: 'departmnt', suggestion: 'department' },
    });
    const fixed = applied(source, finding);
    expect(fixed).toBe('user.department == "Engineering"');
    expect(outcome(fixed)).toBe('match');
  });

  it('fixes the computed form by rewriting the literal', () => {
    const source = 'user["cost-centre"] == "CC1"';
    const [finding] = lintUnknownAttributes(createDoc(source), ctx);
    expect(finding).toMatchObject({ data: { suggestion: 'cost-center' } });
    const fixed = applied(source, finding);
    expect(fixed).toBe('user["cost-center"] == "CC1"');
    expect(outcome(fixed)).toBe('match');
  });

  it('offers no dotted fix when the suggestion is not an identifier', () => {
    const [finding] = lintUnknownAttributes(createDoc('user.cost_center == "CC1"'), ctx);
    expect(finding).toMatchObject({ data: { suggestion: 'cost-center' } });
    expect(finding.fix).toBeUndefined();
  });

  it('reports with no suggestion and no fix when nothing is close', () => {
    const [finding] = lintUnknownAttributes(createDoc('user.zzzzzz == "x"'), ctx);
    expect(finding).toMatchObject({ data: { attribute: 'zzzzzz', suggestion: null } });
    expect(finding.fix).toBeUndefined();
  });
});

describe('lintListEquality', () => {
  it('emits nothing without a schema', () => {
    expect(lintListEquality(createDoc('user.roles == "admin"'), {})).toEqual([]);
  });

  it('rewrites == as Arrays.contains, either way round, and it evaluates as membership', () => {
    for (const source of ['user.roles == "admin"', '"admin" == user.roles']) {
      const [finding] = lintListEquality(createDoc(source), ctx);
      expect(finding).toMatchObject({
        code: 'list-attribute-equality',
        severity: 'warning',
        span: [0, source.length],
        data: { attribute: 'roles', operator: 'eq' },
      });
      const fixed = applied(source, finding);
      expect(fixed).toBe('Arrays.contains(user.roles, "admin")');
      expect(outcome(fixed)).toBe('match');
    }
  });

  it('keeps the rest of the condition byte for byte', () => {
    const source = 'user.department == "Engineering"  and  (user.roles eq "viewer")';
    const [finding] = lintListEquality(createDoc(source), ctx);
    const fixed = applied(source, finding);
    expect(fixed).toBe(
      'user.department == "Engineering"  and  (Arrays.contains(user.roles, "viewer"))',
    );
    expect(outcome(fixed)).toBe('match');
  });

  it('reports != without a fix', () => {
    const [finding] = lintListEquality(createDoc('user.roles != "admin"'), ctx);
    expect(finding).toMatchObject({ data: { operator: 'ne' } });
    expect(finding.fix).toBeUndefined();
  });

  it('passes a scalar attribute', () => {
    expect(lintListEquality(createDoc('user.department == "admin"'), ctx)).toEqual([]);
  });
});

describe('lintLiteralTypes', () => {
  it('emits nothing without a schema', () => {
    expect(lintLiteralTypes(createDoc('user.isContractor == "true"'), {})).toEqual([]);
  });

  it('unquotes "true" compared with a boolean attribute', () => {
    const source = 'user.isContractor == "true"';
    const [finding] = lintLiteralTypes(createDoc(source), ctx);
    expect(finding).toMatchObject({
      code: 'boolean-string-mismatch',
      span: [21, 27],
      data: { attribute: 'isContractor', attributeType: 'boolean', literal: 'true' },
      fix: { code: 'unquote-boolean' },
    });
    expect(outcome(source)).toBe('no-match');
    const fixed = applied(source, finding);
    expect(fixed).toBe('user.isContractor == true');
    expect(outcome(fixed)).toBe('match');
  });

  it('passes a boolean attribute compared with any other string', () => {
    expect(lintLiteralTypes(createDoc('user.isContractor == "yes"'), ctx)).toEqual([]);
  });

  it('quotes a keyword compared with a string attribute', () => {
    const source = 'user.department != false';
    const [finding] = lintLiteralTypes(createDoc(source), ctx);
    expect(finding).toMatchObject({
      code: 'boolean-string-mismatch',
      data: { attribute: 'department', attributeType: 'string', literal: 'false' },
      fix: { code: 'quote-boolean' },
    });
    const fixed = applied(source, finding);
    expect(fixed).toBe('user.department != "false"');
    expect(createDoc(fixed).parse.ok).toBe(true);
  });

  it('unquotes an exactly-spelled number compared with a number attribute', () => {
    for (const [source, expected] of [
      ['user.level == "42"', 'user.level == 42'],
      ['user.score > "1"', 'user.score > 1'],
      ['user.level == "-3"', 'user.level == -3'],
    ]) {
      const [finding] = lintLiteralTypes(createDoc(source), ctx);
      expect(finding).toMatchObject({
        code: 'number-string-mismatch',
        fix: { code: 'unquote-number' },
      });
      const fixed = applied(source, finding);
      expect(fixed).toBe(expected);
      expect(outcome(fixed)).not.toBe('unevaluable');
    }
    expect(
      outcome(
        applied('user.level == "42"', lintLiteralTypes(createDoc('user.level == "42"'), ctx)[0]),
      ),
    ).toBe('match');
  });

  it.each(['"042"', '"4.0"', '"1e3"', '" 42"', '"abc"', '""'])(
    'reports %s against a number attribute without a fix',
    (literal) => {
      const [finding] = lintLiteralTypes(createDoc(`user.level == ${literal}`), ctx);
      expect(finding).toMatchObject({
        code: 'number-string-mismatch',
        data: { attributeType: 'integer' },
      });
      expect(finding.fix).toBeUndefined();
    },
  );

  it('quotes a number compared with a string attribute only when written exactly', () => {
    const source = 'user.employeeNumber == 42';
    const [finding] = lintLiteralTypes(createDoc(source), ctx);
    expect(finding).toMatchObject({
      code: 'number-string-mismatch',
      data: { attribute: 'employeeNumber', attributeType: 'string' },
      fix: { code: 'quote-number' },
    });
    const fixed = applied(source, finding);
    expect(fixed).toBe('user.employeeNumber == "42"');
    expect(outcome(fixed)).toBe('match');

    const [unexact] = lintLiteralTypes(createDoc('user.employeeNumber == 4.50'), ctx);
    expect(unexact.code).toBe('number-string-mismatch');
    expect(unexact.fix).toBeUndefined();
  });

  it('does not flag a relational comparison of a string attribute with a number', () => {
    expect(lintLiteralTypes(createDoc('user.employeeNumber > 5'), ctx)).toEqual([]);
  });

  it('passes matching types and transformed subjects', () => {
    const doc = createDoc(
      'user.level == 42 and user.isContractor == true and String.len(user.department) == 11',
    );
    expect(lintLiteralTypes(doc, ctx)).toEqual([]);
  });
});
