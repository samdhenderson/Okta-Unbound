/**
 * @module shared/rules/ruleParser.spel.test
 * @description Pins the SpEL grammar the shared parser reads, where Okta's docs
 * are silent and SpEL (which Okta EL is built on) is the authority: word
 * operators and literals in any letter case, `gt`/`ge`/`lt`/`le`, and collection
 * operations kept as one node rather than breaking the whole expression.
 */

import { describe, expect, it } from 'vitest';
import { projectAlone } from '../../test/factories/treeShape';
import { tryEvaluateRuleExpression, tryEvaluateRuleExpressionDetailed } from '../ruleEvaluator';
import type { OktaUser } from '../types';
import { createDoc } from './builder/document';
import { allNodes } from './builder/tree/navigate';
import { projectTree } from './builder/tree/project';
import { isCollectionExpression, parseRuleSource } from './ruleParser';

const user: OktaUser = {
  id: '00uFAKEuser00001',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    department: 'Engineering',
    level: 4,
  },
};

describe('word operators and literals in any letter case', () => {
  it.each([
    'user.department EQ "Engineering"',
    'user.department Eq "Engineering" AnD NOT (user.level LT 2)',
    'user.level gt 3 and user.level GE 4 and user.level le 4 And user.level lE 9',
    'user.department ne "Sales" oR false',
    'user.missing == NULL && TRUE',
  ])('evaluates %s as SpEL does', (expression) => {
    expect(tryEvaluateRuleExpression(expression, user)).toBe('match');
  });

  it('reads True/fAlse/Null as the literals they spell', () => {
    for (const [text, value] of [
      ['True', true],
      ['fAlse', false],
      ['Null', null],
    ] as const) {
      const parsed = parseRuleSource(text);
      expect(parsed.ok && parsed.ast).toMatchObject({ type: 'Literal', value });
    }
  });

  it('keeps an attribute named like an operator an attribute', () => {
    expect(tryEvaluateRuleExpression('user.andy == null && user.notes == null', user)).toBe(
      'match',
    );
  });
});

describe('collection operations', () => {
  it('parses projection and selection as one node, its bracket kept as written', () => {
    const parsed = parseRuleSource("session.amr.?[#this == 'mfa']");
    expect(parsed.ok && isCollectionExpression(parsed.ast)).toBe(true);
    expect(parsed.ok && parsed.ast).toMatchObject({ operator: '?', selection: "#this == 'mfa'" });
  });

  it('is declined by the evaluator, the whole expression with it', () => {
    for (const expression of [
      'user.roles.![name].size() > 0',
      'user.roles.![name].size() > 0 || user.level == 4',
      'user.roles.![name] == null',
    ]) {
      expect(tryEvaluateRuleExpressionDetailed(expression, user).outcome).toBe('unevaluable');
    }
  });

  it('is one island on an Identity Engine surface, and the rest still reads', () => {
    const tree = projectTree(
      createDoc("session.amr.?[#this == 'mfa'].size() > 0 && security.risk.level == 'HIGH'"),
      'appSignIn',
    );
    const islands = allNodes(tree).flatMap(({ node }) => (node.kind === 'island' ? [node] : []));
    expect(islands.map((island) => island.reason)).toEqual(['collection-operation']);
    expect(
      projectAlone("user.getGroups({'group.type': 'APP_GROUP'}).![profile.name]", 'appSignIn'),
    ).toMatchObject({ kind: 'island', reason: 'collection-operation' });
  });

  it('refuses an unclosed bracket', () => {
    expect(parseRuleSource('user.roles.![name').ok).toBe(false);
  });
});
