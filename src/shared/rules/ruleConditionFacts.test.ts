/**
 * @module shared/rules/ruleConditionFacts.test
 * @description Pins that each pending Okta condition fact picks its copy: the
 * pending state names the absence, and a verified state — not the phrasing —
 * chooses the asserted sentence.
 */

import { describe, it, expect } from 'vitest';
import {
  RULE_CONDITION_FACTS,
  adminTargetNote,
  caseFoldedSearchNotice,
  conditionRestoreConsequence,
  conditionSaveNotice,
  expressionLengthNote,
  internalPropertyNote,
  nonMatchingConsequence,
  statusScopeLine,
  appliesToLine,
  undocumentedFunctionNote,
  type FactState,
  type RuleConditionFacts,
} from './ruleConditionFacts';

const verified = <T>(value: T): FactState<T> => ({
  status: 'verified',
  value,
  verifiedOn: '2026-10-04',
});

function withFact<K extends keyof RuleConditionFacts>(
  key: K,
  state: RuleConditionFacts[K]['state'],
): RuleConditionFacts {
  return { ...RULE_CONDITION_FACTS, [key]: { ...RULE_CONDITION_FACTS[key], state } };
}

const pending = { status: 'pending' } as const;

describe('RULE_CONDITION_FACTS', () => {
  it('gives every fact a question, what it gates, and steps to verify it', () => {
    for (const fact of Object.values(RULE_CONDITION_FACTS)) {
      expect(fact.question).not.toBe('');
      expect(fact.gates).not.toBe('');
      expect(fact.howToVerify.length).toBeGreaterThan(0);
    }
  });

  it('dates every verified fact', () => {
    for (const { state } of Object.values(RULE_CONDITION_FACTS)) {
      if (state.status === 'verified') expect(state.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe('nonMatchingConsequence', () => {
  it('withholds who would leave while pending', () => {
    expect(nonMatchingConsequence(3, withFact('conditionEditRemovesNonMatching', pending))).toBe(
      'Who would leave: not predicted. What Okta does with existing members after a condition change has not been verified.',
    );
  });

  it('states each verified removal behaviour', () => {
    expect(
      nonMatchingConsequence(
        3,
        withFact('conditionEditRemovesNonMatching', verified('removed-on-reactivate')),
      ),
    ).toBe(
      '3 people this rule added no longer match and are removed when the rule is reactivated.',
    );
    expect(
      nonMatchingConsequence(
        1,
        withFact('conditionEditRemovesNonMatching', verified('removed-on-next-user-update')),
      ),
    ).toBe(
      '1 person this rule added no longer matches. Okta removes each one at their next profile update, not at reactivation.',
    );
    expect(
      nonMatchingConsequence(2, withFact('conditionEditRemovesNonMatching', verified('kept'))),
    ).toBe(
      '2 people this rule added no longer match and stay in their groups. Okta does not remove them.',
    );
  });
});

describe('conditionRestoreConsequence', () => {
  it('withholds who leaves while pending, naming why', () => {
    expect(conditionRestoreConsequence(withFact('conditionEditRemovesNonMatching', pending))).toBe(
      'Who leaves the rule’s groups: not stated. What Okta does with people a rule added after its condition changes has not been verified.',
    );
  });

  it('states each verified removal behaviour', () => {
    expect(
      conditionRestoreConsequence(
        withFact('conditionEditRemovesNonMatching', verified('removed-on-reactivate')),
      ),
    ).toBe(
      'People this rule added who do not match the previous condition are removed when the rule is reactivated.',
    );
    expect(
      conditionRestoreConsequence(
        withFact('conditionEditRemovesNonMatching', verified('removed-on-next-user-update')),
      ),
    ).toBe(
      'People this rule added who do not match the previous condition are removed at their next profile update, not at reactivation.',
    );
    expect(
      conditionRestoreConsequence(withFact('conditionEditRemovesNonMatching', verified('kept'))),
    ).toBe(
      'People this rule already added stay in its groups. Okta does not remove them when the condition changes back.',
    );
  });
});

describe('statusScopeLine', () => {
  it('withholds would-be members while pending, and names the statuses once verified', () => {
    expect(statusScopeLine(withFact('defaultStatusScope', pending))).toBe(
      'Would be members: not predicted. Which user statuses Okta rules reach has not been verified.',
    );
    expect(statusScopeLine(withFact('defaultStatusScope', verified(['ACTIVE', 'SUSPENDED'])))).toBe(
      'Okta rules add only users whose status is ACTIVE, SUSPENDED.',
    );
  });
});

describe('appliesToLine', () => {
  it('withholds the status scope while pending, and names the statuses once verified', () => {
    expect(appliesToLine(withFact('defaultStatusScope', pending))).toBe(
      'Not stated: which user statuses a group rule reaches has not been verified.',
    );
    expect(appliesToLine(withFact('defaultStatusScope', verified(['ACTIVE'])))).toBe(
      'Users whose status is ACTIVE — Okta’s default for a rule.',
    );
  });
});

describe('internalPropertyNote', () => {
  it('says the call is not evaluated while pending', () => {
    expect(internalPropertyNote(withFact('getInternalPropertyStatus', pending))).toBe(
      'Not checked: this panel does not evaluate user.getInternalProperty().',
    );
  });

  it('picks the accepted or refused variant once verified', () => {
    expect(
      internalPropertyNote(
        withFact('getInternalPropertyStatus', verified({ accepted: true, values: ['ACTIVE'] })),
      ),
    ).toBe('user.getInternalProperty("status") returns one of ACTIVE.');
    expect(
      internalPropertyNote(withFact('getInternalPropertyStatus', verified({ accepted: false }))),
    ).toBe('Okta refuses user.getInternalProperty() in a group rule condition.');
  });
});

describe('conditionSaveNotice', () => {
  it('offers Copy instead of Save while pending', () => {
    expect(conditionSaveNotice(withFact('putAcceptsExpressionChange', pending))).toMatch(
      /^Saving a changed condition is not available yet/,
    );
  });

  it('says nothing when Okta accepts the change, and names the refusal when it does not', () => {
    expect(conditionSaveNotice(withFact('putAcceptsExpressionChange', verified(true)))).toBeNull();
    expect(conditionSaveNotice(withFact('putAcceptsExpressionChange', verified(false)))).toMatch(
      /^Okta does not change a saved rule’s condition in place/,
    );
  });
});

describe('expressionLengthNote', () => {
  it('states the length without a limit while pending', () => {
    expect(expressionLengthNote(5000, withFact('expressionLengthLimit', pending))).toBe(
      'This condition is 5000 characters. Okta’s maximum has not been verified, so it is not checked here.',
    );
  });

  it('states the verified limit on either side of it', () => {
    const facts = withFact('expressionLengthLimit', verified(4096));
    expect(expressionLengthNote(5000, facts)).toBe(
      'This condition is 5000 characters; Okta accepts at most 4096.',
    );
    expect(expressionLengthNote(100, facts)).toBe('This condition is 100 of 4096 characters.');
  });
});

describe('adminTargetNote', () => {
  it('states the roles but withholds Okta’s response while pending', () => {
    expect(adminTargetNote('Admins', withFact('adminGroupTargetRejected', pending))).toBe(
      'Admins has admin roles. Whether Okta accepts a rule that targets it has not been verified.',
    );
  });

  it('picks the rejected or accepted variant once verified', () => {
    expect(
      adminTargetNote(
        'Admins',
        withFact(
          'adminGroupTargetRejected',
          verified({ rejected: true, httpStatus: 400, errorCode: 'E0000001' }),
        ),
      ),
    ).toBe('Admins has admin roles. Okta refuses rules that target admin groups.');
    expect(
      adminTargetNote(
        'Admins',
        withFact('adminGroupTargetRejected', verified({ rejected: false })),
      ),
    ).toBe('Admins has admin roles. Everyone this rule adds to it receives them.');
  });
});

describe('caseFoldedSearchNotice', () => {
  it('routes case-folded clauses to a group-scoped preview unless search is verified case-insensitive', () => {
    expect(caseFoldedSearchNotice(withFact('userSearchEqCaseSensitivity', pending))).toMatch(
      /has not been verified\. Preview it within a chosen group\.$/,
    );
    expect(
      caseFoldedSearchNotice(withFact('userSearchEqCaseSensitivity', verified('case-insensitive'))),
    ).toBeNull();
    expect(
      caseFoldedSearchNotice(withFact('userSearchEqCaseSensitivity', verified('case-sensitive'))),
    ).toBe(
      'Okta user search matches case exactly, so a case-insensitive clause previews only within a chosen group.',
    );
  });
});

describe('undocumentedFunctionNote', () => {
  it('names the absence while pending, for each undocumented function', () => {
    expect(undocumentedFunctionNote('String.endsWith', RULE_CONDITION_FACTS)).toBe(
      'Not offered: Okta’s expression reference does not list String.endsWith, and whether a group rule accepts it has not been verified. This condition is kept as written.',
    );
    expect(undocumentedFunctionNote('isMemberOfAnyGroupName', RULE_CONDITION_FACTS)).toBe(
      'Not offered: Okta’s expression reference does not list isMemberOfAnyGroupName, and whether a group rule accepts it has not been verified. This condition is kept as written.',
    );
  });

  it('reads each function’s own fact', () => {
    const facts = withFact('stringEndsWithAccepted', verified(true));
    expect(undocumentedFunctionNote('String.endsWith', facts)).toBeNull();
    expect(undocumentedFunctionNote('isMemberOfAnyGroupName', facts)).not.toBeNull();
  });

  it('states Okta’s refusal once verified false', () => {
    expect(
      undocumentedFunctionNote(
        'isMemberOfAnyGroupName',
        withFact('anyGroupNameAccepted', verified(false)),
      ),
    ).toBe('Okta refuses isMemberOfAnyGroupName in a group rule condition.');
  });
});
