import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import {
  checkRuleNodeSupport,
  evaluateParsedRule,
  evaluateRuleNode,
  parseRuleExpression,
  tryEvaluateRuleExpression,
  tryEvaluateRuleExpressionDetailed,
  RULE_CONNECTIVE_OPERATORS,
  type RuleNodeEvaluation,
} from './ruleEvaluator';
import { MAX_INPUT_LENGTH, MAX_PATTERN_LENGTH } from './rules/safeRegex';
import type { OktaUser } from './types';

/**
 * The whole-expression grammar gate, composed from the two live entry points:
 * `checkRuleNodeSupport(ast, {})` runs the same allow-list walk on the same
 * memoised parse the evaluator uses.
 */
const gateAccepts = (expression: string): boolean => {
  const parsed = parseRuleExpression(expression);
  return parsed.ok && checkRuleNodeSupport(parsed.ast).supported;
};

/**
 * The three-valued walk with no grammar gate in front of it.
 *
 * `tryEvaluateRuleExpression` gates first, so the Kleene core is not observable
 * through it. `evaluateRuleNode` is that core, reporting "could not resolve"
 * separately from "resolved to false".
 */
const walkUngated = (expression: string, user: OktaUser): RuleNodeEvaluation => {
  const parsed = parseRuleExpression(expression);
  if (!parsed.ok) return { resolved: false, reasonCode: parsed.reasonCode };
  return evaluateRuleNode(parsed.ast, { user });
};

// ===========================================================================
// tryEvaluateRuleExpression — the three-outcome API. The load-bearing property
// is that it NEVER answers 'no-match' when it merely failed to understand the
// expression: membership classification turns 'no-match' into "manual add".
// ===========================================================================
describe('tryEvaluateRuleExpression', () => {
  const user: OktaUser = {
    id: '00uFAKE',
    status: 'ACTIVE',
    profile: {
      login: 'ada@example.com',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      department: 'Engineering',
      title: 'Developer',
      city: 'San Francisco',
      employeeNumber: 42,
      // Present and explicitly `null`, and `blank` present holding the empty
      // string. `division` and `costCenter` are deliberately NOT here: absent,
      // present-and-null, and blank are what the "no value" tests below compare,
      // so the fixture has to carry all three states.
      nullable: null,
      blank: '',
    },
  } as unknown as OktaUser;

  describe('an absent profile attribute is null', () => {
    // Okta reports "this user holds no value" by omitting the attribute from the
    // profile object, and Okta EL is SpEL, where `null == 'x'` is false and
    // `null != 'x'` is true. So absence resolves; it is not a failure to read
    // (ADR-0004). The guard this must not undo is the `user.status` test further
    // down: a top-level field resolves from the user root, not the profile.
    it('answers no-match for an equality against an attribute the profile lacks', () => {
      expect(tryEvaluateRuleExpression('user.costCenter == "1234"', user)).toBe('no-match');
    });

    it('answers match for an inequality against it — the direction SpEL gives', () => {
      expect(tryEvaluateRuleExpression('user.costCenter != "1234"', user)).toBe('match');
    });

    it('compares equal to null, exactly as a present-and-null attribute does', () => {
      expect(tryEvaluateRuleExpression('user.division == null', user)).toBe('match');
      expect(tryEvaluateRuleExpression('user.nullable == null', user)).toBe('match');
    });

    it('still declines an ordering comparison, which SpEL cannot answer on null', () => {
      expect(tryEvaluateRuleExpression('user.costCenter > "A"', user)).toBe('unevaluable');
    });

    it('keeps a blank attribute a value of its own, never folded into "no value"', () => {
      // A blank string is a value the org actually holds. It equals `""` and it is
      // not null — collapsing the two would answer the wrong question about every
      // attribute someone emptied rather than never filled.
      expect(tryEvaluateRuleExpression('user.blank == ""', user)).toBe('match');
      expect(tryEvaluateRuleExpression('user.blank == null', user)).toBe('no-match');
      expect(tryEvaluateRuleExpression('user.costCenter == ""', user)).toBe('no-match');
    });
  });

  describe('a string predicate over an attribute with no value', () => {
    // The weakest-footed part of ADR-0004: Okta documents no null behaviour for
    // its String functions, so this rests on the argument that no value cannot
    // satisfy a positive string test.
    it('answers no-match for containment, prefix and suffix', () => {
      expect(tryEvaluateRuleExpression('String.stringContains(user.costCenter, "CC")', user)).toBe(
        'no-match',
      );
      expect(tryEvaluateRuleExpression('String.startsWith(user.costCenter, "CC")', user)).toBe(
        'no-match',
      );
      expect(tryEvaluateRuleExpression('String.endsWith(user.costCenter, "CC")', user)).toBe(
        'no-match',
      );
    });

    it('answers match under negation, which is the honest consequence of answering', () => {
      expect(tryEvaluateRuleExpression('!String.stringContains(user.costCenter, "CC")', user)).toBe(
        'match',
      );
    });

    it('still declines when the needle itself has no value', () => {
      // "Does this contain nothing?" has no defensible answer, so only the
      // subject gets the null treatment.
      expect(
        tryEvaluateRuleExpression('String.stringContains(user.department, user.costCenter)', user),
      ).toBe('unevaluable');
    });

    it('still declines a value-returning function, which would have to invent one', () => {
      expect(tryEvaluateRuleExpression('String.len(user.costCenter) == 0', user)).toBe(
        'unevaluable',
      );
      expect(tryEvaluateRuleExpression('String.toUpperCase(user.costCenter) == ""', user)).toBe(
        'unevaluable',
      );
      expect(tryEvaluateRuleExpression('String.substring(user.costCenter, 0, 1) == ""', user)).toBe(
        'unevaluable',
      );
    });
  });

  describe('match', () => {
    it('returns match for a satisfied equality', () => {
      expect(tryEvaluateRuleExpression('user.department == "Engineering"', user)).toBe('match');
    });

    it('returns match for the eq/and word forms', () => {
      expect(
        tryEvaluateRuleExpression(
          'user.department eq "Engineering" and user.city eq "San Francisco"',
          user,
        ),
      ).toBe('match');
    });

    it('returns match for an allow-listed String function', () => {
      expect(tryEvaluateRuleExpression('String.startsWith(user.firstName, "Ad")', user)).toBe(
        'match',
      );
      expect(
        tryEvaluateRuleExpression('String.stringContains(user.email, "@example.com")', user),
      ).toBe('match');
      expect(
        tryEvaluateRuleExpression('String.toLowerCase(user.department) == "engineering"', user),
      ).toBe('match');
    });

    it('returns match for a satisfied numeric comparison', () => {
      expect(tryEvaluateRuleExpression('user.employeeNumber > 10', user)).toBe('match');
    });

    it('returns match for a negation of an unsatisfied condition', () => {
      expect(tryEvaluateRuleExpression('!(user.department == "Sales")', user)).toBe('match');
    });

    // Each case below states which of `no-match`/`unevaluable` it is not.
    it('returns match when only the second disjunct of an `or` holds', () => {
      expect(
        tryEvaluateRuleExpression('user.department == "Sales" or user.title == "Developer"', user),
      ).toBe('match');
    });

    it('returns match for a parenthesised disjunction conjoined with a further clause', () => {
      expect(
        tryEvaluateRuleExpression(
          '(user.department == "Sales" or user.department == "Engineering") and user.city == "San Francisco"',
          user,
        ),
      ).toBe('match');
    });

    it('returns match for an attribute present and explicitly null', () => {
      // The counterpart of the absent-attribute case below, and the reason the
      // two must not be one branch: a value the org actually holds licenses a
      // comparison, and `null == null` is a satisfied condition.
      expect(tryEvaluateRuleExpression('user.nullable == null', user)).toBe('match');
    });

    it('resolves a top-level user field, not just the profile', () => {
      // `user.status` is an ordinary thing to write in a rule, and it lives on
      // the user rather than in `profile`. Reading only `profile` made this
      // `null == "ACTIVE"` → a confident `no-match` for every user in the org
      // (D-114).
      expect(tryEvaluateRuleExpression('user.status == "ACTIVE"', user)).toBe('match');
    });
  });

  describe('no-match — reserved for expressions that were fully understood', () => {
    it('returns no-match for an unsatisfied equality', () => {
      expect(tryEvaluateRuleExpression('user.department == "Sales"', user)).toBe('no-match');
    });

    it('returns no-match when one conjunct fails', () => {
      expect(
        tryEvaluateRuleExpression(
          'user.department == "Engineering" && user.city == "Berlin"',
          user,
        ),
      ).toBe('no-match');
    });

    it('returns no-match for an unsatisfied top-level user field', () => {
      expect(tryEvaluateRuleExpression('user.status == "SUSPENDED"', user)).toBe('no-match');
    });

    it('returns no-match for an unsatisfied String function', () => {
      expect(tryEvaluateRuleExpression('String.endsWith(user.email, "@other.example")', user)).toBe(
        'no-match',
      );
    });
  });

  describe('unevaluable — every distinct route', () => {
    it('is unevaluable for a grammar error, NEVER no-match', () => {
      const outcome = tryEvaluateRuleExpression('user.department ==', user);
      expect(outcome).toBe('unevaluable');
      expect(outcome).not.toBe('no-match');
    });

    it('is unevaluable for two expressions juxtaposed without an operator', () => {
      // jsep parses this as a Compound node — grammatical for JavaScript,
      // meaningless as a rule condition.
      expect(tryEvaluateRuleExpression('user.department == "Eng" user.city == "SF"', user)).toBe(
        'unevaluable',
      );
    });

    it('is unevaluable for an unbalanced parenthesis', () => {
      expect(tryEvaluateRuleExpression('(user.department == "Engineering"', user)).toBe(
        'unevaluable',
      );
    });

    it('is unevaluable when the gate rejects a group-membership function', () => {
      expect(gateAccepts('isMemberOfGroup("00gFAKE")')).toBe(false);
      expect(tryEvaluateRuleExpression('isMemberOfGroup("00gFAKE")', user)).toBe('unevaluable');
      expect(tryEvaluateRuleExpression('isMemberOfGroupName("Engineering")', user)).toBe(
        'unevaluable',
      );
      expect(tryEvaluateRuleExpression('isMemberOfAnyGroup("00gFAKE1", "00gFAKE2")', user)).toBe(
        'unevaluable',
      );
    });

    it('is unevaluable when a group-membership call is combined with a matching clause', () => {
      // Conservative on purpose: the gate rejects the whole expression rather
      // than resolving the half it understands.
      expect(
        tryEvaluateRuleExpression(
          'isMemberOfGroup("00gFAKE") || user.department == "Engineering"',
          user,
        ),
      ).toBe('unevaluable');
    });

    it('is unevaluable when the gate rejects app context', () => {
      expect(gateAccepts('app.clientId == "x"')).toBe(false);
      expect(tryEvaluateRuleExpression('app.clientId == "x"', user)).toBe('unevaluable');
    });

    it('is unevaluable for a top-level user field this response did not carry', () => {
      // The one absence that still declines. `lastLogin` is real Okta EL and is on
      // the allow-list, so a user object without it means *we* did not load it —
      // a fact about our request, never about the org. An absent **profile**
      // attribute is the opposite case and resolves: see "an absent profile
      // attribute is null" below (ADR-0004).
      const neverSignedIn = { ...user, lastLogin: undefined };
      expect(tryEvaluateRuleExpression('user.lastLogin == "2026-01-01"', neverSignedIn)).toBe(
        'unevaluable',
      );
    });

    it('is unevaluable for a function outside the allow-list', () => {
      // `String.replaceFirst` takes a regex in the language Okta's EL is built
      // on, so it is refused rather than approximated; `Arrays.flatten` returns a
      // collection rather than answering anything.
      expect(
        tryEvaluateRuleExpression('String.replaceFirst(user.email, "a", "b") == "x"', user),
      ).toBe('unevaluable');
      expect(tryEvaluateRuleExpression('Arrays.flatten(user.roles) == "Eng"', user)).toBe(
        'unevaluable',
      );
      expect(tryEvaluateRuleExpression('Time.now() == "x"', user)).toBe('unevaluable');
    });

    it('is unevaluable for an allow-listed function called with the wrong arity', () => {
      expect(tryEvaluateRuleExpression('String.startsWith(user.firstName)', user)).toBe(
        'unevaluable',
      );
    });

    it('is unevaluable for an unsupported operator', () => {
      // `+` joins strings now (see "string concatenation"); `-` stays unsupported.
      expect(tryEvaluateRuleExpression('user.department - "x" == "Engineeringx"', user)).toBe(
        'unevaluable',
      );
      expect(tryEvaluateRuleExpression('user.employeeNumber % 2 == 0', user)).toBe('unevaluable');
    });

    it('is unevaluable for an unsupported reference', () => {
      expect(tryEvaluateRuleExpression('session.amr == "pwd"', user)).toBe('unevaluable');
      // A non-literal computed key stays unsupported; a string-literal one now
      // resolves — see "computed member access" below.
      expect(tryEvaluateRuleExpression('user[user.department] == "Engineering"', user)).toBe(
        'unevaluable',
      );
    });

    it('is unevaluable for an empty or whitespace-only condition', () => {
      expect(tryEvaluateRuleExpression('', user)).toBe('unevaluable');
      expect(tryEvaluateRuleExpression('   ', user)).toBe('unevaluable');
    });

    it('is unevaluable for a condition that does not reduce to a boolean', () => {
      expect(tryEvaluateRuleExpression('user.department', user)).toBe('unevaluable');
      expect(tryEvaluateRuleExpression('"Engineering"', user)).toBe('unevaluable');
    });

    it('is unevaluable for an oversized expression rather than parsing it', () => {
      const huge = `user.department == "${'x'.repeat(5000)}"`;
      expect(tryEvaluateRuleExpression(huge, user)).toBe('unevaluable');
    });

    it('never evaluates code — an expression that would throw if executed is just unevaluable', () => {
      expect(tryEvaluateRuleExpression('user.constructor.constructor("return 1")()', user)).toBe(
        'unevaluable',
      );
      expect(tryEvaluateRuleExpression('this.foo == 1', user)).toBe('unevaluable');
    });
  });
});

