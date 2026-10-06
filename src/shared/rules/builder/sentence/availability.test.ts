/**
 * Tests for what the sentence editor offers: operators per type, the
 * undocumented functions withheld until their facts are verified (read, never
 * offered), steps per type and surface, and membership kinds.
 */
import { describe, expect, it } from 'vitest';
import {
  RULE_CONDITION_FACTS,
  type FactState,
  type RuleConditionFacts,
} from '../../ruleConditionFacts';
import {
  functionOffered,
  offeredMemberships,
  offeredOperators,
  offeredSteps,
  operatorFits,
  resetOperator,
} from './availability';
import { rowOf } from '../../../../test/factories/sentence';

const verified = (value: boolean): FactState<boolean> => ({
  status: 'verified',
  value,
  verifiedOn: '2026-10-05',
});

const withFact = (
  key: 'stringEndsWithAccepted' | 'anyGroupNameAccepted',
  state: FactState<boolean>,
): RuleConditionFacts => ({
  ...RULE_CONDITION_FACTS,
  [key]: { ...RULE_CONDITION_FACTS[key], state },
});

const rule = { surface: 'groupRule' } as const;

describe('offeredOperators', () => {
  it('follows the type, and withholds ends-with while its fact is pending', () => {
    expect(offeredOperators('text', rule)).toEqual([
      'is',
      'isNot',
      'oneOf',
      'notOneOf',
      'contains',
      'notContains',
      'startsWith',
      'notStartsWith',
      'isSet',
      'isNotSet',
    ]);
    expect(offeredOperators('number', rule)).toEqual([
      'is',
      'isNot',
      'gt',
      'gte',
      'lt',
      'lte',
      'isSet',
      'isNotSet',
    ]);
    expect(offeredOperators('boolean', rule)).toEqual(['isTrue', 'isFalse', 'isSet', 'isNotSet']);
    expect(offeredOperators('list', rule)).toEqual([
      'includes',
      'notIncludes',
      'isEmpty',
      'isNotEmpty',
      'isSet',
      'isNotSet',
    ]);
  });

  it('offers ends-with once its fact is verified true, and only on the surface the fact is about', () => {
    const facts = withFact('stringEndsWithAccepted', verified(true));
    expect(offeredOperators('text', { surface: 'groupRule', facts })).toContain('endsWith');
    expect(offeredOperators('text', { surface: 'groupRule', facts })).toContain('notEndsWith');
    expect(offeredOperators('text', { surface: 'profileMapping', facts })).not.toContain(
      'endsWith',
    );
    const refused = withFact('stringEndsWithAccepted', verified(false));
    expect(offeredOperators('text', { surface: 'groupRule', facts: refused })).not.toContain(
      'endsWith',
    );
  });

  it('still reads ends-with while it is withheld', () => {
    expect(rowOf('String.endsWith(user.email, "@example.com")', [0])).toMatchObject({
      kind: 'condition',
      operator: 'endsWith',
    });
  });

  it('offers every type’s operators, each once, for an unknown type', () => {
    const all = offeredOperators('unknown', rule);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toEqual(expect.arrayContaining(['gt', 'isTrue', 'includes', 'contains']));
  });

  it('fits every operator to an unknown type, and resets to a type’s first offered operator', () => {
    expect(operatorFits('contains', 'unknown')).toBe(true);
    expect(operatorFits('contains', 'number')).toBe(false);
    expect(resetOperator('list', rule)).toBe('includes');
    expect(resetOperator('boolean', rule)).toBe('isTrue');
  });
});

describe('offeredSteps', () => {
  it('offers the steps whose subject is the type, less the functions the surface refuses', () => {
    expect(offeredSteps('text', rule)).toEqual([
      'lowerCase',
      'upperCase',
      'removeSpaces',
      'partBefore',
      'partAfter',
      'length',
      'replace',
      'substring',
      'append',
      'stringSwitch',
    ]);
    expect(offeredSteps('list', rule)).toEqual(['size', 'csv', 'item']);
    expect(offeredSteps('list', { surface: 'profileMapping' })).toEqual([
      'size',
      'csv',
      'item',
      'add',
      'remove',
      'clear',
    ]);
    expect(offeredSteps('number', rule)).toEqual([]);
  });
});

describe('offeredMemberships', () => {
  it('withholds membership of any group by name while its fact is pending', () => {
    expect(offeredMemberships(rule)).toEqual([
      'ids',
      'name',
      'nameStartsWith',
      'nameContains',
      'nameRegex',
    ]);
    const facts = withFact('anyGroupNameAccepted', verified(true));
    expect(offeredMemberships({ surface: 'groupRule', facts })).toContain('anyName');
    expect(functionOffered('isMemberOfAnyGroupName', { surface: 'groupRule', facts })).toBe(true);
  });

  it('still reads membership of any group by name while it is withheld', () => {
    expect(rowOf('isMemberOfAnyGroupName("FAKE A", "FAKE B")', [0])).toMatchObject({
      kind: 'membership',
      by: 'anyName',
    });
  });
});
