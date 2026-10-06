/**
 * The builder's save gate and the entry labels it drives: Save and Create are offered
 * only when every precondition holds, the persistent reason wins the one notice, and
 * no label promises a save the gate would not offer.
 */
import { describe, it, expect } from 'vitest';
import {
  builderEntryLabel,
  builderSaveGate,
  conditionEntryLabel,
  newRuleEntry,
  type BuilderSaveGateInput,
} from './ruleBuilderSave';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../../../shared/rules/ruleConditionFacts';

const withPut = (value: boolean): RuleConditionFacts => ({
  ...RULE_CONDITION_FACTS,
  putAcceptsExpressionChange: {
    ...RULE_CONDITION_FACTS.putAcceptsExpressionChange,
    state: { status: 'verified', value, verifiedOn: '2026-10-01' },
  },
});

const existing = (over: Partial<BuilderSaveGateInput> = {}): BuilderSaveGateInput => ({
  rule: { status: 'ACTIVE' },
  parseState: 'valid',
  changed: true,
  connected: true,
  facts: withPut(true),
  ...over,
});

describe('builderSaveGate — an existing rule', () => {
  it('offers Save for a changed, parsing condition once the PUT is verified', () => {
    expect(builderSaveGate(existing())).toEqual({ offered: true, activate: false });
  });

  it('offers Save & activate only for an inactive rule', () => {
    expect(builderSaveGate(existing({ rule: { status: 'INACTIVE' } }))).toEqual({
      offered: true,
      activate: true,
    });
  });

  it.each([
    ['not-connected', { connected: false }],
    ['broken', { rule: { status: 'INVALID' as const } }],
    ['put-unverified', { facts: RULE_CONDITION_FACTS }],
    ['put-refused', { facts: withPut(false) }],
    ['empty', { parseState: 'empty' as const }],
    ['unparseable', { parseState: 'invalid' as const }],
    ['unchanged', { changed: false }],
    ['admin-target', { adminTargets: ['00gFAKE1'] }],
  ])('withholds as %s', (reason, over) => {
    expect(builderSaveGate(existing(over))).toEqual({ offered: false, reason });
  });

  it('offers Save for a name or target change while the condition PUT is unverified', () => {
    expect(
      builderSaveGate(existing({ facts: RULE_CONDITION_FACTS, expressionChanged: false })),
    ).toEqual({ offered: true, activate: false });
  });

  it('names the unverified PUT before the parse state', () => {
    expect(
      builderSaveGate(existing({ facts: RULE_CONDITION_FACTS, parseState: 'invalid' })),
    ).toEqual({ offered: false, reason: 'put-unverified' });
  });
});

describe('builderSaveGate — a new rule', () => {
  const fresh = (over: Partial<BuilderSaveGateInput> = {}): BuilderSaveGateInput => ({
    rule: null,
    parseState: 'valid',
    changed: true,
    connected: true,
    envelope: { name: 'Sales', groupIds: ['00gFAKE1'] },
    ...over,
  });

  it('offers Create and Create & activate whatever the PUT fact says', () => {
    expect(builderSaveGate(fresh({ facts: RULE_CONDITION_FACTS }))).toEqual({
      offered: true,
      activate: true,
    });
  });

  it.each([
    ['needs-name-and-targets', undefined],
    ['needs-name', { groupIds: ['00gFAKE1'] }],
    ['needs-targets', { name: 'Sales', groupIds: [] }],
    ['needs-name', { name: '   ', groupIds: ['00gFAKE1'] }],
  ])('withholds as %s', (reason, envelope) => {
    expect(builderSaveGate(fresh({ envelope }))).toEqual({ offered: false, reason });
  });

  it('withholds a draft adding a group the preflight found holding admin roles', () => {
    expect(builderSaveGate(fresh({ adminTargets: ['00gFAKE1'] }))).toEqual({
      offered: false,
      reason: 'admin-target',
    });
  });

  it('withholds unparseable text', () => {
    expect(builderSaveGate(fresh({ parseState: 'invalid' }))).toEqual({
      offered: false,
      reason: 'unparseable',
    });
  });
});

describe('entry labels', () => {
  it('promise an edit only where a changed condition can be saved', () => {
    expect(conditionEntryLabel('ACTIVE', RULE_CONDITION_FACTS)).toBe('Draft condition');
    expect(conditionEntryLabel('ACTIVE', withPut(true))).toBe('Edit condition');
    expect(conditionEntryLabel('INVALID', withPut(true))).toBe('Draft condition');
    expect(conditionEntryLabel('INACTIVE', withPut(false))).toBe('Draft condition');
  });

  it('offer a new rule outright now that the builder sets name and targets', () => {
    expect(newRuleEntry().label).toBe('New rule');
    expect(builderEntryLabel(null, [])).toBe('New rule');
  });

  it('read a rule missing from the list as unsaveable', () => {
    expect(builderEntryLabel('r9', [{ id: 'r1', status: 'ACTIVE' }], withPut(true))).toBe(
      'Draft condition',
    );
    expect(builderEntryLabel('r1', [{ id: 'r1', status: 'ACTIVE' }], withPut(true))).toBe(
      'Edit condition',
    );
  });
});