describe('the grammar gate, over whole expressions', () => {
  it('accepts the supported subset', () => {
    expect(gateAccepts('user.department == "Engineering"')).toBe(true);
    expect(gateAccepts('user.a eq "x" or user.b ne "y"')).toBe(true);
    expect(gateAccepts('String.stringContains(user.email, "@example.com")')).toBe(true);
  });

  it('rejects group-membership and app-context expressions (historical contract)', () => {
    expect(gateAccepts('isMemberOfGroupName("Eng")')).toBe(false);
    expect(gateAccepts('app.id == "0oaFAKE"')).toBe(false);
  });

  it('rejects expressions that parse but use unsupported grammar', () => {
    // The substring-scan gate this replaced returned true here, letting the
    // evaluator throw internally and report a misleading `false`.
    expect(gateAccepts('user.department - "x" == "y"')).toBe(false);
    expect(gateAccepts('String.replaceFirst(user.email, "a", "b") == "x"')).toBe(false);
  });

  it('rejects unparseable and empty input', () => {
    expect(gateAccepts('user.department ==')).toBe(false);
    expect(gateAccepts('')).toBe(false);
  });

  it('accepts boolean and numeric literals', () => {
    expect(gateAccepts('user.active == true')).toBe(true);
    expect(gateAccepts('user.employeeNumber >= 10')).toBe(true);
  });
});

