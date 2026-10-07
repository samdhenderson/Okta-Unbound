/**
 * @module shared/rules/builder/sentence/availability.oie.test
 * @description Pins what the Identity Engine `appSignIn` surface offers while
 * its facts are pending, and what a verified fact unlocks. Reading is never
 * gated; these gate offering only.
 */

import { describe, expect, it } from 'vitest';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFact,
  type RuleConditionFacts,
} from '../../ruleConditionFacts';
import { offeredMemberships, operatorOffered } from './availability';

/** The facts with one verified. */
function withVerified<K extends keyof RuleConditionFacts>(
  key: K,
  value: RuleConditionFacts[K] extends RuleConditionFact<infer T> ? T : never,
): RuleConditionFacts {
  return {
    ...RULE_CONDITION_FACTS,
    [key]: {
      ...RULE_CONDITION_FACTS[key],
      state: { status: 'verified', value, verifiedOn: '2026-10-07' },
    },
  };
}

const signIn = { surface: 'appSignIn' as const };

describe('appSignIn offering', () => {
  it('withholds is one of while a list receiver is unconfirmed, and offers it once verified', () => {
    expect(operatorOffered('oneOf', signIn)).toBe(false);
    expect(operatorOffered('notOneOf', signIn)).toBe(false);
    const facts = withVerified('oieListReceiverAccepted', true);
    expect(operatorOffered('oneOf', { ...signIn, facts })).toBe(true);
    expect(operatorOffered('notOneOf', { ...signIn, facts })).toBe(true);
  });

  it('never offers starts with or ends with, which the reference does not list', () => {
    expect(operatorOffered('startsWith', signIn)).toBe(false);
    expect(operatorOffered('endsWith', signIn)).toBe(false);
    expect(operatorOffered('contains', signIn)).toBe(true);
  });

  it('offers membership by ids, name, any name and prefix — the criteria Okta documents', () => {
    expect(offeredMemberships(signIn)).toEqual(['ids', 'name', 'anyName', 'nameStartsWith']);
  });

  it('leaves the group-rule gates as they were', () => {
    expect(operatorOffered('oneOf', { surface: 'groupRule' })).toBe(true);
    expect(offeredMemberships({ surface: 'groupRule' })).not.toContain('anyName');
  });
});
