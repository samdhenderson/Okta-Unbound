/**
 * @module sidepanel/components/rules/builder/sentence/attributeChoices.oie.test
 * @description Pins the Identity Engine context attributes an app sign-in
 * expression's pickers list, and the `device.profile` gate.
 */

import { describe, expect, it } from 'vitest';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../../../../shared/rules/ruleConditionFacts';
import { oieContextAttributeOptions } from './attributeChoices';

/** The facts with Okta verified to accept device.profile in a sign-in rule. */
const deviceVerified: RuleConditionFacts = {
  ...RULE_CONDITION_FACTS,
  signInDeviceProfileAccepted: {
    ...RULE_CONDITION_FACTS.signInDeviceProfileAccepted,
    state: { status: 'verified', value: true, verifiedOn: '2026-10-07' },
  },
};

describe('oieContextAttributeOptions', () => {
  it('lists risk, session and non-profile device attributes while device.profile is unconfirmed', () => {
    const options = oieContextAttributeOptions();
    expect(options.security?.map((a) => a.name)).toEqual(['risk.level', 'behaviors']);
    expect(options.session?.map((a) => a.name)).toEqual(['amr', 'id']);
    const device = options.device?.map((a) => a.name) ?? [];
    expect(device.some((name) => name.startsWith('profile.'))).toBe(false);
    expect(device).toContain('assurance.screenLockType');
  });

  it('lists device.profile once Okta is verified to accept it', () => {
    const device = oieContextAttributeOptions(deviceVerified).device?.map((a) => a.name) ?? [];
    expect(device).toContain('profile.managed');
  });

  it('types each option from the reference', () => {
    const level = oieContextAttributeOptions().security?.find((a) => a.name === 'risk.level');
    expect(level?.type).toBe('string');
  });
});