// ===========================================================================
// The operator/function allow-list. Allow-listed expressions go through the
// gated API; the ungated three-valued core is observed through `evaluateRuleNode`,
// which is the same walk without the grammar gate in front of it.
// ===========================================================================
describe('supported subset', () => {
  const user: OktaUser = {
    id: '00uFAKE',
    status: 'ACTIVE',
    profile: {
      login: 'ada@example.com',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      department: 'Engineering',
      employeeNumber: 42,
      active: true,
      blank: '',
      roles: ['admin', 'dev'],
      // A negative numeric attribute, for the unary-minus relational tests.
      floor: -1,
      // A custom attribute whose name is not a valid bare identifier, so only
      // computed access can reach it.
      'cost center': 'CC-9',
      // An object-valued attribute, so the refusal to read `[object Object]` has
      // something real to refuse, and an attribute whose name begins with a word
      // operator, for the boundary check.
      manager: { id: '00uFAKEMANAGER' },
      notes: null,
    },
  } as unknown as OktaUser;

  it('implements the allow-listed String functions', () => {
    expect(
      tryEvaluateRuleExpression('String.toUpperCase(user.department) == "ENGINEERING"', user),
    ).toBe('match');
    expect(tryEvaluateRuleExpression('String.len(user.firstName) == 3', user)).toBe('match');
    expect(tryEvaluateRuleExpression('String.append(user.firstName, " L") == "Ada L"', user)).toBe(
      'match',
    );
    expect(tryEvaluateRuleExpression('String.endsWith(user.email, "example.com")', user)).toBe(
      'match',
    );
  });

  it('rejects a String function applied to a non-string attribute', () => {
    expect(tryEvaluateRuleExpression('String.startsWith(user.employeeNumber, "4")', user)).toBe(
      'unevaluable',
    );
  });

  it('supports the numeric ordering operators, and only on numbers', () => {
    expect(tryEvaluateRuleExpression('user.employeeNumber < 100', user)).toBe('match');
    expect(tryEvaluateRuleExpression('user.employeeNumber <= 42', user)).toBe('match');
    expect(tryEvaluateRuleExpression('user.employeeNumber >= 43', user)).toBe('no-match');
    expect(tryEvaluateRuleExpression('user.department > 5', user)).toBe('unevaluable');
  });

  describe('negation over a missing value throws, and a non-boolean is withheld (D-188, ADR-0004 §4)', () => {
    it.each([
      ['an absent attribute (null)', '!user.costCenter'],
      ['a present null attribute', '!user.notes'],
    ])(
      'does not match the user for ! over %s, and names the clause negated-null',
      (_n, expression) => {
        expect(tryEvaluateRuleExpressionDetailed(expression, user)).toEqual({
          outcome: 'no-match',
        });
        const parsed = parseRuleExpression(expression);
        if (!parsed.ok) throw new Error('fixture does not parse');
        expect(evaluateRuleNode(parsed.ast, { user })).toEqual({
          resolved: false,
          reasonCode: 'negated-null',
        });
      },
    );

    it.each([
      [
        'a throw on the left is not rescued by a true right side',
        '!user.costCenter || true',
        'no-match',
      ],
      ['a throw on the left ends an &&', '!user.costCenter && true', 'no-match'],
      ['a true left side stops an || before the throw', 'true || !user.costCenter', 'match'],
      ['a false left side stops an && before the throw', 'false && !user.costCenter', 'no-match'],
      ['a throw on the right of a reached ||', 'false || !user.costCenter', 'no-match'],
      ['a throw inside a negated group', '!(!user.costCenter)', 'no-match'],
      ['a throw in a ternary test', '!user.costCenter ? true : true', 'no-match'],
      ['a throw in a ternary branch that is taken', 'true ? !user.costCenter : true', 'no-match'],
      ['a throw in a branch that is not taken', 'true ? true : !user.costCenter', 'match'],
    ])('%s', (_n, expression, expected) => {
      expect(tryEvaluateRuleExpression(expression, user)).toBe(expected);
    });

    it('leaves the answer unknown when an unresolved left side meets a right side that throws', () => {
      expect(tryEvaluateRuleExpression('user.department > 5 && !user.costCenter', user)).toBe(
        'unevaluable',
      );
      expect(tryEvaluateRuleExpression('user.department > 5 || !user.costCenter', user)).toBe(
        'unevaluable',
      );
    });

    it.each([
      ['a string', '!user.department'],
      ['a number', '!user.employeeNumber'],
      ['a list', '!user.roles'],
    ])('withholds ! over %s with negation-operand-type', (_name, expression) => {
      expect(tryEvaluateRuleExpressionDetailed(expression, user)).toEqual({
        outcome: 'unevaluable',
        reasonCode: 'negation-operand-type',
      });
    });

    it('still answers over a boolean attribute and over a comparison', () => {
      expect(tryEvaluateRuleExpression('!user.active', user)).toBe('no-match');
      expect(tryEvaluateRuleExpression('!(user.department == "Sales")', user)).toBe('match');
      expect(tryEvaluateRuleExpression('!(user.employeeNumber > 100)', user)).toBe('match');
    });

    it('keeps the reason an unresolved operand already carries', () => {
      expect(tryEvaluateRuleExpressionDetailed('!(user.department > 5)', user)).toEqual({
        outcome: 'unevaluable',
        reasonCode: 'operand-type',
      });
    });
  });

  describe('ordering two strings', () => {
    // Okta's "Blank versus null attribute values" article states the blank rule and
    // SpEL orders `Comparable`s; JS `<` on strings is UTF-16 code-unit order.
    it.each([
      ['user.department > "A"', 'match'],
      ['user.department > "Z"', 'no-match'],
      ['user.department < "Z"', 'match'],
      ['user.department < "A"', 'no-match'],
      ['user.department >= "Engineering"', 'match'],
      ['user.department >= "Engineerings"', 'no-match'],
      ['user.department <= "Engineering"', 'match'],
      ['user.department <= "Engineerin"', 'no-match'],
    ] as const)('answers %s as %s', (expression, expected) => {
      expect(tryEvaluateRuleExpression(expression, user)).toBe(expected);
    });

    it('orders uppercase before lowercase, by code unit rather than by locale', () => {
      expect(tryEvaluateRuleExpression('user.department < "a"', user)).toBe('match');
      expect(tryEvaluateRuleExpression('user.department > "a"', user)).toBe('no-match');
    });

    it('sorts a blank string below every populated value', () => {
      expect(tryEvaluateRuleExpression('user.blank < "A"', user)).toBe('match');
      expect(tryEvaluateRuleExpression('user.blank < " "', user)).toBe('match');
      expect(tryEvaluateRuleExpression('user.blank >= " "', user)).toBe('no-match');
      expect(tryEvaluateRuleExpression('user.department > ""', user)).toBe('match');
    });

    it("answers Okta's recommended blank guard", () => {
      expect(
        tryEvaluateRuleExpression('user.department != " " and user.department > " "', user),
      ).toBe('match');
      expect(tryEvaluateRuleExpression('user.blank != " " and user.blank > " "', user)).toBe(
        'no-match',
      );
    });

    it.each([
      ['a null operand', 'user.costCenter > "A"'],
      ['a null literal', 'user.department > null'],
      ['a string against a number', 'user.department > 5'],
      ['a number against a string', 'user.employeeNumber > "A"'],
      ['a boolean against a boolean', 'user.active > false'],
      ['a boolean against a string', 'user.active > "A"'],
      ['a list against a string', 'user.roles > "A"'],
    ])('still declines %s with operand-type', (_name, expression) => {
      expect(tryEvaluateRuleExpressionDetailed(expression, user)).toEqual({
        outcome: 'unevaluable',
        reasonCode: 'operand-type',
      });
    });
  });

  it('supports inequality and boolean attributes', () => {
    expect(tryEvaluateRuleExpression('user.department != "Sales"', user)).toBe('match');
    expect(tryEvaluateRuleExpression('user.active == true', user)).toBe('match');
    expect(tryEvaluateRuleExpression('!user.active', user)).toBe('no-match');
  });

  it('refuses to compare a multi-valued attribute to its joined string', () => {
    // This used to answer `match`, on the strength of `String(['admin','dev'])`.
    // A rule author writing `== "admin,dev"` is not asking about the array, and
    // an org where the joined form coincides would have been told the wrong
    // thing with confidence.
    expect(tryEvaluateRuleExpression('user.roles == "admin,dev"', user)).toBe('unevaluable');
  });

  it('answers a multi-valued attribute through the Arrays helpers instead', () => {
    expect(tryEvaluateRuleExpression('Arrays.contains(user.roles, "admin")', user)).toBe('match');
    expect(tryEvaluateRuleExpression('Arrays.contains(user.roles, "auditor")', user)).toBe(
      'no-match',
    );
    expect(tryEvaluateRuleExpression('Arrays.size(user.roles) == 2', user)).toBe('match');
  });

  it('refuses an object-valued attribute rather than reading [object Object]', () => {
    expect(tryEvaluateRuleExpression('user.manager == "[object Object]"', user)).toBe(
      'unevaluable',
    );
  });

  // `String.stringSwitch` — see docs/adr/0003-stringswitch-matched-cases.md. Okta's
  // own documented examples pin *every* branch: a key matches by substring
  // containment (not equality), pairs are tried in the order supplied so the
  // first contained key wins even when a later key also matches, and the
  // required `defaultString` argument (not an optional third slot) is the
  // answer when no pair matches — so there is no branch left to guess at.
  describe('String.stringSwitch', () => {
    it('returns the value of the first pair whose key is contained in the input', () => {
      expect(
        tryEvaluateRuleExpression(
          'String.stringSwitch(user.department, "Other", "Engineering", "Eng") == "Eng"',
          user,
        ),
      ).toBe('match');
    });

    it('matches by substring containment, not equality', () => {
      // "Engineering" contains "Eng" but is not equal to it.
      expect(
        tryEvaluateRuleExpression(
          'String.stringSwitch(user.department, "Other", "Eng", "short") == "short"',
          user,
        ),
      ).toBe('match');
    });

    it('picks the first pair listed even when a later pair also matches', () => {
      // Mirrors Okta's own worked example: order of the pairs decides, not the
      // position of the match inside the string.
      expect(
        tryEvaluateRuleExpression(
          'String.stringSwitch(user.department, "Other", "Eng", "first", "Engineering", "second") == "first"',
          user,
        ),
      ).toBe('match');
    });

    it('falls through to the required default when no pair matches', () => {
      expect(
        tryEvaluateRuleExpression(
          'String.stringSwitch(user.department, "Other", "Sales", "S") == "Other"',
          user,
        ),
      ).toBe('match');
    });

    it('returns the default with zero key-value pairs supplied', () => {
      expect(
        tryEvaluateRuleExpression('String.stringSwitch(user.department, "Other") == "Other"', user),
      ).toBe('match');
    });

    it('rejects a non-string input as operand-type, never a guess', () => {
      expect(
        tryEvaluateRuleExpression(
          'String.stringSwitch(user.employeeNumber, "Other", "4", "x")',
          user,
        ),
      ).toBe('unevaluable');
    });

    it('rejects too few arguments (no default) as fn-arity', () => {
      expect(tryEvaluateRuleExpression('String.stringSwitch(user.department)', user)).toBe(
        'unevaluable',
      );
    });

    it('rejects an unpaired trailing key as fn-arity', () => {
      expect(
        tryEvaluateRuleExpression('String.stringSwitch(user.department, "Other", "Eng")', user),
      ).toBe('unevaluable');
    });

    it('composes with the connectives and a conditional, same as any other call', () => {
      expect(
        tryEvaluateRuleExpression(
          'String.stringSwitch(user.department, "Other", "Eng", "yes") == "yes" && user.firstName == "Ada"',
          user,
        ),
      ).toBe('match');
      expect(
        tryEvaluateRuleExpression(
          'user.employeeNumber > 0 ? String.stringSwitch(user.department, "Other", "Eng", "yes") : "n/a"',
          user,
        ),
      ).toBe('unevaluable'); // resolves to "yes", a string — not a boolean condition on its own.
    });
  });

  // `String.join(separator, string1, string2, …)` — Okta documents it as
  // `(String separator, String... strings)`: any number of strings, at least one.
  describe('String.join', () => {
    const detailed = (expression: string) => tryEvaluateRuleExpressionDetailed(expression, user);

    it('joins two strings with the separator between them', () => {
      expect(
        tryEvaluateRuleExpression(
          'String.join(" ", user.firstName, user.lastName) == "Ada Lovelace"',
          user,
        ),
      ).toBe('match');
    });

    it('joins one string to itself alone, with no separator', () => {
      expect(tryEvaluateRuleExpression('String.join("-", user.firstName) == "Ada"', user)).toBe(
        'match',
      );
    });

    it('joins four strings in order — Okta’s own worked example', () => {
      expect(
        tryEvaluateRuleExpression(
          'String.join(",", "This", "is", "a", "test") == "This,is,a,test"',
          user,
        ),
      ).toBe('match');
      expect(
        tryEvaluateRuleExpression(
          'String.join(",", "This", "is", "a", "test") == "This,is,a,tes"',
          user,
        ),
      ).toBe('no-match');
    });

    it('declines a null at the fourth position, as at any other', () => {
      expect(
        detailed('String.join(",", user.firstName, user.lastName, user.notes) == "Ada,Lovelace,"'),
      ).toEqual({ outcome: 'unevaluable', reasonCode: 'operand-type' });
      expect(
        detailed('String.join(",", user.firstName, user.lastName, user.absent) == "Ada,Lovelace"'),
      ).toEqual({ outcome: 'unevaluable', reasonCode: 'operand-type' });
    });

    it('declines a null or non-string separator, and a number among the strings', () => {
      expect(detailed('String.join(user.notes, user.firstName) == "Ada"')).toEqual({
        outcome: 'unevaluable',
        reasonCode: 'operand-type',
      });
      expect(detailed('String.join(",", user.firstName, user.employeeNumber) == "Ada,42"')).toEqual(
        { outcome: 'unevaluable', reasonCode: 'operand-type' },
      );
    });

    it('declines too few arguments — a separator and no string — as fn-arity', () => {
      expect(detailed('String.join(",") == ""')).toEqual({
        outcome: 'unevaluable',
        reasonCode: 'fn-arity',
      });
      expect(detailed('String.join() == ""')).toEqual({
        outcome: 'unevaluable',
        reasonCode: 'fn-arity',
      });
    });
  });

  it('negates with the NOT word form as well as with !', () => {
    expect(tryEvaluateRuleExpression('NOT user.active', user)).toBe('no-match');
    expect(tryEvaluateRuleExpression('not user.active', user)).toBe('no-match');
    // The identifier boundary check keeps an attribute starting with `not` whole.
    expect(tryEvaluateRuleExpression('user.notes == null', user)).toBe('match');
  });

  describe('unary minus on a numeric literal', () => {
    it('negates a positive literal against a negative attribute', () => {
      expect(tryEvaluateRuleExpression('user.floor >= -1', user)).toBe('match');
      expect(tryEvaluateRuleExpression('user.floor > -1', user)).toBe('no-match');
    });

    it('folds a fractional literal', () => {
      expect(tryEvaluateRuleExpression('user.employeeNumber >= -0.5', user)).toBe('match');
    });

    it('stays unevaluable when the operand is not a numeric literal', () => {
      // `-user.x`, `-(expr)` and `-"a"` are not group-rule conditions Okta's own
      // syntax produces — only `-<number literal>` folds.
      expect(tryEvaluateRuleExpression('user.employeeNumber >= -user.floor', user)).toBe(
        'unevaluable',
      );
      // `(1 + 1)` is a BinaryExpression, not a Literal — jsep drops parentheses
      // that wrap a single literal, so `-(1)` alone would (correctly) fold the
      // same as `-1` and isn't a useful negative case here.
      expect(tryEvaluateRuleExpression('user.employeeNumber >= -(1 + 1)', user)).toBe(
        'unevaluable',
      );
      expect(tryEvaluateRuleExpression('user.department == -"a"', user)).toBe('unevaluable');
    });
  });

  describe('computed member access with a string-literal key', () => {
    it('resolves the same as the dotted form would, were the name a valid identifier', () => {
      expect(tryEvaluateRuleExpression('user["cost center"] == "CC-9"', user)).toBe('match');
      expect(tryEvaluateRuleExpression('user["cost center"] == "CC-1"', user)).toBe('no-match');
    });

    it('resolves a computed key the profile does not carry to null, like the dotted form', () => {
      expect(tryEvaluateRuleExpression('user["cost centre"] == "CC-9"', user)).toBe('no-match');
      expect(tryEvaluateRuleExpression('user["cost centre"] != "CC-9"', user)).toBe('match');
    });

    it('stays unevaluable for a non-literal or nested computed key', () => {
      expect(tryEvaluateRuleExpression('user[user.department] == "Engineering"', user)).toBe(
        'unevaluable',
      );
      expect(tryEvaluateRuleExpression('user["cost center"]["nested"] == "x"', user)).toBe(
        'unevaluable',
      );
    });
  });

  // The Kleene core, observed through `evaluateRuleNode` — the same walk the
  // gated API runs, minus the grammar gate that would answer `unevaluable` for
  // every expression here before the walk started. "Resolved to false" and
  // "could not resolve" stay distinct, which is the point of the core.
  describe('three-valued logic', () => {
    it('resolves an OR whose other side is true', () => {
      expect(
        walkUngated('isMemberOfGroup("00gFAKE") || user.department == "Engineering"', user),
      ).toEqual({ resolved: true, value: true });
    });

    it('resolves an AND whose other side is false', () => {
      expect(walkUngated('isMemberOfGroup("00gFAKE") && user.department == "Sales"', user)).toEqual(
        { resolved: true, value: false },
      );
    });

    it('stays unresolved when the known side cannot decide it', () => {
      // The case the boolean API could not tell apart from the one above.
      expect(
        walkUngated('isMemberOfGroup("00gFAKE") && user.department == "Engineering"', user)
          .resolved,
      ).toBe(false);
    });

    it('propagates an unresolved argument out of a supported call', () => {
      expect(walkUngated('String.startsWith(isMemberOfGroup("00gFAKE"), "a")', user).resolved).toBe(
        false,
      );
    });
  });

  describe('rejections reachable only through the ungated walk', () => {
    it('rejects a non-literal computed key and non-user member access', () => {
      // A string-literal computed key now resolves the same as its dotted form
      // — see "computed member access" below.
      expect(walkUngated('user[user.department] == "Engineering"', user).resolved).toBe(false);
      expect(walkUngated('app.id == "0oaFAKE"', user).resolved).toBe(false);
      expect(walkUngated('user.a.b == 1', user).resolved).toBe(false);
    });

    it('rejects a nested callee, an unsupported operator and a bare identifier', () => {
      expect(walkUngated('user.a.b("x") == 1', user).resolved).toBe(false);
      expect(walkUngated('user.employeeNumber % 2 == 0', user).resolved).toBe(false);
      expect(walkUngated('department == "Engineering"', user).resolved).toBe(false);
    });

    it('rejects a wrong-arity call and a non-"!" unary operator', () => {
      expect(walkUngated('String.startsWith(user.firstName)', user).resolved).toBe(false);
      expect(walkUngated('-user.employeeNumber == -42', user).resolved).toBe(false);
    });
  });
});

