/*
 * `leavesOf`, the one walker over `RuleExplanation.tree`.
 *
 * Its callers keep different leaf filters, and one of them prunes: `descend`
 * gates whether a connective's children are visited at all, which is not the
 * same as filtering the leaves afterwards.
 */
import { describe, it, expect } from 'vitest';
import { explainRuleExpression, leavesOf } from './explainExpression';
import type { OktaUser } from '../types';

const user: OktaUser = {
  id: '00uFAKE0000000000000',
  status: 'ACTIVE',
  profile: {
    login: 'user@example.com',
    email: 'user@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    department: 'Engineering',
    title: 'Intern',
    city: 'San Francisco',
  },
};

const texts = (expression: string, descend?: Parameters<typeof leavesOf>[1]): string[] =>
  leavesOf(explainRuleExpression(expression, user).tree, descend).map((l) => l.expressionText);

describe('leavesOf', () => {
  it('returns a leaf root as the one result', () => {
    expect(texts('user.department == "Engineering"')).toEqual(['user.department == "Engineering"']);
  });

  it('returns every leaf, nested ones included, in source order', () => {
    expect(
      texts('user.city == "Berlin" && (user.title == "Intern" || user.department == "Sales")'),
    ).toEqual(['user.city == "Berlin"', 'user.title == "Intern"', 'user.department == "Sales"']);
  });

  it('does not descend into a subtree the predicate refuses, even a failing leaf inside it', () => {
    // The root AND fails (Berlin); its nested OR passes (Intern) and holds a
    // failing leaf (Sales). Pruning on `verdict === "fail"` must never visit the
    // OR's children, which a leaf filter applied afterwards would not guarantee.
    const expression =
      'user.city == "Berlin" && (user.title == "Intern" || user.department == "Sales")';
    const { tree } = explainRuleExpression(expression, user);
    const visited: string[] = [];

    const kept = leavesOf(tree, (connective) => {
      visited.push(connective.kind);
      return connective.verdict === 'fail';
    });

    expect(kept.map((l) => l.expressionText)).toEqual(['user.city == "Berlin"']);
    // Asked about the root and the OR, and nothing beneath the refused OR.
    expect(visited).toEqual(['and', 'or']);
  });

  it('contributes nothing when the predicate refuses the root itself', () => {
    expect(texts('user.city == "Berlin" && user.title == "Intern"', () => false)).toEqual([]);
  });
});
