/**
 * @module sidepanel/components/rules/builder/ruleBuilderIdentity.test
 * @description The builder header's identity descriptor: an existing rule is
 * described as the rule, a new one states only that it is new, and both say where
 * the draft lives.
 */
import { describe, it, expect } from 'vitest';
import { ruleBuilderIdentity } from './ruleBuilderIdentity';
import { ruleDraftKey } from './useRuleDrafts';
import type { FormattedRule } from '../../../../shared/types';

const rule: FormattedRule = {
  id: '0prFAKErule000000001',
  name: 'Engineering intake',
  status: 'INACTIVE',
  condition: "user.department == 'Engineering'",
  conditionExpression: "user.department == 'Engineering'",
  groupIds: ['00gFAKE0000000000001'],
  groupNames: ['Engineering'],
  userAttributes: [],
  created: '2024-01-01T00:00:00.000Z',
  lastUpdated: '2024-06-01T00:00:00.000Z',
};

describe('ruleBuilderIdentity', () => {
  it('describes an existing rule by its name, status and id, keyed apart from its detail rung', () => {
    const identity = ruleBuilderIdentity(rule, ruleDraftKey(rule.id));
    const facts = identity.rows.flat();

    expect(identity.name).toBe('Engineering intake');
    expect(identity.key).toBe(`builder:rule:${rule.id}`);
    expect(identity.key).not.toBe(rule.id);
    expect(facts).toContainEqual(expect.objectContaining({ kind: 'status', text: 'Inactive' }));
    expect(facts).toContainEqual(expect.objectContaining({ kind: 'id', value: rule.id }));
    expect(identity.link).toBeUndefined();
  });

  it('drops the saved rule’s timestamps for the draft fact', () => {
    const facts = ruleBuilderIdentity(rule, ruleDraftKey(rule.id)).rows.flat();

    expect(facts).not.toContainEqual(expect.objectContaining({ label: 'Updated' }));
    expect(facts).toContainEqual(
      expect.objectContaining({ label: 'Draft', text: 'Held in this panel only' }),
    );
  });

  it('names a new rule as new and states nothing it has no source for', () => {
    const identity = ruleBuilderIdentity(null, 'new:3');

    expect(identity.name).toBe('New rule');
    expect(identity.key).toBe('builder:new:3');
    expect(identity.rows.flat()).toEqual([
      expect.objectContaining({ label: 'Draft', text: 'Held in this panel only' }),
    ]);
  });
});