// ===========================================================================
// Bounded parse memo. The cache itself is module-private and deliberately not
// exported — its keys are expression text, which can carry tenant PII. These
// tests therefore observe it through the one signal the parser already emits:
// `parseExpression` logs exactly one `parse-error` reason code per REAL parse
// attempt that throws, and nothing at all on a cache hit. Counting those lines
// counts parses without a test-only export and without mocking jsep.
// ===========================================================================
describe('parse memoisation', () => {
  const user: OktaUser = {
    id: '00uFAKE',
    status: 'ACTIVE',
    profile: {
      login: 'ada@example.com',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      department: 'Engineering',
      city: 'San Francisco',
    },
  } as unknown as OktaUser;

  /** Cap mirrored from `PARSE_CACHE_LIMIT` (module-private); eviction is LRU. */
  const PARSE_CACHE_LIMIT = 1024;

  let debugSpy: MockInstance;

  beforeEach(() => {
    debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
  });

  afterEach(() => {
    debugSpy.mockRestore();
  });

  /** How many times jsep was actually invoked on an ungrammatical expression. */
  const parseAttempts = (): number =>
    debugSpy.mock.calls.filter(
      (args) =>
        args[1] === 'Rule expression rejected' &&
        (args[2] as { reason?: string } | undefined)?.reason === 'parse-error',
    ).length;

  /**
   * A distinct ungrammatical expression per test: the memo is module state that
   * outlives an individual test, so tests must not share cache keys.
   */
  const ungrammatical = (tag: string): string => `user.${tag} ==`;
  /** A distinct grammatical expression, used only to occupy a cache slot. */
  const filler = (tag: string, index: number): string => `user.${tag}${index} == "x"`;

  it('caches a parse failure so an ungrammatical expression is not re-parsed', () => {
    const bad = ungrammatical('memoFailureCached');

    expect(gateAccepts(bad)).toBe(false);
    expect(parseAttempts()).toBe(1);

    // Repeat through every entry point: a cached `undefined` must read as a hit
    // (`cache.has`), not as a miss via a truthiness check.
    expect(gateAccepts(bad)).toBe(false);
    expect(tryEvaluateRuleExpression(bad, user)).toBe('unevaluable');
    expect(tryEvaluateRuleExpressionDetailed(bad, user).outcome).toBe('unevaluable');
    expect(parseAttempts()).toBe(1);
  });

  it(`still holds the least recently used entry at exactly ${PARSE_CACHE_LIMIT} entries`, () => {
    const victim = ungrammatical('memoAtCap');

    // Fill the cache to exactly its cap first, so the victim's position in the
    // recency queue is deterministic regardless of what earlier tests cached.
    for (let i = 0; i < PARSE_CACHE_LIMIT; i++) gateAccepts(filler('capPre', i));

    gateAccepts(victim); // most recent of PARSE_CACHE_LIMIT entries
    expect(parseAttempts()).toBe(1);

    // One short of the cap: the victim is now the least recently used entry,
    // but still cached.
    for (let i = 0; i < PARSE_CACHE_LIMIT - 1; i++) gateAccepts(filler('capPost', i));
    expect(gateAccepts(victim)).toBe(false);
    expect(parseAttempts()).toBe(1);
  });

  it(`evicts the least recently used entry once a ${PARSE_CACHE_LIMIT + 1}th expression arrives`, () => {
    const victim = ungrammatical('memoEviction');

    for (let i = 0; i < PARSE_CACHE_LIMIT; i++) gateAccepts(filler('pre', i));

    gateAccepts(victim);
    expect(parseAttempts()).toBe(1);

    // The victim is never touched again, so PARSE_CACHE_LIMIT newer entries
    // push it out: the one that takes the cache one over the cap evicts it.
    for (let i = 0; i < PARSE_CACHE_LIMIT; i++) gateAccepts(filler('post', i));
    expect(gateAccepts(victim)).toBe(false);
    expect(parseAttempts()).toBe(2);
  });

  it(`keeps a hot entry while more than ${PARSE_CACHE_LIMIT} distinct expressions cycle through`, () => {
    const hot = ungrammatical('memoHot');

    gateAccepts(hot);
    expect(parseAttempts()).toBe(1);

    // Three caps' worth of one-off expressions, with the hot one in use
    // throughout. Under FIFO it would be evicted PARSE_CACHE_LIMIT entries in;
    // under LRU every use moves it to the back of the queue.
    for (let i = 0; i < PARSE_CACHE_LIMIT * 3; i++) {
      gateAccepts(filler('cycle', i));
      if (i % 100 === 0) expect(tryEvaluateRuleExpression(hot, user)).toBe('unevaluable');
    }

    expect(gateAccepts(hot)).toBe(false);
    expect(parseAttempts()).toBe(1);
  });

  it('answers from the memoised grammar verdict exactly as a fresh allow-list walk does', () => {
    // `tryEvaluateRuleExpressionDetailed` walks the allow-list afresh on every
    // call; `tryEvaluateRuleExpression` reuses the verdict stored with the
    // parse. They must agree on every call, in both group-context modes, in
    // either order — the `isMemberOf*` rows are supported only WITH groups, so
    // a verdict leaking between modes would flip them.
    const groups = [{ id: '00gFAKEeng', name: 'Engineering' }];
    const expressions = [
      'user.department == "Engineering"',
      'user.department == "Sales" or user.city == "San Francisco"',
      'isMemberOfGroup("00gFAKEeng")',
      'isMemberOfGroup("00gFAKEother") and user.department == "Engineering"',
      'isMemberOfAnyGroup("00gFAKEeng", "00gFAKEother")',
      'String.toUpperCase(user.department)',
      'app.clientId == "x"',
      'Unknown.fn(user.department)',
      'user.department ==',
      '',
    ];

    for (const expression of expressions) {
      for (const mode of [undefined, groups, undefined, groups, groups, undefined]) {
        expect(tryEvaluateRuleExpression(expression, user, mode)).toBe(
          tryEvaluateRuleExpressionDetailed(expression, user, mode).outcome,
        );
      }
    }
    // Pin that the two modes really do differ, so the loop above is not vacuous.
    expect(tryEvaluateRuleExpression('isMemberOfGroup("00gFAKEeng")', user)).toBe('unevaluable');
    expect(tryEvaluateRuleExpression('isMemberOfGroup("00gFAKEeng")', user, groups)).toBe('match');
  });

  it('never lets a shared cached AST drift between calls, users, or entry points', () => {
    // One expression, one cached AST, walked by both the allow-list gate and
    // the evaluator, for two different users. Every answer must be reproducible:
    // it would not be if either walk annotated or rewrote the shared nodes.
    const expression =
      'String.toUpperCase(user.department) == "ENGINEERING" and user.city == "San Francisco"';
    const otherUser: OktaUser = {
      ...user,
      profile: { ...user.profile, department: 'Sales' },
    } as unknown as OktaUser;

    expect(gateAccepts(expression)).toBe(true);
    expect(tryEvaluateRuleExpression(expression, user)).toBe('match');
    expect(tryEvaluateRuleExpression(expression, otherUser)).toBe('no-match');
    expect(tryEvaluateRuleExpressionDetailed(expression, user)).toEqual({ outcome: 'match' });

    expect(tryEvaluateRuleExpression(expression, user)).toBe('match');
    expect(tryEvaluateRuleExpression(expression, otherUser)).toBe('no-match');
    expect(gateAccepts(expression)).toBe(true);
  });
});

