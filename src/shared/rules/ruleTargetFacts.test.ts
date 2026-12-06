/**
 * @module shared/rules/ruleTargetFacts.test
 * @description Pins that each Okta fact picks its copy variant: both
 * sentences exist, and the flag — not the phrasing — chooses between them.
 */

import { describe, it, expect } from 'vitest';
import {
  RULE_TARGET_FACTS,
  additionConsequence,
  removalConsequence,
  retireConsequence,
} from './ruleTargetFacts';

describe('removalConsequence', () => {
  it('says members stay while removal keeps them', () => {
    expect(
      removalConsequence('Engineering', { ...RULE_TARGET_FACTS, removalKeepsMembers: true }),
    ).toBe('People this rule added to Engineering stay in Engineering.');
  });

  it('says members are removed while removal does not keep them', () => {
    expect(
      removalConsequence('Engineering', { ...RULE_TARGET_FACTS, removalKeepsMembers: false }),
    ).toBe(
      'People this rule added to Engineering are removed from Engineering once the rule is active.',
    );
  });
});

describe('retireConsequence', () => {
  it('picks the keep or remove variant from deleteKeepsMembers', () => {
    expect(
      retireConsequence('Eng by title', 'Eng', { ...RULE_TARGET_FACTS, deleteKeepsMembers: true }),
    ).toBe('People Eng by title added stay in their groups; Eng now adds them.');
    expect(
      retireConsequence('Eng by title', 'Eng', { ...RULE_TARGET_FACTS, deleteKeepsMembers: false }),
    ).toBe('People Eng by title added are removed from their groups; Eng adds them again.');
  });
});

describe('additionConsequence', () => {
  it('names the group being added', () => {
    expect(additionConsequence('Engineering')).toBe(
      'Everyone this rule matches will be added to Engineering.',
    );
  });
});
