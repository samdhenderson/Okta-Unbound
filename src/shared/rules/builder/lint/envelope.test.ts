/**
 * @module shared/rules/builder/lint/envelope.test
 * @description Pins the envelope lints: a blank name, a name over 50
 * characters (trimmed first, as the planner trims), a name another rule holds
 * ignoring case (never the rule itself, and only with `rules`), and target
 * counts of zero or over 100 counted as a set. Nothing without an envelope.
 */

import { describe, expect, it } from 'vitest';
import type { FormattedRule } from '../../../types';
import { MAX_RULE_NAME_LENGTH, MAX_RULE_TARGETS } from '../../ruleTargets';
import { lintEnvelope } from './envelope';

const G1 = '00gFAKE0000000000001';

/** A fake formatted rule. */
function rule(id: string, name: string): FormattedRule {
  return {
    id,
    name,
    status: 'ACTIVE',
    condition: 'user.a == "x"',
    conditionExpression: 'user.a == "x"',
    groupIds: [G1],
    userAttributes: [],
    created: '2026-01-01T00:00:00.000Z',
    lastUpdated: '2026-01-01T00:00:00.000Z',
  };
}

const rules = [rule('0prFAKE1', 'Engineering feed'), rule('0prSELF', 'My rule')];

describe('lintEnvelope', () => {
  it('emits nothing without an envelope', () => {
    expect(lintEnvelope({ rules })).toEqual([]);
  });

  it('passes a good envelope', () => {
    expect(
      lintEnvelope({ rules, ruleId: '0prSELF', envelope: { name: 'My rule', groupIds: [G1] } }),
    ).toEqual([]);
  });

  it('reports a blank name and no targets', () => {
    expect(lintEnvelope({ envelope: { name: '   ', groupIds: [] } })).toEqual([
      { code: 'name-empty', severity: 'danger', span: null },
      { code: 'targets-none', severity: 'danger', span: null },
    ]);
  });

  it('measures the name trimmed', () => {
    const exact = 'x'.repeat(MAX_RULE_NAME_LENGTH);
    expect(lintEnvelope({ envelope: { name: `  ${exact}  `, groupIds: [G1] } })).toEqual([]);
    expect(lintEnvelope({ envelope: { name: `${exact}y`, groupIds: [G1] } })).toEqual([
      {
        code: 'name-too-long',
        severity: 'danger',
        span: null,
        data: { length: MAX_RULE_NAME_LENGTH + 1, limit: MAX_RULE_NAME_LENGTH },
      },
    ]);
  });

  it('reports a name another rule holds, ignoring case, only with rules', () => {
    const envelope = { name: ' engineering FEED ', groupIds: [G1] };
    expect(lintEnvelope({ envelope })).toEqual([]);
    expect(lintEnvelope({ envelope, rules })).toEqual([
      { code: 'name-taken', severity: 'danger', span: null, data: { ruleIds: ['0prFAKE1'] } },
    ]);
    expect(lintEnvelope({ envelope, rules, ruleId: '0prFAKE1' })).toEqual([]);
  });

  it('counts targets as a set against the limit', () => {
    const ids = Array.from(
      { length: MAX_RULE_TARGETS },
      (_, i) => `00gFAKE${String(i).padStart(13, '0')}`,
    );
    expect(lintEnvelope({ envelope: { name: 'x', groupIds: [...ids, ids[0]] } })).toEqual([]);
    expect(
      lintEnvelope({ envelope: { name: 'x', groupIds: [...ids, '00gFAKEextra000000'] } }),
    ).toEqual([
      {
        code: 'targets-over-limit',
        severity: 'danger',
        span: null,
        data: { count: MAX_RULE_TARGETS + 1, limit: MAX_RULE_TARGETS },
      },
    ]);
  });
});