// ===========================================================================
// The reason-code payload. `RuleMatchOutcome` stays a bare 3-string union (it is
// pinned everywhere); `RuleMatchResult` carries WHY an answer was `unevaluable`,
// which previously existed only as a `log.debug` line — a no-op in production.
// ===========================================================================
describe('tryEvaluateRuleExpressionDetailed', () => {
  const user: OktaUser = {
    id: '00uFAKE',
    status: 'ACTIVE',
    profile: {
      login: 'ada@example.com',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      department: 'Engineering',
      city: 'San Francisco',
      employeeNumber: 42,
      // A multi-valued attribute, so the `operand-type` row below is refusing an
      // array rather than reporting one that is simply absent.
      roles: ['admin', 'dev'],
    },
  } as unknown as OktaUser;

  /** Every expression the two APIs are asserted to agree on. */
  const expressions = [
    'user.department == "Engineering"',
    'user.department == "Sales"',
    'user.department eq "Engineering" and user.city eq "San Francisco"',
    'String.startsWith(user.firstName, "Ad")',
    '!(user.department == "Sales")',
    'user.employeeNumber > 10',
    '',
    '   ',
    'user.department ==',
    '(user.department == "Engineering"',
    'isMemberOfGroup("00gFAKE")',
    'isMemberOfGroup("00gFAKE") || user.department == "Engineering"',
    'app.clientId == "x"',
    'session.amr == "pwd"',
    'user["department"] == "Engineering"',
    'String.substring(user.email, 0, 3) == "ada"',
    'String.startsWith(user.firstName)',
    'user.department + "x" == "Engineeringx"',
    'user.department > 5',
    'user.department',
    '"Engineering"',
    'this.foo == 1',
    `user.department == "${'x'.repeat(5000)}"`,
  ];

  it.each(expressions)(
    'returns the same outcome as tryEvaluateRuleExpression for %s',
    (expression) => {
      expect(tryEvaluateRuleExpressionDetailed(expression, user).outcome).toBe(
        tryEvaluateRuleExpression(expression, user),
      );
    },
  );

  it('carries no reason code on a decided answer', () => {
    expect(tryEvaluateRuleExpressionDetailed('user.department == "Engineering"', user)).toEqual({
      outcome: 'match',
    });
    expect(tryEvaluateRuleExpressionDetailed('user.department == "Sales"', user)).toEqual({
      outcome: 'no-match',
    });
  });

  it.each([
    { expression: '', reasonCode: 'empty' },
    { expression: '   ', reasonCode: 'empty' },
    { expression: `user.department == "${'x'.repeat(5000)}"`, reasonCode: 'too-long' },
    { expression: 'user.department ==', reasonCode: 'parse-error' },
    { expression: 'user.department - "x" == "Engineeringx"', reasonCode: 'unsupported-operator' },
    { expression: 'user.department + 1 == "Engineering1"', reasonCode: 'concat-non-string' },
    { expression: 'isMemberOfGroupName("Eng")', reasonCode: 'group-membership-fn' },
    { expression: 'Arrays.flatten(user.roles)', reasonCode: 'unknown-fn' },
    { expression: 'Arrays.contains(user.department, "Eng")', reasonCode: 'operand-type' },
    { expression: 'user.roles == null', reasonCode: 'operand-type' },
    { expression: 'user.roles == "admin,dev"', reasonCode: 'operand-type' },
    { expression: 'String.startsWith(user.firstName)', reasonCode: 'fn-arity' },
    { expression: 'app.clientId == "x"', reasonCode: 'unsupported-node' },
    // A non-literal computed key stays unsupported — only a string-literal key
    // (`user["department"]`) is modelled, and that case now resolves rather
    // than being rejected: see "computed member access" below.
    { expression: 'user[foo] == "Engineering"', reasonCode: 'unsupported-node' },
    { expression: 'user.department > 5', reasonCode: 'operand-type' },
    { expression: 'String.startsWith(user.employeeNumber, "4")', reasonCode: 'operand-type' },
    { expression: 'user.department', reasonCode: 'not-a-boolean' },
    { expression: '"Engineering"', reasonCode: 'not-a-boolean' },
  ])('attributes $reasonCode to $expression', ({ expression, reasonCode }) => {
    expect(tryEvaluateRuleExpressionDetailed(expression, user)).toEqual({
      outcome: 'unevaluable',
      reasonCode,
    });
  });
});

