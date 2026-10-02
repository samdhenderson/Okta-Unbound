/**
 * @module shared/rules/ruleTargets.test
 * @description Unit tests for the pure target-edit planner: every block reason,
 * the step plan per rule status, the cost, and the `PUT` body with and without a
 * rename.
 */

import { describe, it, expect } from 'vitest';
import {
  MAX_RULE_NAME_LENGTH,
  MAX_RULE_TARGETS,
  diffGroupIds,
  planTargetEdit,
  renameBlock,
  sameGroupSet,
  type RunnableTargetEdit,
  type TargetEditPlan,
} from './ruleTargets';
import { RULE_TARGET_FACTS } from './ruleTargetFacts';
import type { OktaGroupRule } from '../types';

/** A raw rule with fake identifiers. */
function rule(over: Partial<OktaGroupRule> = {}): OktaGroupRule {
  return {
    id: '0prFAKERULE1',
    name: 'Engineering',
    status: 'ACTIVE',
    type: 'group_rule',
    created: '',
    lastUpdated: '',
    conditions: {
      expression: { value: 'user.department=="Eng"', type: 'urn:okta:expression:1.0' },
      people: { users: { exclude: ['00uFAKEX'] } },
    },
    actions: { assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE2'] } },
    ...over,
  };
}

/** Narrow a plan to its runnable shape, failing the test if it was blocked. */
function runnable(plan: TargetEditPlan): RunnableTargetEdit {
  if (plan.blocked !== null) throw new Error(`expected a runnable plan, got ${plan.blocked}`);
  return plan;
}

/** `n` distinct fake group ids. */
const ids = (n: number) => Array.from({ length: n }, (_, i) => `00gFAKE${i}`);

describe('limits', () => {
  /*
    Facts about Okta's API, so the numbers themselves are pinned. This is the
    single declaration of the name cap — the create-a-rule draft imports it
    (`D-090`).
  */
  it("is Okta's 50-character group-rule name cap", () => {
    expect(MAX_RULE_NAME_LENGTH).toBe(50);
  });

  it("is Okta's 100-target cap", () => {
    expect(MAX_RULE_TARGETS).toBe(100);
  });
});

describe('planTargetEdit — block reasons', () => {
  it('blocks a Broken (INVALID) rule before anything else', () => {
    expect(
      planTargetEdit({ raw: rule({ status: 'INVALID' }), nextGroupIds: [], nextName: '' }),
    ).toEqual({ blocked: 'broken' });
  });

  it('blocks an edit that leaves no target groups', () => {
    expect(planTargetEdit({ raw: rule(), nextGroupIds: [] })).toEqual({ blocked: 'zero' });
  });

  it('blocks an edit past the 100-target cap, and allows exactly 100', () => {
    expect(planTargetEdit({ raw: rule(), nextGroupIds: ids(MAX_RULE_TARGETS + 1) })).toEqual({
      blocked: 'over-limit',
    });
    expect(planTargetEdit({ raw: rule(), nextGroupIds: ids(MAX_RULE_TARGETS) }).blocked).toBeNull();
  });

  it('counts the cap after dropping repeats', () => {
    const repeated = [...ids(MAX_RULE_TARGETS), ...ids(MAX_RULE_TARGETS)];
    expect(planTargetEdit({ raw: rule(), nextGroupIds: repeated }).blocked).toBeNull();
  });

  it('blocks an edit that matches what Okta has, ignoring order', () => {
    expect(planTargetEdit({ raw: rule(), nextGroupIds: ['00gFAKE2', '00gFAKE1'] })).toEqual({
      blocked: 'unchanged',
    });
  });

  it('blocks a blank name', () => {
    expect(
      planTargetEdit({ raw: rule(), nextGroupIds: ['00gFAKE1', '00gFAKE3'], nextName: '   ' }),
    ).toEqual({ blocked: 'name-empty' });
  });

  it('blocks a name over 50 characters, measured after trimming', () => {
    expect(
      planTargetEdit({
        raw: rule(),
        nextGroupIds: ['00gFAKE1'],
        nextName: 'x'.repeat(MAX_RULE_NAME_LENGTH + 1),
      }),
    ).toEqual({ blocked: 'name-too-long' });
    expect(
      planTargetEdit({
        raw: rule(),
        nextGroupIds: ['00gFAKE1'],
        nextName: `  ${'x'.repeat(MAX_RULE_NAME_LENGTH)}  `,
      }).blocked,
    ).toBeNull();
  });

  it("blocks another loaded rule's name, case-insensitively", () => {
    expect(
      planTargetEdit({
        raw: rule(),
        nextGroupIds: ['00gFAKE1'],
        nextName: 'contractors',
        takenNames: ['Contractors'],
      }),
    ).toEqual({ blocked: 'name-taken' });
  });

  it('lets a rule be renamed to a case variant of its own name', () => {
    expect(
      planTargetEdit({
        raw: rule(),
        nextGroupIds: ['00gFAKE1', '00gFAKE2'],
        nextName: 'ENGINEERING',
        takenNames: ['Contractors'],
      }).blocked,
    ).toBeNull();
  });

  it('does not check for a collision while names are not unique in Okta', () => {
    expect(
      planTargetEdit({
        raw: rule(),
        nextGroupIds: ['00gFAKE1'],
        nextName: 'Contractors',
        takenNames: ['Contractors'],
        facts: { ...RULE_TARGET_FACTS, namesAreUnique: false },
      }).blocked,
    ).toBeNull();
  });

  it('checks the name before the groups', () => {
    expect(planTargetEdit({ raw: rule(), nextGroupIds: [], nextName: '' })).toEqual({
      blocked: 'name-empty',
    });
  });

  it('treats a rename alone as a change', () => {
    const plan = runnable(
      planTargetEdit({ raw: rule(), nextGroupIds: ['00gFAKE1', '00gFAKE2'], nextName: 'Eng all' }),
    );
    expect(plan.renamed).toBe(true);
  });
});

describe('planTargetEdit — steps and cost', () => {
  it('pauses, saves and resumes an active rule: a re-read plus three writes', () => {
    const plan = runnable(planTargetEdit({ raw: rule(), nextGroupIds: ['00gFAKE1'] }));
    expect(plan.steps).toEqual(['pause', 'save', 'resume']);
    expect(plan.cost).toEqual({ requests: 4, writes: 3 });
  });

  it('only saves an inactive rule — it neither pauses nor turns it on', () => {
    const plan = runnable(
      planTargetEdit({ raw: rule({ status: 'INACTIVE' }), nextGroupIds: ['00gFAKE1'] }),
    );
    expect(plan.steps).toEqual(['save']);
    expect(plan.cost).toEqual({ requests: 2, writes: 1 });
  });
});

describe('planTargetEdit — the PUT body', () => {
  it('carries the whole rule from the fresh read, with the groups replaced', () => {
    const raw = rule();
    const plan = runnable(
      planTargetEdit({ raw, nextGroupIds: ['00gFAKE1', '00gFAKE3', '00gFAKE1'] }),
    );
    expect(plan.body).toEqual({
      type: 'group_rule',
      name: 'Engineering',
      conditions: raw.conditions,
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE3'] } },
    });
    expect(plan.groupIds).toEqual(['00gFAKE1', '00gFAKE3']);
    expect(plan.renamed).toBe(false);
  });

  it('carries the trimmed new name on a rename', () => {
    const plan = runnable(
      planTargetEdit({ raw: rule(), nextGroupIds: ['00gFAKE1'], nextName: '  Eng all  ' }),
    );
    expect(plan.body.name).toBe('Eng all');
    expect(plan.name).toBe('Eng all');
    expect(plan.renamed).toBe(true);
  });

  it('defaults a missing rule type to group_rule', () => {
    const plan = runnable(planTargetEdit({ raw: rule({ type: '' }), nextGroupIds: ['00gFAKE1'] }));
    expect(plan.body.type).toBe('group_rule');
  });
});

describe('sameGroupSet / diffGroupIds', () => {
  it('compares as sets', () => {
    expect(sameGroupSet(['a', 'b'], ['b', 'a', 'a'])).toBe(true);
    expect(sameGroupSet(['a'], ['a', 'b'])).toBe(false);
  });

  it('names what the next list adds and removes', () => {
    expect(diffGroupIds(['a', 'b'], ['b', 'c'])).toEqual({ added: ['c'], removed: ['a'] });
  });
});

describe('renameBlock', () => {
  it('passes an unchanged name, and a case variant of its own name', () => {
    expect(renameBlock('Engineering', 'Engineering', ['Sales'])).toBeNull();
    expect(renameBlock('ENGINEERING', 'Engineering', ['Sales'])).toBeNull();
  });

  it('names each block a rename can hit', () => {
    expect(renameBlock('', 'Engineering')).toBe('name-empty');
    expect(renameBlock('x'.repeat(MAX_RULE_NAME_LENGTH + 1), 'Engineering')).toBe('name-too-long');
    expect(renameBlock('sales', 'Engineering', ['Sales'])).toBe('name-taken');
  });

  it('checks no collision when Okta does not enforce unique names, or none were given', () => {
    const facts = { ...RULE_TARGET_FACTS, namesAreUnique: false };
    expect(renameBlock('Sales', 'Engineering', ['Sales'], facts)).toBeNull();
    expect(renameBlock('Sales', 'Engineering')).toBeNull();
  });
});
