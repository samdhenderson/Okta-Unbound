/**
 * @module shared/rules/consolidation.test
 * @description Unit tests for the pure duplicate-rule detection helpers.
 */

import { describe, it, expect } from 'vitest';
import {
  mergeIdentityKey,
  haveIdenticalConditions,
  findMergeableRuleGroups,
  findExclusionDifferRuleGroups,
} from './consolidation';
import type { OktaGroupRule } from '../types';

function rule(over: Partial<OktaGroupRule> = {}): OktaGroupRule {
  return {
    id: 'r1',
    name: 'Eng',
    status: 'ACTIVE',
    type: 'group_rule',
    created: '',
    lastUpdated: '',
    conditions: { expression: { value: 'user.department=="Eng"', type: 'x' } },
    actions: { assignUserToGroups: { groupIds: ['g1'] } },
    ...over,
  };
}

/** A rule with the given expression and `conditions.people`, for identity tests. */
function withConditions(
  id: string,
  value: string,
  people?: NonNullable<OktaGroupRule['conditions']>['people'],
): OktaGroupRule {
  return rule({ id, conditions: { expression: { value, type: 't' }, people } });
}

describe('mergeIdentityKey', () => {
  it('ignores whitespace, which the parse tree does not carry', () => {
    expect(mergeIdentityKey(withConditions('a', 'user.dept=="X"'))).toBe(
      mergeIdentityKey(withConditions('b', '  user.dept  ==  "X" ')),
    );
  });

  it('keeps the case of string literals, which Okta compares case-sensitively', () => {
    expect(mergeIdentityKey(withConditions('a', 'user.dept == "Sales"'))).not.toBe(
      mergeIdentityKey(withConditions('b', 'user.dept == "sales"')),
    );
  });

  it('keeps the case of attribute names', () => {
    expect(mergeIdentityKey(withConditions('a', 'user.Dept == "X"'))).not.toBe(
      mergeIdentityKey(withConditions('b', 'user.dept == "X"')),
    );
  });

  it('separates rules whose excluded users, excluded groups or included groups differ', () => {
    const base = mergeIdentityKey(withConditions('a', 'user.dept == "X"'));
    for (const people of [
      { users: { exclude: ['00uFAKE1'] } },
      { groups: { exclude: ['00gFAKE1'] } },
      { groups: { include: ['00gFAKE1'] } },
    ]) {
      expect(mergeIdentityKey(withConditions('b', 'user.dept == "X"', people))).not.toBe(base);
    }
  });

  it('treats exclusion lists as sets, so order never separates two rules', () => {
    expect(
      mergeIdentityKey(
        withConditions('a', 'user.dept == "X"', { users: { exclude: ['00uFAKE1', '00uFAKE2'] } }),
      ),
    ).toBe(
      mergeIdentityKey(
        withConditions('b', 'user.dept == "X"', { users: { exclude: ['00uFAKE2', '00uFAKE1'] } }),
      ),
    );
  });

  it('compares an expression the parser rejects as its exact text', () => {
    expect(mergeIdentityKey(withConditions('a', 'user.dept == (('))).toBe(
      mergeIdentityKey(withConditions('b', ' user.dept == (( ')),
    );
    expect(mergeIdentityKey(withConditions('a', 'user.dept == (('))).not.toBe(
      mergeIdentityKey(withConditions('b', 'user.dept ==  ((')),
    );
  });

  it('has no key for a rule with no expression', () => {
    expect(mergeIdentityKey(withConditions('a', '   '))).toBeNull();
  });
});

describe('haveIdenticalConditions', () => {
  it('holds when every rule shares one key', () => {
    expect(
      haveIdenticalConditions([
        withConditions('a', 'user.dept == "X"'),
        withConditions('b', 'user.dept=="X"'),
      ]),
    ).toBe(true);
  });

  it('fails when one rule excludes someone the others do not', () => {
    expect(
      haveIdenticalConditions([
        withConditions('a', 'user.dept == "X"'),
        withConditions('b', 'user.dept == "X"', { users: { exclude: ['00uFAKE1'] } }),
      ]),
    ).toBe(false);
  });

  it('fails for no rules and for rules with no expression', () => {
    expect(haveIdenticalConditions([])).toBe(false);
    expect(haveIdenticalConditions([withConditions('a', ''), withConditions('b', '')])).toBe(false);
  });
});