// ===========================================================================
// The AST seam the clause-level explainer builds on. It must expose the SAME
// parse (memoised) and the SAME allow-list — never a second one.
// ===========================================================================
describe('AST seam', () => {
  const user: OktaUser = {
    id: '00uFAKE',
    status: 'ACTIVE',
    profile: {
      login: 'ada@example.com',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      department: 'Engineering',
    },
  } as unknown as OktaUser;

  it('hands back the memoised AST rather than a fresh parse', () => {
    const expression = 'user.department == "Engineering" && user.firstName == "Ada"';
    const first = parseRuleExpression(expression);
    const second = parseRuleExpression(expression);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    // Same object identity: one parse, shared (and therefore read-only) tree.
    if (first.ok && second.ok) expect(second.ast).toBe(first.ast);
  });

  it('classifies why an expression never became an AST', () => {
    expect(parseRuleExpression('')).toEqual({ ok: false, reasonCode: 'empty' });
    expect(parseRuleExpression('user.department ==')).toEqual({
      ok: false,
      reasonCode: 'parse-error',
    });
    expect(parseRuleExpression(`user.department == "${'x'.repeat(5000)}"`)).toEqual({
      ok: false,
      reasonCode: 'too-long',
    });
  });

  it('gates a sub-tree with the same allow-list as a whole expression', () => {
    const parsed = parseRuleExpression('isMemberOfGroup("00gFAKE") && user.department == "Eng"');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const binary = parsed.ast as unknown as { left: never; right: never };
    expect(checkRuleNodeSupport(parsed.ast)).toEqual({
      supported: false,
      reasonCode: 'group-membership-fn',
    });
    expect(checkRuleNodeSupport(binary.left)).toEqual({
      supported: false,
      reasonCode: 'group-membership-fn',
    });
    expect(checkRuleNodeSupport(binary.right)).toEqual({ supported: true });
  });

  it('surfaces the UNRESOLVED sentinel as a reason code instead of a value', () => {
    const resolved = parseRuleExpression('user.department');
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(evaluateRuleNode(resolved.ast, { user })).toEqual({
        resolved: true,
        value: 'Engineering',
      });
    }

    const unresolvable = parseRuleExpression('isMemberOfGroup("00gFAKE")');
    expect(unresolvable.ok).toBe(true);
    if (unresolvable.ok) {
      expect(evaluateRuleNode(unresolvable.ast, { user })).toEqual({
        resolved: false,
        reasonCode: 'group-membership-fn',
      });
    }
  });

  it('evaluates an already-parsed condition without re-parsing it', () => {
    const parsed = parseRuleExpression('user.department == "Engineering"');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(evaluateParsedRule(parsed.ast, { user })).toEqual({ outcome: 'match' });
  });

  it('exposes the connective set the clause splitter descends through', () => {
    // SpEL reads `and`/`or` case-insensitively, so every spelling is a connective.
    expect([...RULE_CONNECTIVE_OPERATORS].sort()).toEqual(
      [
        '&&',
        '||',
        'and',
        'anD',
        'aNd',
        'aND',
        'And',
        'AnD',
        'ANd',
        'AND',
        'or',
        'oR',
        'Or',
        'OR',
      ].sort(),
    );
  });
});

