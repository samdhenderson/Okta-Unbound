/**
 * @module shared/rules/moveDestinations.test
 * @description Which loaded rules a moved target group is offered to, and the
 * reason counted for each one left out.
 */
import { describe, it, expect } from 'vitest';
import { moveDestinations } from './moveDestinations';
import { MAX_RULE_TARGETS } from './ruleTargets';
import type { FormattedRule } from '../types';

const CON = '00gFAKE00000000CON01';

function rule(id: string, over: Partial<FormattedRule> = {}): FormattedRule {
  return {
    id,
    name: id,
    status: 'ACTIVE',
    condition: 'user.department == "Engineering"',
    groupIds: ['00gFAKE00000000ENG01'],
    userAttributes: [],
    ...over,
  } as FormattedRule;
}

describe('moveDestinations', () => {
  it('offers every other rule that can take the group, in loaded order', () => {
    const rules = [rule('00rFAKE1'), rule('00rFAKE2'), rule('00rFAKE3')];
    const { candidates, excluded } = moveDestinations(rules, '00rFAKE2', CON);
    expect(candidates.map((r) => r.id)).toEqual(['00rFAKE1', '00rFAKE3']);
    expect(excluded).toEqual({ 'has-group': 0, broken: 0, full: 0 });
  });

  it('never offers the source rule, and does not count it as excluded', () => {
    const { candidates, excluded } = moveDestinations([rule('00rFAKE1')], '00rFAKE1', CON);
    expect(candidates).toEqual([]);
    expect(excluded).toEqual({ 'has-group': 0, broken: 0, full: 0 });
  });

  it('counts a rule that already adds to the group, a Broken one and a full one', () => {
    const full = Array.from({ length: MAX_RULE_TARGETS }, (_, i) => `00gFAKEFULL${i}`);
    const rules = [
      rule('00rFAKE1', { groupIds: [CON] }),
      rule('00rFAKE2', { status: 'INVALID' }),
      rule('00rFAKE3', { groupIds: full }),
      rule('00rFAKE4', { status: 'INACTIVE' }),
    ];
    const { candidates, excluded } = moveDestinations(rules, '00rFAKE0', CON);
    expect(candidates.map((r) => r.id)).toEqual(['00rFAKE4']);
    expect(excluded).toEqual({ 'has-group': 1, broken: 1, full: 1 });
  });

  it('counts a rule that is Broken and already has the group once, as Broken', () => {
    const rules = [rule('00rFAKE1', { status: 'INVALID', groupIds: [CON] })];
    expect(moveDestinations(rules, '00rFAKE0', CON).excluded).toEqual({
      'has-group': 0,
      broken: 1,
      full: 0,
    });
  });
});
