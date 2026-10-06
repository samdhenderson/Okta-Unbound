/**
 * @module shared/rules/builder/lint/orgRules.test
 * @description Pins the org-rules lints: one-hop cascades upstream (a group
 * this condition reads is another active rule's target, pointed at the id
 * literal) and downstream (a target this rule feeds is read by another active
 * rule), inactive rules and the rule itself excluded; and a duplicate
 * condition matched by parse tree, not text. Nothing is emitted without
 * `rules` (or, downstream, without the envelope).
 */

import { describe, expect, it } from 'vitest';
import type { FormattedRule } from '../../../types';
import { createDoc } from '../document';
import { lintCascadeDownstream, lintCascadeUpstream, lintDuplicateCondition } from './orgRules';

/** A fake formatted rule. */
function rule(
  id: string,
  groupIds: string[],
  conditionExpression: string,
  status: FormattedRule['status'] = 'ACTIVE',
): FormattedRule {
  return {
    id,
    name: `Rule ${id}`,
    status,
    condition: conditionExpression,
    conditionExpression,
    groupIds,
    userAttributes: [],
    created: '2026-01-01T00:00:00.000Z',
    lastUpdated: '2026-01-01T00:00:00.000Z',
  };
}

const G1 = '00gFAKE0000000000001';
const G2 = '00gFAKE0000000000002';
const G3 = '00gFAKE0000000000003';

const rules: FormattedRule[] = [
  rule('0prFAKE1', [G1], 'user.department == "Engineering"'),
  rule('0prFAKE2', [G1, G2], 'user.title == "Lead"'),
  rule('0prFAKE3', [G2], 'user.title == "Off"', 'INACTIVE'),
  rule('0prFAKE4', [G3], `isMemberOfGroup("${G2}")`),
  rule('0prFAKE5', [G3], `isMemberOfAnyGroup("${G2}")`, 'INACTIVE'),
  rule('0prSELF', [G2], `isMemberOfGroup("${G2}")`),
];

describe('lintCascadeUpstream', () => {
  it('emits nothing without rules', () => {
    expect(lintCascadeUpstream(createDoc(`isMemberOfGroup("${G1}")`), {})).toEqual([]);
  });

  it('names the active rules feeding each referenced group, at its literal', () => {
    const source = `user.a == "x" and isMemberOfAnyGroup("${G1}", "${G3}")`;
    const findings = lintCascadeUpstream(createDoc(source), { rules });
    expect(findings).toEqual([
      {
        code: 'cascade-upstream',
        severity: 'info',
        span: [37, 59],
        data: { groupId: G1, ruleIds: ['0prFAKE1', '0prFAKE2'] },
      },
      {
        code: 'cascade-upstream',
        severity: 'info',
        span: [61, 83],
        data: { groupId: G3, ruleIds: ['0prFAKE4'] },
      },
    ]);
  });

  it('skips inactive rules and the rule being edited', () => {
    const findings = lintCascadeUpstream(createDoc(`isMemberOfGroup("${G2}")`), {
      rules,
      ruleId: '0prSELF',
    });
    expect(findings).toEqual([
      expect.objectContaining({ data: { groupId: G2, ruleIds: ['0prFAKE2'] } }),
    ]);
  });

  it('ignores name-based references', () => {
    expect(lintCascadeUpstream(createDoc('isMemberOfGroupName("Eng")'), { rules })).toEqual([]);
  });
});

describe('lintCascadeDownstream', () => {
  it('emits nothing without rules or an envelope', () => {
    expect(lintCascadeDownstream({ rules })).toEqual([]);
    expect(lintCascadeDownstream({ envelope: { name: 'x', groupIds: [G2] } })).toEqual([]);
  });

  it('names the active rules reading each target, once per target', () => {
    const findings = lintCascadeDownstream({
      rules,
      ruleId: '0prSELF',
      envelope: { name: 'x', groupIds: [G2, G1, G2] },
    });
    expect(findings).toEqual([
      {
        code: 'cascade-downstream',
        severity: 'info',
        span: null,
        data: { groupId: G2, ruleIds: ['0prFAKE4'] },
      },
    ]);
  });
});

describe('lintDuplicateCondition', () => {
  it('emits nothing without rules', () => {
    expect(lintDuplicateCondition(createDoc('user.department == "Engineering"'), {})).toEqual([]);
  });

  it('matches by parse tree, so spacing does not separate two conditions', () => {
    const findings = lintDuplicateCondition(createDoc('  user.department=="Engineering" '), {
      rules,
    });
    expect(findings).toEqual([
      {
        code: 'duplicate-condition',
        severity: 'warning',
        span: null,
        data: { ruleIds: ['0prFAKE1'] },
      },
    ]);
  });

  it('includes inactive rules and excludes the rule being edited', () => {
    expect(lintDuplicateCondition(createDoc('user.title == "Off"'), { rules })).toEqual([
      expect.objectContaining({ data: { ruleIds: ['0prFAKE3'] } }),
    ]);
    expect(
      lintDuplicateCondition(createDoc(`isMemberOfGroup("${G2}")`), { rules, ruleId: '0prSELF' }),
    ).toEqual([expect.objectContaining({ data: { ruleIds: ['0prFAKE4'] } })]);
  });

  it('keeps case: a different literal case is a different condition', () => {
    expect(
      lintDuplicateCondition(createDoc('user.department == "engineering"'), { rules }),
    ).toEqual([]);
  });
});