// ===========================================================================
// Conditional expressions (`test ? consequent : alternate`). Okta EL accepts
// them and jsep has always parsed them; the evaluator used to decline the node
// outright, so a rule written in the ternary form came back `unevaluable`
// however ordinary its parts were.
// ===========================================================================
describe('conditional expressions', () => {
  const user: OktaUser = {
    id: '00uFAKE',
    status: 'ACTIVE',
    profile: {
      login: 'ada@example.com',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      department: 'Engineering',
      userType: 'EMPLOYEE',
      region: 'EU',
      division: 'EMEA',
      contractor: false,
      roles: ['admin', 'dev'],
      // `roles` does double duty: an array is never a truth value, so reading it
      // is how a test operand is made UNRESOLVED rather than false. An absent
      // attribute would not serve — it resolves to `null` (ADR-0004).
    },
  } as unknown as OktaUser;

  /** The same user, with the attributes an individual case needs changed. */
  const userWith = (profile: Record<string, unknown>): OktaUser =>
    ({ ...user, profile: { ...user.profile, ...profile } }) as unknown as OktaUser;

  const groupsWithStaff = [{ id: '00gFAKE1', name: 'Staff' }];
  const groupsWithoutStaff = [{ id: '00gFAKE2', name: 'Interns' }];

  describe('a resolved test selects its branch', () => {
    const expression =
      'user.userType == "EMPLOYEE" ? isMemberOfGroupName("Staff") : user.contractor == true';

    it('takes the consequent when the test is true', () => {
      expect(tryEvaluateRuleExpression(expression, user, groupsWithStaff)).toBe('match');
    });

    it('reports no-match when the chosen consequent resolves to false', () => {
      expect(tryEvaluateRuleExpression(expression, user, groupsWithoutStaff)).toBe('no-match');
    });

    it('takes the alternate when the test is false', () => {
      const contractor = userWith({ userType: 'CONTRACTOR', contractor: true });
      expect(tryEvaluateRuleExpression(expression, contractor, groupsWithoutStaff)).toBe('match');
    });
  });

  describe('a conditional that produces a value, inside a comparison', () => {
    const expression = '(user.region == "EU" ? "EMEA" : "AMER") == user.division';

    it('matches when the selected branch equals the compared attribute', () => {
      expect(tryEvaluateRuleExpression(expression, user)).toBe('match');
    });

    it('reports no-match when it does not', () => {
      expect(tryEvaluateRuleExpression(expression, userWith({ division: 'AMER' }))).toBe(
        'no-match',
      );
    });

    it('follows the alternate branch for a false test', () => {
      const amer = userWith({ region: 'US', division: 'AMER' });
      expect(tryEvaluateRuleExpression(expression, amer)).toBe('match');
    });
  });

  describe('an unresolved test', () => {
    it('still resolves when both branches are the same value', () => {
      expect(tryEvaluateRuleExpression('(user.roles ? "X" : "X") == "X"', user)).toBe('match');
    });

    it('stays unevaluable when the branches differ', () => {
      expect(tryEvaluateRuleExpression('(user.roles ? "X" : "Y") == "X"', user)).toBe(
        'unevaluable',
      );
    });

    it('stays unevaluable for array branches, which are never the same value', () => {
      expect(walkUngated('user.roles ? user.roles : user.roles', user).resolved).toBe(false);
    });

    it('stays unevaluable when a branch is itself unresolved', () => {
      expect(
        walkUngated('user.roles ? user.department : Arrays.flatten(user.roles)', user).resolved,
      ).toBe(false);
    });
  });

  describe('the chosen branch carries the answer', () => {
    // `>` is allow-listed, so the grammar gate passes, but it gives up unless
    // both operands are numbers or both strings — that branch resolves to nothing.
    const expression = 'user.userType == "EMPLOYEE" ? user.department > 5 : false';

    it('is unevaluable when the chosen branch does not resolve', () => {
      expect(tryEvaluateRuleExpression(expression, user)).toBe('unevaluable');
    });

    it('is unaffected by an unresolved branch it did not choose', () => {
      expect(tryEvaluateRuleExpression(expression, userWith({ userType: 'CONTRACTOR' }))).toBe(
        'no-match',
      );
    });
  });

  describe('nested conditionals', () => {
    const expression =
      '(user.userType == "EMPLOYEE" ? (user.region == "EU" ? "EMEA" : "AMER") : "EXTERNAL") == user.division';

    it('resolves through the inner conditional', () => {
      expect(tryEvaluateRuleExpression(expression, user)).toBe('match');
      expect(tryEvaluateRuleExpression(expression, userWith({ region: 'US' }))).toBe('no-match');
    });

    it('resolves through the outer alternate', () => {
      const external = userWith({ userType: 'CONTRACTOR', division: 'EXTERNAL' });
      expect(tryEvaluateRuleExpression(expression, external)).toBe('match');
    });
  });

  it('is accepted by the grammar gate only when every part is supported', () => {
    expect(gateAccepts('user.userType == "EMPLOYEE" ? "a" : "b"')).toBe(true);
    // The alternate is a bare identifier — not a shape this module models.
    expect(gateAccepts('user.userType == "EMPLOYEE" ? "a" : department')).toBe(false);
    // The test is an array literal.
    expect(gateAccepts('["a"] ? "a" : "b"')).toBe(false);
  });
});

// ===========================================================================
// isMemberOfGroupNameRegex — answered by the linear-time engine, not refused.
// A `RegExp` built from a tenant pattern is a backtracking lever pointed at the
// panel's only thread, so `shared/rules/safeRegex` runs the pattern in linear
// time instead, and says so explicitly when it will not run one (ADR-0002).
// ===========================================================================

