/**
 * @module shared/rules/builder/lint/population.fix.test
 * @description Pins the `case-variants` Aa fix, rebuilt over the typed tree
 * when the row model was retired: the clause it rewrites (either way round,
 * parentheses included, a dotted or computed read kept in its spelling), the
 * word-safe splice, the clauses it is never offered on (a negated comparison,
 * one nested past two groups), and that the fixed text matches a user whose
 * value differs only in case. Fakes only.
 */

import { describe, expect, it } from 'vitest';
import { tryEvaluateRuleExpression } from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import { createDoc, editDoc } from '../document';
import { lintCaseVariants } from './population';
import type { LintContext } from './types';

function user(n: number, department: string): OktaUser {
  return {
    id: `00uFAKE${String(n).padStart(13, '0')}`,
    status: 'ACTIVE',
    profile: {
      login: `user${n}@example.com`,
      email: `user${n}@example.com`,
      firstName: 'Fake',
      lastName: `User${n}`,
      department,
    },
  };
}

const USERS = [user(1, 'Engineering'), user(2, 'ENGINEERING')];

const CTX: LintContext = {
  population: {
    users: USERS,
    source: 'group-scope',
    groupName: 'Fake Group',
    complete: true,
    expression: null,
  },
};

/** The source with the first finding's fix applied, or `null` when it has none. */
function fixed(source: string): string | null {
  const doc = createDoc(source);
  const [finding] = lintCaseVariants(doc, CTX);
  if (!finding) throw new Error(`no case-variants finding for ${source}`);
  if (!finding.fix) return null;
  expect(finding.fix.code).toBe('ignore-case');
  const edited = editDoc(doc, finding.fix.patches);
  if (!edited.ok) throw new Error('fix did not apply');
  return edited.doc.source;
}

describe('the case-variants fix', () => {
  it.each([
    ['"Engineering" == user.department', 'String.toLowerCase(user.department) == "engineering"'],
    ['user.department eq "Engineering"', 'String.toLowerCase(user.department) == "engineering"'],
    [
      'user.x == "a" &&  (user.department == "Engineering")',
      'user.x == "a" &&  String.toLowerCase(user.department) == "engineering"',
    ],
    [
      'user["department"] == "Engineering"',
      'String.toLowerCase(user["department"]) == "engineering"',
    ],
    [
      "user['department'] == 'Engineering'",
      'String.toLowerCase(user["department"]) == "engineering"',
    ],
    [
      'user.x == "a" or(user.department == "Engineering")',
      'user.x == "a" or String.toLowerCase(user.department) == "engineering"',
    ],
    [
      'user.x == "a" && (user.x == "b" || user.department == "Engineering")',
      'user.x == "a" && (user.x == "b" || String.toLowerCase(user.department) == "engineering")',
    ],
  ])('rewrites %s', (source, expected) => {
    expect(fixed(source)).toBe(expected);
  });

  it.each([
    '!(user.department == "Engineering")',
    'user.x == "a" && (user.x == "b" || (user.x == "c" && user.department == "Engineering"))',
    '(user.department == "Engineering") == true',
    'user.department == "Engineering" ? true : false',
  ])('is not offered on %s', (source) => {
    expect(fixed(source)).toBeNull();
  });

  it('then matches a value that differs only in case', () => {
    const source = 'user.department == "Engineering"';
    const text = fixed(source);
    if (text === null) throw new Error('no fix');
    expect(tryEvaluateRuleExpression(source, USERS[1])).toBe('no-match');
    expect(tryEvaluateRuleExpression(text, USERS[1])).toBe('match');
  });
});
