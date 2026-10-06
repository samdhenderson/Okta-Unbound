/**
 * @module shared/rules/ruleEdit.test
 * @description Unit tests for the pure rule-edit and rule-create planners: every
 * step path per status and `activate`, every block reason, the `PUT` body's
 * byte-for-byte handling of the condition (people and passthrough fields kept,
 * expression replaced exactly or left as Okta holds it), and the create plan.
 */

import { describe, it, expect } from 'vitest';
import {
  MAX_RULE_NAME_LENGTH,
  MAX_RULE_TARGETS,
  OKTA_EXPRESSION_TYPE,
  planRuleCreate,
  planRuleEdit,
  type RuleCreatePlan,
  type RuleEditPlan,
  type RunnableRuleCreate,
  type RunnableRuleEdit,
} from './ruleEdit';
import { RULE_TARGET_FACTS } from './ruleTargetFacts';
import type { OktaGroupRule } from '../types';

const RAW_EXPRESSION = 'user.department=="Eng"';

/** A raw rule with fake identifiers, exclusions on both people lists. */
function rule(over: Partial<OktaGroupRule> = {}): OktaGroupRule {
  return {
    id: '0prFAKERULE1',
    name: 'Engineering',
    status: 'ACTIVE',
    type: 'group_rule',
    created: '',
    lastUpdated: '',
    conditions: {
      expression: { value: RAW_EXPRESSION, type: 'urn:okta:expression:1.0' },
      people: {
        users: { exclude: ['00uFAKEX'] },
        groups: { exclude: ['00gFAKEEXCL'] },
      },
    },
    actions: { assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE2'] } },
    ...over,
  };
}

/** Narrow an edit plan to its runnable shape, failing the test if it was blocked. */
function runnable(plan: RuleEditPlan): RunnableRuleEdit {
  if (plan.blocked !== null) throw new Error(`expected a runnable plan, got ${plan.blocked}`);
  return plan;
}

/** Narrow a create plan to its runnable shape, failing the test if it was blocked. */
function creatable(plan: RuleCreatePlan): RunnableRuleCreate {
  if (plan.blocked !== null) throw new Error(`expected a runnable plan, got ${plan.blocked}`);
  return plan;
}

/** `n` distinct fake group ids. */
const ids = (n: number) => Array.from({ length: n }, (_, i) => `00gFAKE${i}`);

const NEXT_EXPRESSION = 'user.department == "Engineering"  AND user.title != "Intern"';

describe('planRuleEdit — steps and cost', () => {
  it('pauses, saves and resumes an active rule: a re-read plus three writes', () => {
    const plan = runnable(planRuleEdit({ raw: rule(), next: { expression: NEXT_EXPRESSION } }));
    expect(plan.steps).toEqual(['pause', 'save', 'resume']);
    expect(plan.cost).toEqual({ requests: 4, writes: 3 });
  });

  it('pauses, saves and resumes an active rule whether or not activate is asked', () => {
    const plan = runnable(
      planRuleEdit({ raw: rule(), next: { expression: NEXT_EXPRESSION }, activate: true }),
    );
    expect(plan.steps).toEqual(['pause', 'save', 'resume']);
  });

  it('saves then turns on an inactive rule when activate is asked', () => {
    const plan = runnable(
      planRuleEdit({
        raw: rule({ status: 'INACTIVE' }),
        next: { expression: NEXT_EXPRESSION },
        activate: true,
      }),
    );
    expect(plan.steps).toEqual(['save', 'resume']);
    expect(plan.cost).toEqual({ requests: 3, writes: 2 });
  });

  it('only saves an inactive rule when activate is not asked', () => {
    for (const activate of [undefined, false]) {
      const plan = runnable(
        planRuleEdit({
          raw: rule({ status: 'INACTIVE' }),
          next: { expression: NEXT_EXPRESSION },
          activate,
        }),
      );
      expect(plan.steps).toEqual(['save']);
      expect(plan.cost).toEqual({ requests: 2, writes: 1 });
    }
  });
});

describe('planRuleEdit — block reasons', () => {
  it('blocks a Broken (INVALID) rule before anything else', () => {
    expect(
      planRuleEdit({
        raw: rule({ status: 'INVALID' }),
        next: { name: '', groupIds: [], expression: '' },
      }),
    ).toEqual({ blocked: 'broken' });
  });

  it('blocks a Broken rule even when the edit would fix its condition', () => {
    expect(
      planRuleEdit({ raw: rule({ status: 'INVALID' }), next: { expression: NEXT_EXPRESSION } }),
    ).toEqual({ blocked: 'broken' });
  });

  it('blocks a blank name', () => {
    expect(planRuleEdit({ raw: rule(), next: { name: '   ' } })).toEqual({
      blocked: 'name-empty',
    });
  });

  it('blocks a name over 50 characters, measured after trimming', () => {
    expect(
      planRuleEdit({ raw: rule(), next: { name: 'x'.repeat(MAX_RULE_NAME_LENGTH + 1) } }),
    ).toEqual({ blocked: 'name-too-long' });
    expect(
      planRuleEdit({ raw: rule(), next: { name: `  ${'x'.repeat(MAX_RULE_NAME_LENGTH)}  ` } })
        .blocked,
    ).toBeNull();
  });

  it("blocks another loaded rule's name, case-insensitively", () => {
    expect(
      planRuleEdit({ raw: rule(), next: { name: 'contractors' }, takenNames: ['Contractors'] }),
    ).toEqual({ blocked: 'name-taken' });
  });

  it('does not check for a collision while names are not unique in Okta', () => {
    expect(
      planRuleEdit({
        raw: rule(),
        next: { name: 'Contractors' },
        takenNames: ['Contractors'],
        facts: { ...RULE_TARGET_FACTS, namesAreUnique: false },
      }).blocked,
    ).toBeNull();
  });

  it('blocks an edit that leaves no target groups', () => {
    expect(planRuleEdit({ raw: rule(), next: { groupIds: [] } })).toEqual({ blocked: 'zero' });
  });

  it('blocks an edit of a rule that has no targets and is given none', () => {
    expect(
      planRuleEdit({ raw: rule({ actions: {} }), next: { expression: NEXT_EXPRESSION } }),
    ).toEqual({ blocked: 'zero' });
  });

  it('blocks an edit past the 100-target cap, and allows exactly 100', () => {
    expect(planRuleEdit({ raw: rule(), next: { groupIds: ids(MAX_RULE_TARGETS + 1) } })).toEqual({
      blocked: 'over-limit',
    });
    expect(
      planRuleEdit({ raw: rule(), next: { groupIds: ids(MAX_RULE_TARGETS) } }).blocked,
    ).toBeNull();
  });

  it('blocks an empty or whitespace-only condition', () => {
    for (const expression of ['', '   ', '\n\t']) {
      expect(planRuleEdit({ raw: rule(), next: { expression } })).toEqual({
        blocked: 'expression-empty',
      });
    }
  });

  it('blocks a condition the parser rejects', () => {
    expect(planRuleEdit({ raw: rule(), next: { expression: 'user.department ==' } })).toEqual({
      blocked: 'expression-unparseable',
    });
    expect(planRuleEdit({ raw: rule(), next: { expression: 'user.a = "x"' } })).toEqual({
      blocked: 'expression-unparseable',
    });
  });

  it('blocks a condition past the parser length bound as unparseable', () => {
    const long = `user.a == "${'x'.repeat(5000)}"`;
    expect(planRuleEdit({ raw: rule(), next: { expression: long } })).toEqual({
      blocked: 'expression-unparseable',
    });
  });

  it('does not block a condition that parses but the evaluator cannot evaluate', () => {
    const plan = planRuleEdit({
      raw: rule(),
      next: { expression: 'user.getInternalProperty("status") == "ACTIVE"' },
    });
    expect(plan.blocked).toBeNull();
  });

  it('does not re-check an unchanged condition, even one the parser rejects', () => {
    const raw = rule({
      conditions: { expression: { value: 'user.a = "x"', type: 'urn:okta:expression:1.0' } },
    });
    const plan = runnable(
      planRuleEdit({ raw, next: { name: 'Renamed', expression: 'user.a = "x"' } }),
    );
    expect(plan.expressionChanged).toBe(false);
  });

  it('checks the name, then the targets, then the condition', () => {
    expect(planRuleEdit({ raw: rule(), next: { name: '', groupIds: [], expression: '' } })).toEqual(
      { blocked: 'name-empty' },
    );
    expect(planRuleEdit({ raw: rule(), next: { groupIds: [], expression: '' } })).toEqual({
      blocked: 'zero',
    });
  });

  it('blocks an edit that changes nothing', () => {
    expect(planRuleEdit({ raw: rule(), next: {} })).toEqual({ blocked: 'unchanged' });
    expect(
      planRuleEdit({
        raw: rule(),
        next: {
          name: 'Engineering',
          groupIds: ['00gFAKE2', '00gFAKE1'],
          expression: RAW_EXPRESSION,
        },
      }),
    ).toEqual({ blocked: 'unchanged' });
  });

  it('treats an inactive rule asked to activate, with nothing else changed, as unchanged', () => {
    expect(planRuleEdit({ raw: rule({ status: 'INACTIVE' }), next: {}, activate: true })).toEqual({
      blocked: 'unchanged',
    });
  });

  it('treats a whitespace-only change to the condition as a change', () => {
    const plan = runnable(
      planRuleEdit({ raw: rule(), next: { expression: `${RAW_EXPRESSION} ` } }),
    );
    expect(plan.expressionChanged).toBe(true);
  });
});

describe('planRuleEdit — the PUT body', () => {
  it('replaces the expression exactly, keeping people and every passthrough field', () => {
    const raw = rule();
    const conditions = {
      ...raw.conditions,
      futureField: { kept: ['as', 'is'] },
    } as OktaGroupRule['conditions'];
    const plan = runnable(
      planRuleEdit({ raw: { ...raw, conditions }, next: { expression: NEXT_EXPRESSION } }),
    );
    expect(plan.body).toEqual({
      type: 'group_rule',
      name: 'Engineering',
      conditions: {
        people: {
          users: { exclude: ['00uFAKEX'] },
          groups: { exclude: ['00gFAKEEXCL'] },
        },
        futureField: { kept: ['as', 'is'] },
        expression: { type: OKTA_EXPRESSION_TYPE, value: NEXT_EXPRESSION },
      },
      actions: { assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE2'] } },
    });
    expect(plan.body.conditions?.people).toBe(raw.conditions?.people);
    expect(plan.body.conditions?.expression?.value).toBe(NEXT_EXPRESSION);
    expect(plan.expression).toBe(NEXT_EXPRESSION);
    expect(plan.expressionChanged).toBe(true);
  });

  it('sends the expression without trimming or normalising it', () => {
    const spaced = '  user.a  ==  "x"\n';
    const plan = runnable(planRuleEdit({ raw: rule(), next: { expression: spaced } }));
    expect(plan.body.conditions?.expression?.value).toBe(spaced);
  });

  it('adds an expression to a rule that had none, keeping its people', () => {
    const raw = rule({ conditions: { people: { users: { exclude: ['00uFAKEX'] } } } });
    const plan = runnable(planRuleEdit({ raw, next: { expression: NEXT_EXPRESSION } }));
    expect(plan.body.conditions).toEqual({
      people: { users: { exclude: ['00uFAKEX'] } },
      expression: { type: OKTA_EXPRESSION_TYPE, value: NEXT_EXPRESSION },
    });
  });

  it('sends the conditions Okta holds untouched when the expression is omitted', () => {
    const raw = rule();
    const plan = runnable(planRuleEdit({ raw, next: { groupIds: ['00gFAKE1'] } }));
    expect(plan.body.conditions).toBe(raw.conditions);
    expect(plan.expression).toBe(RAW_EXPRESSION);
    expect(plan.expressionChanged).toBe(false);
  });

  it('sends the conditions Okta holds untouched when the expression is unchanged', () => {
    const raw = rule();
    const plan = runnable(
      planRuleEdit({ raw, next: { name: 'Eng all', expression: RAW_EXPRESSION } }),
    );
    expect(plan.body.conditions).toBe(raw.conditions);
    expect(plan.expressionChanged).toBe(false);
  });

  it('reports a rule with no expression as absent, not empty', () => {
    const raw = rule({ conditions: { people: { users: { exclude: ['00uFAKEX'] } } } });
    const plan = runnable(planRuleEdit({ raw, next: { name: 'Eng all' } }));
    expect(plan.expression).toBeNull();
  });

  it('keeps the current targets when none are given, and replaces them when they are', () => {
    expect(
      runnable(planRuleEdit({ raw: rule(), next: { expression: NEXT_EXPRESSION } })).body.actions,
    ).toEqual({ assignUserToGroups: { groupIds: ['00gFAKE1', '00gFAKE2'] } });
    const plan = runnable(
      planRuleEdit({ raw: rule(), next: { groupIds: ['00gFAKE3', '00gFAKE3', '00gFAKE1'] } }),
    );
    expect(plan.body.actions).toEqual({
      assignUserToGroups: { groupIds: ['00gFAKE3', '00gFAKE1'] },
    });
    expect(plan.groupIds).toEqual(['00gFAKE3', '00gFAKE1']);
  });

  it('carries the trimmed new name on a rename', () => {
    const plan = runnable(planRuleEdit({ raw: rule(), next: { name: '  Eng all  ' } }));
    expect(plan.body.name).toBe('Eng all');
    expect(plan.name).toBe('Eng all');
    expect(plan.renamed).toBe(true);
  });

  it('defaults a missing rule type to group_rule', () => {
    const plan = runnable(
      planRuleEdit({ raw: rule({ type: '' }), next: { expression: NEXT_EXPRESSION } }),
    );
    expect(plan.body.type).toBe('group_rule');
  });
});

describe('planRuleCreate', () => {
  const base = { name: 'Contractors', groupIds: ['00gFAKE1'], expression: NEXT_EXPRESSION };

  it('creates a rule and leaves it off when activate is not asked', () => {
    for (const activate of [undefined, false]) {
      const plan = creatable(planRuleCreate({ ...base, activate }));
      expect(plan.steps).toEqual(['create']);
      expect(plan.cost).toEqual({ requests: 1, writes: 1 });
    }
  });

  it('creates then turns the rule on when activate is asked', () => {
    const plan = creatable(planRuleCreate({ ...base, activate: true }));
    expect(plan.steps).toEqual(['create', 'resume']);
    expect(plan.cost).toEqual({ requests: 2, writes: 2 });
  });

  it('builds the POST body: trimmed name, de-duplicated groups, the expression exactly', () => {
    const plan = creatable(
      planRuleCreate({
        name: '  Contractors  ',
        groupIds: ['00gFAKE2', '00gFAKE1', '00gFAKE2'],
        expression: ` ${NEXT_EXPRESSION}`,
      }),
    );
    expect(plan.body).toEqual({
      type: 'group_rule',
      name: 'Contractors',
      conditions: { expression: { type: OKTA_EXPRESSION_TYPE, value: ` ${NEXT_EXPRESSION}` } },
      actions: { assignUserToGroups: { groupIds: ['00gFAKE2', '00gFAKE1'] } },
    });
    expect(plan.name).toBe('Contractors');
    expect(plan.groupIds).toEqual(['00gFAKE2', '00gFAKE1']);
    expect(plan.expression).toBe(` ${NEXT_EXPRESSION}`);
  });

  it('blocks a blank, over-long, or taken name', () => {
    expect(planRuleCreate({ ...base, name: '  ' })).toEqual({ blocked: 'name-empty' });
    expect(planRuleCreate({ ...base, name: 'x'.repeat(MAX_RULE_NAME_LENGTH + 1) })).toEqual({
      blocked: 'name-too-long',
    });
    expect(
      planRuleCreate({ ...base, name: `  ${'x'.repeat(MAX_RULE_NAME_LENGTH)}  ` }).blocked,
    ).toBeNull();
    expect(planRuleCreate({ ...base, takenNames: [' contractors '] })).toEqual({
      blocked: 'name-taken',
    });
  });

  it('does not check for a collision while names are not unique in Okta', () => {
    expect(
      planRuleCreate({
        ...base,
        takenNames: ['Contractors'],
        facts: { ...RULE_TARGET_FACTS, namesAreUnique: false },
      }).blocked,
    ).toBeNull();
  });

  it('blocks no targets, and more than 100', () => {
    expect(planRuleCreate({ ...base, groupIds: [] })).toEqual({ blocked: 'zero' });
    expect(planRuleCreate({ ...base, groupIds: ids(MAX_RULE_TARGETS + 1) })).toEqual({
      blocked: 'over-limit',
    });
    expect(planRuleCreate({ ...base, groupIds: ids(MAX_RULE_TARGETS) }).blocked).toBeNull();
  });

  it('blocks an empty or unparseable condition, but not an unevaluable one', () => {
    expect(planRuleCreate({ ...base, expression: ' ' })).toEqual({ blocked: 'expression-empty' });
    expect(planRuleCreate({ ...base, expression: 'user.a ==' })).toEqual({
      blocked: 'expression-unparseable',
    });
    expect(
      planRuleCreate({ ...base, expression: 'user.getInternalProperty("status") == "ACTIVE"' })
        .blocked,
    ).toBeNull();
  });

  it('checks the name, then the targets, then the condition', () => {
    expect(planRuleCreate({ name: '', groupIds: [], expression: '' })).toEqual({
      blocked: 'name-empty',
    });
    expect(planRuleCreate({ ...base, groupIds: [], expression: '' })).toEqual({ blocked: 'zero' });
  });
});