describe('findMergeableRuleGroups', () => {
  it('clusters rules with identical expressions and unions their target groups', () => {
    const rules = [
      rule({ id: 'a', actions: { assignUserToGroups: { groupIds: ['g1'] } } }),
      rule({ id: 'b', actions: { assignUserToGroups: { groupIds: ['g2'] } } }),
      rule({ id: 'c', conditions: { expression: { value: 'user.dept=="Sales"', type: 't' } } }),
    ];
    const groups = findMergeableRuleGroups(rules);
    expect(groups).toHaveLength(1);
    expect(groups[0].rules.map((r) => r.id)).toEqual(['a', 'b']);
    expect(groups[0].unionGroupIds).toEqual(['g1', 'g2']);
  });

  it('does not cluster rules whose expressions match but whose exclusions differ', () => {
    // Merging these would copy the first rule's conditions onto the second rule's
    // groups, adding the user it excludes to them.
    const rules = [
      withConditions('a', 'user.dept == "X"'),
      withConditions('b', 'user.dept == "X"', { users: { exclude: ['00uFAKE1'] } }),
    ];
    expect(findMergeableRuleGroups(rules)).toEqual([]);
  });

  it('does not cluster rules whose string literals differ only in case', () => {
    const rules = [
      withConditions('a', 'user.dept == "Sales"'),
      withConditions('b', 'user.dept == "sales"'),
    ];
    expect(findMergeableRuleGroups(rules)).toEqual([]);
  });

  it('shows the shared expression verbatim, not normalised', () => {
    const rules = [
      withConditions('a', ' user.Dept == "Sales" '),
      withConditions('b', 'user.Dept=="Sales"'),
    ];
    expect(findMergeableRuleGroups(rules)[0].expression).toBe('user.Dept == "Sales"');
  });

  it('ignores single rules and empty expressions', () => {
    const rules = [
      rule({ id: 'a' }),
      rule({ id: 'b', conditions: { expression: { value: '', type: 't' } } }),
      rule({ id: 'c', conditions: { expression: { value: '', type: 't' } } }),
    ];
    expect(findMergeableRuleGroups(rules)).toEqual([]);
  });
});

describe('findExclusionDifferRuleGroups', () => {
  it('finds rules that share a condition but exclude different people', () => {
    const rules = [
      withConditions('a', 'user.dept == "Sales"', {
        groups: { exclude: ['00gFAKE1'] },
        users: { exclude: ['00uFAKE1'] },
      }),
      withConditions('b', 'user.dept=="Sales"', { groups: { exclude: ['00gFAKE1'] } }),
      withConditions('c', 'user.dept == "Eng"'),
    ];
    const groups = findExclusionDifferRuleGroups(rules);
    expect(groups).toHaveLength(1);
    expect(groups[0].rules.map((r) => r.id)).toEqual(['a', 'b']);
    expect(groups[0].expression).toBe('user.dept == "Sales"');
  });

  it('says nothing about rules whose exclusions match too — those merge', () => {
    const rules = [
      withConditions('a', 'user.dept == "X"'),
      withConditions('b', 'user.dept == "X"'),
    ];
    expect(findExclusionDifferRuleGroups(rules)).toEqual([]);
    expect(findMergeableRuleGroups(rules)).toHaveLength(1);
  });

  it('lists every rule on the condition when a mergeable pair has a third that differs', () => {
    const rules = [
      withConditions('a', 'user.dept == "X"'),
      withConditions('b', 'user.dept == "X"'),
      withConditions('c', 'user.dept == "X"', { users: { exclude: ['00uFAKE1'] } }),
    ];
    expect(findMergeableRuleGroups(rules)[0].rules.map((r) => r.id)).toEqual(['a', 'b']);
    expect(findExclusionDifferRuleGroups(rules)[0].rules.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('ignores rules with no expression and conditions held by one rule', () => {
    const rules = [
      withConditions('a', ''),
      withConditions('b', '', { users: { exclude: ['00uFAKE1'] } }),
      withConditions('c', 'user.dept == "X"'),
    ];
    expect(findExclusionDifferRuleGroups(rules)).toEqual([]);
  });
});
