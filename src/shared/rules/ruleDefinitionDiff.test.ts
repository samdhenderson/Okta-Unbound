import { describe, expect, it } from 'vitest';
import { diffRuleDefinition } from './ruleDefinitionDiff';
import type { RuleDefinitionState } from '../undoTypes';

const base: RuleDefinitionState = {
  name: 'Engineers by department',
  groupIds: ['00gFAKE0000000000001', '00gFAKE0000000000002'],
  expression: 'user.department=="Engineering"',
};

describe('diffRuleDefinition', () => {
  it('reports nothing changed for identical definitions', () => {
    expect(diffRuleDefinition(base, { ...base })).toEqual({
      renamed: false,
      addedGroupIds: [],
      removedGroupIds: [],
      expressionChanged: false,
    });
  });

  it('ignores target group order', () => {
    const reordered = { ...base, groupIds: [...base.groupIds].reverse() };
    const diff = diffRuleDefinition(base, reordered);
    expect(diff.addedGroupIds).toEqual([]);
    expect(diff.removedGroupIds).toEqual([]);
  });

  it('names the groups added and removed', () => {
    const diff = diffRuleDefinition(base, {
      ...base,
      groupIds: ['00gFAKE0000000000002', '00gFAKE0000000000003'],
    });
    expect(diff.addedGroupIds).toEqual(['00gFAKE0000000000003']);
    expect(diff.removedGroupIds).toEqual(['00gFAKE0000000000001']);
  });

  it('flags a rename', () => {
    expect(diffRuleDefinition(base, { ...base, name: 'Engineering' }).renamed).toBe(true);
  });

  it('treats a whitespace-only expression change as a change', () => {
    const diff = diffRuleDefinition(base, {
      ...base,
      expression: 'user.department == "Engineering"',
    });
    expect(diff.expressionChanged).toBe(true);
  });
});
