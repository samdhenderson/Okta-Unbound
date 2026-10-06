/**
 * Tests that the explainer quotes Okta EL syntax back exactly as Okta writes
 * it: a brace list stays in braces, a square-bracket list stays as written.
 */
import { describe, expect, it } from 'vitest';
import { stringifyNode } from './clauseShape';
import { explainRuleExpression, type ClauseTreeNode } from './explainExpression';
import type { OktaUser } from '../types';

const user = {
  id: '00uFAKE0000000000000',
  status: 'ACTIVE',
  profile: { login: 'user@example.com', department: 'Engineering', roles: ['admin'] },
} as unknown as OktaUser;

/** The root clause's quoted text and outcome. */
function rootLeaf(expression: string): { text: string; status: string } {
  const tree: ClauseTreeNode = explainRuleExpression(expression, user).tree;
  if (tree.node !== 'leaf') throw new Error('expected a single clause');
  return { text: tree.expressionText, status: tree.status };
}

describe('explainRuleExpression — Okta list syntax', () => {
  it('quotes a brace list in braces and evaluates it', () => {
    expect(rootLeaf('Arrays.contains({"Sales", "Engineering"}, user.department)')).toEqual({
      text: 'Arrays.contains({"Sales", "Engineering"}, user.department)',
      status: 'pass',
    });
  });

  it('quotes an Elvis expression and an index read as Okta writes them', () => {
    expect(rootLeaf('(user.nick ?: user.department) == "Engineering"')).toEqual({
      text: '(user.nick ?: user.department) == "Engineering"',
      status: 'pass',
    });
    expect(rootLeaf('user.roles[0] == "admin"')).toEqual({
      text: 'user.roles[0] == "admin"',
      status: 'pass',
    });
  });

  it('quotes a square-bracket list as written and does not evaluate it', () => {
    expect(rootLeaf('Arrays.contains(["Sales"], user.department)')).toEqual({
      text: 'Arrays.contains(["Sales"], user.department)',
      status: 'not-evaluated',
    });
  });
});

describe('stringifyNode on a pathologically deep tree', () => {
  it('returns the placeholder instead of throwing', () => {
    let node: Parameters<typeof stringifyNode>[0] = { type: 'Identifier', name: 'a' };
    for (let i = 0; i < 200_000; i++) {
      node = { type: 'ElvisExpression', left: { type: 'Identifier', name: 'a' }, right: node };
    }
    expect(stringifyNode(node)).toBe('[unsupported expression]');
  });
});
