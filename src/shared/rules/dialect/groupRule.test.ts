import { describe, expect, expectTypeOf, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GROUP_MEMBERSHIP_FUNCTIONS, SUPPORTED_FUNCTIONS } from '../../ruleEvaluator';
import { MAX_EXPRESSION_LENGTH } from '../ruleParser';
import { MAX_RULE_NAME_LENGTH, MAX_RULE_TARGETS } from '../ruleTargets';
import {
  evaluabilityOf,
  functionRoleOf,
  GROUP_RULE_DIALECT,
  isEvaluable,
  OPERATOR_IDS,
  type DialectFunction,
  type OperatorId,
} from './groupRule';

const entries = Object.entries(GROUP_RULE_DIALECT.functions) as [string, DialectFunction][];
const namesWithRole = (role: DialectFunction['role']): string[] =>
  entries.filter(([, fn]) => fn.role === role).map(([name]) => name);

/**
 * The backtick-quoted names in `docs/claims.md`'s permanent-refusal paragraph,
 * minus the evaluator-supported function it cites as precedent
 * (`isMemberOfGroupNameRegex`).
 */
function claimsRefusalList(): string[] {
  const claims = readFileSync(resolve(__dirname, '../../../../docs/claims.md'), 'utf8');
  const start = claims.indexOf('What remains permanently withheld');
  expect(start).toBeGreaterThan(-1);
  const paragraph = claims.slice(start, claims.indexOf('\n\n', start));
  const names = [...paragraph.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  return names.filter((name) => !GROUP_MEMBERSHIP_FUNCTIONS.has(name));
}

describe('GROUP_RULE_DIALECT functions', () => {
  it('models only functions the evaluator supports as transforms and tests', () => {
    const modelled = [...namesWithRole('transform'), ...namesWithRole('test')];
    expect(modelled.filter((name) => !isEvaluable(name))).toEqual([]);
  });

  it('lists every "other" function as evaluator-supported', () => {
    expect(namesWithRole('other').filter((name) => !isEvaluable(name))).toEqual([]);
  });

  it('gives every evaluator-supported function a role', () => {
    const known = [...SUPPORTED_FUNCTIONS.keys(), ...GROUP_MEMBERSHIP_FUNCTIONS];
    expect(known.filter((name) => functionRoleOf(name) === undefined)).toEqual([]);
  });

  it('declares each transform with the arity the evaluator enforces', () => {
    for (const [name, fn] of entries) {
      if (fn.role !== 'transform') continue;
      expect({ name, arity: SUPPORTED_FUNCTIONS.get(name)?.arity }).toEqual({
        name,
        arity: fn.arity,
      });
      expect({ name, takesArg: fn.takesArg }).toEqual({ name, takesArg: fn.arity === 2 });
    }
  });

  it('refuses exactly the permanent-refusal list in docs/claims.md', () => {
    expect(namesWithRole('refused').sort()).toEqual(claimsRefusalList().sort());
  });

  it('refuses no function the evaluator supports', () => {
    const supported = [...SUPPORTED_FUNCTIONS.keys(), ...GROUP_MEMBERSHIP_FUNCTIONS];
    expect(supported.filter((name) => functionRoleOf(name)?.role === 'refused')).toEqual([]);
    expect(namesWithRole('refused').filter((name) => isEvaluable(name))).toEqual([]);
  });
});

describe('functionRoleOf', () => {
  it('matches a call inside a refused namespace', () => {
    expect(functionRoleOf('Time.now')).toEqual({
      role: 'refused',
      reason: 'okta-rejects-in-group-rule',
    });
    expect(functionRoleOf('Convert.toInt')?.role).toBe('refused');
    expect(functionRoleOf('Instant.now')).toEqual({
      role: 'refused',
      reason: 'org-timezone-unreadable',
    });
  });

  it('answers undefined for a name the dialect does not know', () => {
    expect(functionRoleOf('String.reverse')).toBeUndefined();
    expect(functionRoleOf('toString')).toBeUndefined();
  });
});

describe('evaluabilityOf', () => {
  it('separates always, group-context and never', () => {
    expect(evaluabilityOf('String.toLowerCase')).toBe('always');
    expect(evaluabilityOf('isMemberOfAnyGroup')).toBe('with-group-context');
    expect(evaluabilityOf('String.replaceFirst')).toBe('never');
  });

  it('reports the internal-property accessor not yet evaluable', () => {
    for (const prop of GROUP_RULE_DIALECT.internalProperties) {
      expect({ prop: prop.name, evaluable: isEvaluable(prop.accessor) }).toEqual({
        prop: prop.name,
        evaluable: false,
      });
    }
  });
});

describe('GROUP_RULE_DIALECT operatorsByType', () => {
  it('draws every operator id from the closed union', () => {
    const allowed = new Set<string>(OPERATOR_IDS);
    const used = Object.values(GROUP_RULE_DIALECT.operatorsByType).flat();
    expect(used.filter((id) => !allowed.has(id))).toEqual([]);
    expectTypeOf(used).toEqualTypeOf<OperatorId[]>();
  });

  it('offers no relational operator on strings (I-054)', () => {
    const relational: readonly OperatorId[] = ['lt', 'lte', 'gt', 'gte'];
    const string: readonly OperatorId[] = GROUP_RULE_DIALECT.operatorsByType.string;
    expect(string.filter((id) => relational.includes(id))).toEqual([]);
  });
});

describe('GROUP_RULE_DIALECT limits', () => {
  it('reuses the existing constants rather than restating them', () => {
    expect(GROUP_RULE_DIALECT.limits).toEqual({
      ruleNameLength: MAX_RULE_NAME_LENGTH,
      targetsPerRule: MAX_RULE_TARGETS,
      exclusionsPerRule: 100,
      rulesPerOrg: 2000,
      expressionLength: MAX_EXPRESSION_LENGTH,
    });
  });
});