describe('isMemberOfGroupNameRegex', () => {
  const user: OktaUser = {
    id: '00uFAKEuser00001',
    status: 'ACTIVE',
    profile: {
      login: 'ada@example.com',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      department: 'Engineering',
    },
  };

  /** The user's complete membership set, as the group-context option requires. */
  const groups = [
    { id: '00gFAKEgroup0001', name: 'SecOps-Alpha' },
    { id: '00gFAKEgroup0002', name: 'Engineering' },
    { id: '00gFAKEgroup0003', name: 'VPN — Standard' },
  ];

  it('answers match when a group name satisfies the pattern', () => {
    expect(
      tryEvaluateRuleExpressionDetailed('isMemberOfGroupNameRegex("^SecOps-.*")', user, groups),
    ).toEqual({ outcome: 'match' });
  });

  it('answers no-match when none does', () => {
    expect(
      tryEvaluateRuleExpressionDetailed('isMemberOfGroupNameRegex("^Finance-.*")', user, groups),
    ).toEqual({ outcome: 'no-match' });
  });

  it('requires the whole name to match, as Okta does server-side', () => {
    // Java's `matches()`, not `find()`: "X-SecOps-Alpha" is not a member of
    // `SecOps-.*` even though it contains a substring that is.
    const shifted = [{ id: '00gFAKEgroup0009', name: 'X-SecOps-Alpha' }];
    expect(tryEvaluateRuleExpression('isMemberOfGroupNameRegex("SecOps-.*")', user, shifted)).toBe(
      'no-match',
    );
    expect(
      tryEvaluateRuleExpression('isMemberOfGroupNameRegex(".*SecOps-.*")', user, shifted),
    ).toBe('match');
  });

  it('negates cleanly', () => {
    expect(tryEvaluateRuleExpression('!isMemberOfGroupNameRegex("^SecOps-.*")', user, groups)).toBe(
      'no-match',
    );
    expect(
      tryEvaluateRuleExpression('!isMemberOfGroupNameRegex("^Finance-.*")', user, groups),
    ).toBe('match');
  });

  it('declines syntax the safe engine does not implement', () => {
    expect(
      tryEvaluateRuleExpressionDetailed('isMemberOfGroupNameRegex("(?=x)SecOps")', user, groups),
    ).toEqual({ outcome: 'unevaluable', reasonCode: 'regex-unsupported-syntax' });
  });

  it('declines a malformed pattern rather than guessing at it', () => {
    expect(
      tryEvaluateRuleExpressionDetailed('isMemberOfGroupNameRegex("[")', user, groups),
    ).toEqual({ outcome: 'unevaluable', reasonCode: 'regex-unsupported-syntax' });
  });

  it('declines a pattern past the engine’s size cap', () => {
    const overlong = `"${'a'.repeat(MAX_PATTERN_LENGTH + 1)}"`;
    expect(
      tryEvaluateRuleExpressionDetailed(`isMemberOfGroupNameRegex(${overlong})`, user, groups),
    ).toEqual({ outcome: 'unevaluable', reasonCode: 'regex-too-complex' });
  });

  it('stays group-membership-fn without a group list, like its siblings', () => {
    expect(
      tryEvaluateRuleExpressionDetailed('isMemberOfGroupNameRegex("^SecOps-.*")', user),
    ).toEqual({ outcome: 'unevaluable', reasonCode: 'group-membership-fn' });
  });

  describe('a group name the engine cannot read', () => {
    /** Past `MAX_INPUT_LENGTH`, so matching it declines rather than answering. */
    const overCap = { id: '00gFAKEgroup0004', name: 'Z'.repeat(MAX_INPUT_LENGTH + 1) };

    it('still answers match when another name matched', () => {
      // Eager Kleene: a found match is a found match, whatever the rest of the
      // list did.
      expect(
        tryEvaluateRuleExpression('isMemberOfGroupNameRegex("^SecOps-.*")', user, [
          ...groups,
          overCap,
        ]),
      ).toBe('match');
    });

    it('never answers no-match when a name went unchecked', () => {
      // A definite "none of them" is only claimable when every name evaluated.
      expect(
        tryEvaluateRuleExpressionDetailed('isMemberOfGroupNameRegex("^Finance-.*")', user, [
          ...groups,
          overCap,
        ]),
      ).toEqual({ outcome: 'unevaluable', reasonCode: 'regex-too-complex' });
    });
  });
});

// ===========================================================================
// `+` joins two strings — Okta documents `user.firstName + " " + user.lastName`
// — and nothing else: what it does with a null, a number, a boolean or a list is
// not documented, so those decline with `concat-non-string`.
// ===========================================================================
describe('string concatenation with +', () => {
  const user = {
    id: '00uFAKE',
    status: 'ACTIVE',
    profile: {
      firstName: 'Ann',
      lastName: 'Lee',
      employeeNumber: 42,
      active: true,
      roles: ['admin'],
      nothing: null,
    },
  } as unknown as OktaUser;
  const detailed = (expression: string) => tryEvaluateRuleExpressionDetailed(expression, user);
  const value = (expression: string) => walkUngated(expression, user);

  it('joins two strings, and a chain left to right', () => {
    expect(value('user.firstName + user.lastName')).toEqual({ resolved: true, value: 'AnnLee' });
    expect(value('user.firstName + " " + user.lastName')).toEqual({
      resolved: true,
      value: 'Ann Lee',
    });
    expect(value('"<" + user.firstName + "|" + user.lastName + ">"')).toEqual({
      resolved: true,
      value: '<Ann|Lee>',
    });
  });

  it('answers a comparison of a joined name both ways', () => {
    expect(detailed('user.firstName + " " + user.lastName == "Ann Lee"')).toEqual({
      outcome: 'match',
    });
    expect(detailed('user.firstName + user.lastName == "Ann Lee"')).toEqual({
      outcome: 'no-match',
    });
  });

  it('joins inside parentheses and inside a function argument', () => {
    expect(value('user.firstName + (" " + user.lastName)')).toEqual({
      resolved: true,
      value: 'Ann Lee',
    });
    expect(detailed('String.toLowerCase(user.firstName + user.lastName) == "annlee"')).toEqual({
      outcome: 'match',
    });
  });

  it('reads a trailing backslash literally, as Okta’s own XDOMAIN example does', () => {
    expect(value('"XDOMAIN\\" + user.firstName')).toEqual({
      resolved: true,
      value: 'XDOMAIN\\Ann',
    });
  });

  it.each([
    ['a null on the left', 'user.nothing + "x" == "x"'],
    ['an absent attribute, which is null', 'user.absent + "x" == "x"'],
    ['a null literal', 'user.firstName + null == "Ann"'],
    ['a number attribute', 'user.employeeNumber + "x" == "42x"'],
    ['a number literal', 'user.firstName + 1 == "Ann1"'],
    ['two numbers — numeric addition is not supported', '1 + 2 == 3'],
    ['a boolean', 'user.active + "x" == "truex"'],
    ['a list', 'user.roles + "x" == "adminx"'],
  ])('declines %s as concat-non-string', (_, expression) => {
    expect(detailed(expression)).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'concat-non-string',
    });
  });

  it('keeps an operand’s own reason when it is the one that failed', () => {
    expect(detailed('user.lastLogin + "x" == "x"')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'field-not-fetched',
    });
  });

  it('declines a failed join inside a disjunction only where it matters', () => {
    expect(detailed('user.nothing + "x" == "x" || user.firstName == "Ann"')).toEqual({
      outcome: 'match',
    });
    expect(detailed('user.nothing + "x" == "x" && user.firstName == "Bob"')).toEqual({
      outcome: 'no-match',
    });
  });

  it.each(['-', '*', '/', '%'])('leaves %s unsupported', (operator) => {
    expect(detailed(`user.firstName ${operator} "x" == "y"`)).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'unsupported-operator',
    });
  });

  it('never accepts a unary plus', () => {
    expect(detailed('+user.employeeNumber == 42')).toEqual({
      outcome: 'unevaluable',
      reasonCode: 'unsupported-node',
    });
  });
});

// ===========================================================================
// String literals read a backslash the way Okta does: literally (D-175). Okta's
// EL reference returns `XDOMAIN\wchurchill` from `"XDOMAIN\" + …`.
// ===========================================================================
describe('string literals', () => {
  const holder = (employeeNumber: string, title = '') =>
    ({ id: '00uFAKE', profile: { employeeNumber, title } }) as unknown as OktaUser;

  it('compares a backslash as itself, so a DOMAIN\\user login can match', () => {
    expect(tryEvaluateRuleExpression('user.title == "CORP\\jdoe"', holder('1', 'CORP\\jdoe'))).toBe(
      'match',
    );
  });

  it('reads a backslash before the closing quote as the last character', () => {
    const parsed = parseRuleExpression('user.title == "XDOMAIN\\"');
    expect(parsed.ok && parsed.ast.type === 'BinaryExpression').toBe(true);
    expect(tryEvaluateRuleExpression('user.title == "XDOMAIN\\"', holder('1', 'XDOMAIN\\'))).toBe(
      'match',
    );
  });

  it('reads `\\n` as two characters, not a newline', () => {
    expect(tryEvaluateRuleExpression('user.title == "a\\nb"', holder('1', 'a\\nb'))).toBe('match');
  });

  it('reads a single-quoted string, which may hold a double quote', () => {
    expect(tryEvaluateRuleExpression(`user.title == 'say "hi"'`, holder('1', 'say "hi"'))).toBe(
      'match',
    );
  });

  it('reads a doubled quote as one quote, SpEL’s escape', () => {
    expect(tryEvaluateRuleExpression("user.title == 'it''s'", holder('1', "it's"))).toBe('match');
    expect(tryEvaluateRuleExpression('user.title == "say ""hi"""', holder('1', 'say "hi"'))).toBe(
      'match',
    );
  });
});
