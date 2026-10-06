/*
 * candidateSearch: the translation table, the refusals, and the one property
 * that makes the preview trustworthy — soundness. For every fake user and every
 * fixture expression, an evaluator `match` must be a user the translated
 * candidate set contains. The set is checked by a tiny SCIM-subset matcher that
 * lives only in this file, run under both case readings of Okta's `eq`/`sw`/`co`
 * (`userSearchEqCaseSensitivity` is pending): the exact reading is the narrowest
 * Okta could be, so passing it is the claim; the folded reading shows the
 * superset survives a case-insensitive search too. Group-name searches run
 * through the same matcher against fake groups, and a name-resolved group
 * context is checked to decide every user exactly as their whole group list
 * would.
 *
 * Fakes only: `00gFAKE…`, `00uFAKE…`, `user@example.com`.
 */
import { describe, expect, it } from 'vitest';
import {
  evaluateParsedRule,
  parseRuleExpression,
  type RuleGroupContext,
} from '../../../ruleEvaluator';
import { userStatusSchema, type OktaUserProfileSchema } from '../../../schemas/okta';
import type { OktaUser, UserStatus } from '../../../types';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
  type SearchPresentEmptyString,
} from '../../ruleConditionFacts';
import { parseRuleSource } from '../../ruleParser';
import {
  candidateSearch,
  type CandidateSearch,
  type RosterSource,
  type RosterUnion,
} from './candidateSearch';
import { groupContextFor, membershipReferences } from './previewInputs';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const G1 = '00gFAKE00000000000G1';
const G2 = '00gFAKE00000000000G2';
const G3 = '00gFAKE00000000000G3';
const G4 = '00gFAKE00000000000G4';

/** Every fake group, with the name Okta would return. G4 differs from G1 by case only. */
const GROUPS: ReadonlyArray<{ readonly id: string; readonly name: string }> = [
  { id: G1, name: 'Fake Engineering' },
  { id: G2, name: 'Fake Sales' },
  { id: G3, name: 'Ops Fake Sales' },
  { id: G4, name: 'fake engineering' },
];
const NAME_OF = new Map(GROUPS.map((group) => [group.id, group.name]));

const schema: OktaUserProfileSchema = {
  definitions: {
    base: {
      properties: {
        login: { type: 'string' },
        email: { type: 'string' },
        firstName: { type: 'string' },
        lastName: { type: 'string' },
        department: { type: 'string' },
        title: { type: 'string' },
        city: { type: 'string' },
        costCenter: { type: 'string' },
      },
    },
    custom: {
      properties: {
        headcount: { type: 'integer' },
        score: { type: 'number' },
        isContractor: { type: 'boolean' },
        roles: { type: 'array' },
        'cost center': { type: 'string' },
      },
    },
  },
};

interface FakeUser {
  readonly user: OktaUser;
  readonly groups: readonly string[];
}

let serial = 0;
function fake(
  status: UserStatus,
  profile: Record<string, unknown>,
  groups: readonly string[],
): FakeUser {
  serial += 1;
  return {
    user: {
      id: `00uFAKE${String(serial).padStart(13, '0')}`,
      status,
      profile: {
        login: `user${serial}@example.com`,
        email: `user${serial}@example.com`,
        firstName: 'Fake',
        lastName: `User${serial}`,
        ...profile,
      },
    },
    groups,
  };
}

const USERS: readonly FakeUser[] = [
  fake(
    'ACTIVE',
    {
      department: 'Engineering',
      title: 'Developer',
      headcount: 42,
      score: 7.5,
      isContractor: true,
      roles: ['admin'],
    },
    [G1],
  ),
  fake(
    'SUSPENDED',
    { department: 'engineering', title: 'Dev Lead', headcount: 3, isContractor: false },
    [G2],
  ),
  fake('STAGED', { department: 'Sales', title: 'Developer' }, [G1, G3]),
  fake(
    'DEPROVISIONED',
    { department: 'Engineering', title: 'Manager', headcount: 100, score: -1 },
    [],
  ),
  fake('ACTIVE', { title: null, headcount: 0, isContractor: true }, [G3]),
  fake('PROVISIONED', { department: 'Sales', title: 'Developer Advocate', score: 10 }, [G2]),
  fake('LOCKED_OUT', { department: 'Engineering ', costCenter: 'CC-9', 'cost center': 'CC-9' }, [
    G1,
  ]),
  fake('PASSWORD_EXPIRED', { department: 'R&D "Labs"', city: 'Zürich' }, []),
  fake('RECOVERY', { department: 'DEV', title: 'dev', headcount: 11, isContractor: false }, [
    G2,
    G3,
  ]),
  fake('ACTIVE', { department: 'Ops', title: '', roles: ['viewer', 'admin'], score: 0 }, [G4]),
];

/** Expressions the translator must turn into a candidate set, under the repo's facts. */
const TRANSLATED: readonly string[] = [
  'user.department == "Engineering"',
  '"Engineering" == user.department',
  'user.department eq "Engineering"',
  'user.department === "Sales"',
  `user.department == 'R&D "Labs"'`,
  'user.city == "Zürich"',
  'user.headcount > 10',
  'user.headcount >= 42',
  '10 < user.headcount',
  'user.headcount < 5',
  'user.headcount <= 3',
  'user.headcount == 42',
  'user.score > -2',
  'user.score < 8',
  'user.isContractor == true',
  'user.isContractor',
  'user.isContractor == false',
  'String.startsWith(user.title, "Dev")',
  'String.stringContains(user.title, "vel")',
  'String.stringContains(user.title, "Dev")',
  'user.status == "ACTIVE"',
  '"SUSPENDED" == user.status',
  'user.department == "Engineering" AND user.headcount > 10',
  'user.department == "Engineering" && String.toLowerCase(user.title) == "developer"',
  'user.department == "Engineering" and !(user.title == "Manager")',
  'user.department == "Engineering" AND user.title != "Manager"',
  'user.department == "Sales" OR user.department == "Engineering"',
  '(user.department == "Sales" or user.isContractor) and user.status == "ACTIVE"',
  'user.department == "Sales" || (user.headcount > 40 && user.status == "DEPROVISIONED")',
  `isMemberOfGroup("${G1}")`,
  `isMemberOfAnyGroup("${G2}", "${G3}")`,
  `isMemberOfGroup("${G1}") AND user.department == "Engineering"`,
  `isMemberOfGroup("${G1}") OR isMemberOfGroup("${G2}")`,
  `(isMemberOfGroup("${G1}") AND user.title == "Developer") OR (isMemberOfGroup("${G3}") AND user.department == "Sales")`,
  `isMemberOfGroup("${G1}") AND isMemberOfAnyGroup("${G2}", "${G3}")`,
  `isMemberOfAnyGroup("${G2}", "${G3}") AND String.toLowerCase(user.title) == "dev"`,
  `isMemberOfGroup("${G1}") OR user.department == "Sales"`,
  `isMemberOfGroup("${G3}") || String.stringContains(user.title, "Lead")`,
  `(user.department == "Sales" OR isMemberOfGroup("${G3}")) AND (user.headcount > 40 OR isMemberOfGroup("${G2}"))`,
  `isMemberOfGroup("${G1}") AND (isMemberOfGroup("${G2}") OR user.isContractor)`,
];

/** Expressions the translator must refuse under the repo's facts, with the reason it gives. */
const REFUSED: ReadonlyArray<readonly [string, string]> = [
  ['!(user.department == "Engineering")', 'negation'],
  ['not user.isContractor', 'negation'],
  ['user.department != "Sales"', 'negation'],
  ['user.department ne "Sales"', 'negation'],
  ['String.toLowerCase(user.department) == "engineering"', 'transformed-attribute'],
  ['String.startsWith(String.toLowerCase(user.title), "dev")', 'transformed-attribute'],
  ['String.stringContains(String.toLowerCase(user.title), "dev")', 'transformed-attribute'],
  ['String.len(user.title) > 3', 'transformed-attribute'],
  ['String.stringContains(user.title, "De")', 'short-substring'],
  ['String.stringContains(user.title, "")', 'short-substring'],
  ['String.stringContains(user.headcount, "424")', 'attribute-type'],
  ['String.endsWith(user.title, "er")', 'substring-test'],
  ['Arrays.contains(user.roles, "admin")', 'array-element-unverified'],
  ['Arrays.contains(user.title, "admin")', 'attribute-type'],
  ['Arrays.isEmpty(user.roles)', 'array-function'],
  ['user.title != null', 'presence-unverified'],
  ['user.headcount != null', 'presence-zero-false-unverified'],
  ['user.isContractor != null', 'presence-zero-false-unverified'],
  ['isMemberOfGroupName("Fake Engineering")', 'group-search-scope-unverified'],
  ['isMemberOfGroupNameContains("Sales")', 'group-search-scope-unverified'],
  [
    `isMemberOfGroup("${G1}") OR isMemberOfGroupNameStartsWith("Fake")`,
    'group-search-scope-unverified',
  ],
  ['user.roles != null', 'attribute-type'],
  ['user.status != null', 'unsupported-clause'],
  ['isMemberOfGroupNameRegex("Fake.*")', 'group-name-regex'],
  ['isMemberOfGroupNameContains("Sa")', 'short-substring'],
  ['isMemberOfGroupName("Fake Sales", "Fake Engineering")', 'group-argument'],
  ['isMemberOfGroupName("")', 'group-argument'],
  ['isMemberOfGroupNameStartsWith(user.department)', 'group-argument'],
  ['isMemberOfGroup(user.department)', 'group-argument'],
  [`isMemberOfGroup("${G1}", "${G2}")`, 'group-argument'],
  [`isMemberOfGroup("${G1}") OR isMemberOfGroupNameRegex("Fake.*")`, 'group-name-regex'],
  ['user.nonexistent == "x"', 'unknown-attribute'],
  ['user.id == "00uFAKE0000000000001"', 'unknown-attribute'],
  ['user.roles == "admin"', 'attribute-type'],
  ['user.title', 'attribute-type'],
  ['String.startsWith(user.headcount, "4")', 'attribute-type'],
  ['user.headcount == "42"', 'literal-type'],
  ['user.department == null', 'literal-type'],
  ['user.department > "A"', 'literal-type'],
  ['user.headcount == 4.5', 'literal-type'],
  ['user.status > "A"', 'literal-type'],
  ['user["cost center"] == "CC-9"', 'attribute-name'],
  ['user.status == "WHATEVER"', 'unknown-status'],
  ['String.startsWith(user.title, "")', 'empty-prefix'],
  [
    'user.department == "Sales" OR String.toLowerCase(user.title) == "dev"',
    'transformed-attribute',
  ],
  ['user.department == user.title', 'unsupported-clause'],
  ['true', 'unsupported-clause'],
  ['user.isContractor ? true : false', 'unsupported-clause'],
  ['!(user.department == "Sales") AND String.toLowerCase(user.title) == "dev"', 'negation'],
];

/** Facts as if a live org had answered each translation gate. */
function withFacts(
  emptyString: SearchPresentEmptyString | null,
  arrayElement: boolean | null,
  zeroFalse: boolean | null = true,
  groupScope: boolean | null = true,
): RuleConditionFacts {
  const verified = <T>(value: T) =>
    ({ status: 'verified', value, verifiedOn: '2026-10-05' }) as const;
  return {
    ...RULE_CONDITION_FACTS,
    userSearchPresentEmptyString: {
      ...RULE_CONDITION_FACTS.userSearchPresentEmptyString,
      state: emptyString === null ? { status: 'pending' } : verified(emptyString),
    },
    userSearchEqMatchesArrayElement: {
      ...RULE_CONDITION_FACTS.userSearchEqMatchesArrayElement,
      state: arrayElement === null ? { status: 'pending' } : verified(arrayElement),
    },
    userSearchPresentZeroFalse: {
      ...RULE_CONDITION_FACTS.userSearchPresentZeroFalse,
      state: zeroFalse === null ? { status: 'pending' } : verified(zeroFalse),
    },
    groupSearchCoversEveryType: {
      ...RULE_CONDITION_FACTS.groupSearchCoversEveryType,
      state: groupScope === null ? { status: 'pending' } : verified(groupScope),
    },
  };
}

/** Every gate open: `pr` keeps `""`, `0` and `false`; `eq` matches an array element; group search covers every type. */
const OPEN = withFacts('present-matches-empty', true);

/** Expressions that translate only once their fact is verified, under {@link OPEN}. */
const TRANSLATED_WHEN_VERIFIED: readonly string[] = [
  'user.headcount != null',
  'null != user.score',
  'user.isContractor != null',
  'isMemberOfGroupName("Fake Engineering")',
  'isMemberOfGroupName("fake engineering")',
  'isMemberOfAnyGroupName("Fake Sales", "Fake Engineering")',
  'isMemberOfGroupNameStartsWith("Fake")',
  'isMemberOfGroupNameContains("Sales")',
  'isMemberOfGroupNameStartsWith("Fake") AND user.headcount > 10',
  '(isMemberOfGroupName("Fake Sales") AND user.title == "Dev Lead") OR String.stringContains(user.title, "Advocate")',
  `isMemberOfGroupNameContains("Sales") AND !isMemberOfGroup("${G2}")`,
  'user.title != null',
  'null != user.department',
  'Arrays.contains(user.roles, "admin")',
  'Arrays.contains(user.roles, "viewer") OR user.isContractor',
];

// ---------------------------------------------------------------------------
// A SCIM-subset matcher: exactly the grammar the translator emits, no more.
// ---------------------------------------------------------------------------

type CaseReading = 'exact' | 'folded';
type Predicate = (record: Record<string, unknown>) => boolean;

/** How the matcher reads the gated operators, as a verified fact would say Okta does. */
interface OktaReading {
  readonly letterCase: CaseReading;
  /** `pr` returns a user whose string value is `""`. */
  readonly presentMatchesEmpty: boolean;
  /** `eq` on an array attribute matches any one element. */
  readonly eqMatchesElement: boolean;
  /** `pr` returns a user whose number is `0` or whose boolean is `false`. */
  readonly presentMatchesZeroFalse: boolean;
}

const TOKEN = /\s*(\(|\)|"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_.]*)/y;

function tokenize(search: string): string[] {
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < search.length) {
    const start = TOKEN.lastIndex;
    const found = TOKEN.exec(search);
    if (!found?.[1]) {
      if (search.slice(start).trim() === '') break;
      throw new Error(`Untokenizable search at ${start}`);
    }
    tokens.push(found[1]);
  }
  return tokens;
}

function compileScim(search: string, reading: OktaReading): Predicate {
  const tokens = tokenize(search);
  let at = 0;
  const peek = (): string | undefined => tokens[at];
  const take = (): string => {
    const token = tokens[at];
    if (token === undefined) throw new Error('Unexpected end of search');
    at += 1;
    return token;
  };

  const fold = (value: unknown): unknown =>
    reading.letterCase === 'folded' && typeof value === 'string' ? value.toLowerCase() : value;

  function attributeOf(path: string): (record: Record<string, unknown>) => unknown {
    if (path === 'status') return (record) => record.status;
    if (path.startsWith('profile.')) {
      const name = path.slice('profile.'.length);
      return (record) => {
        const profile = record.profile as Record<string, unknown>;
        return Object.prototype.hasOwnProperty.call(profile, name) ? profile[name] : undefined;
      };
    }
    throw new Error(`Unknown attribute path ${path}`);
  }

  function literalOf(token: string): unknown {
    if (token === 'true') return true;
    if (token === 'false') return false;
    return JSON.parse(token);
  }

  function isEmpty(value: unknown): boolean {
    if (value === undefined || value === null) return true;
    if (Array.isArray(value)) return value.length === 0;
    if (value === 0 || value === false) return !reading.presentMatchesZeroFalse;
    return value === '' && !reading.presentMatchesEmpty;
  }

  function comparison(): Predicate {
    const read = attributeOf(take());
    const operator = take();
    if (operator === 'pr') return (record) => !isEmpty(read(record));
    const operand = literalOf(take());
    switch (operator) {
      case 'eq':
        return (record) => {
          const value = read(record);
          if (Array.isArray(value)) {
            return reading.eqMatchesElement && value.some((item) => fold(item) === fold(operand));
          }
          return value !== undefined && value !== null && fold(value) === fold(operand);
        };
      case 'sw':
      case 'co':
        return (record) => {
          const value = fold(read(record));
          const needle = fold(operand);
          if (typeof value !== 'string' || typeof needle !== 'string') return false;
          return operator === 'sw' ? value.startsWith(needle) : value.includes(needle);
        };
      case 'gt':
      case 'ge':
      case 'lt':
      case 'le':
        return (record) => {
          const value = read(record);
          if (typeof value !== 'number' || typeof operand !== 'number') return false;
          if (operator === 'gt') return value > operand;
          if (operator === 'ge') return value >= operand;
          if (operator === 'lt') return value < operand;
          return value <= operand;
        };
      default:
        throw new Error(`Operator outside the subset: ${operator}`);
    }
  }

  function factor(): Predicate {
    if (peek() === '(') {
      take();
      const inner = disjunction();
      if (take() !== ')') throw new Error('Unbalanced parentheses');
      return inner;
    }
    return comparison();
  }

  function conjunction(): Predicate {
    const parts = [factor()];
    while (peek() === 'and') {
      take();
      parts.push(factor());
    }
    return (record) => parts.every((part) => part(record));
  }

  function disjunction(): Predicate {
    const parts = [conjunction()];
    while (peek() === 'or') {
      take();
      parts.push(conjunction());
    }
    return (record) => parts.some((part) => part(record));
  }

  const predicate = disjunction();
  if (at !== tokens.length) throw new Error('Trailing tokens in search');
  return predicate;
}

/** Whether a user satisfies a user search, read as Okta would. */
function inSearch(search: string, fakeUser: FakeUser, reading: OktaReading): boolean {
  return compileScim(search, reading)(fakeUser.user as unknown as Record<string, unknown>);
}

/** The fake groups a group search returns, read as Okta would. */
function groupsFound(search: string, reading: OktaReading): readonly string[] {
  const match = compileScim(search, reading);
  return GROUPS.filter((group) => match({ profile: { name: group.name } })).map((g) => g.id);
}

/** The groups one roster source stands for once read. */
function groupsOfSource(source: RosterSource, reading: OktaReading): readonly string[] {
  return source.kind === 'id' ? [source.groupId] : groupsFound(source.query.search, reading);
}

/** Whether a user is a member of at least one group in a roster union. */
function inUnion(union: RosterUnion, fakeUser: FakeUser, reading: OktaReading): boolean {
  return union.some((source) =>
    groupsOfSource(source, reading).some((id) => fakeUser.groups.includes(id)),
  );
}

/** Whether a candidate set contains a user, read as the I/O layer would. */
function contains(candidates: CandidateSearch, fakeUser: FakeUser, reading: OktaReading): boolean {
  switch (candidates.kind) {
    case 'none':
      return true;
    case 'search':
      return inSearch(candidates.search, fakeUser, reading);
    case 'rosters':
      return candidates.options.every((option) => inUnion(option, fakeUser, reading));
    case 'union':
      return (
        inSearch(candidates.search, fakeUser, reading) ||
        inUnion(candidates.rosters, fakeUser, reading)
      );
  }
}

/** The narrowest Okta could be, and the case-folded variant, under the given gates. */
function readingsFor(facts: RuleConditionFacts): readonly OktaReading[] {
  const emptyString = facts.userSearchPresentEmptyString.state;
  const arrayElement = facts.userSearchEqMatchesArrayElement.state;
  const zeroFalse = facts.userSearchPresentZeroFalse.state;
  const base = {
    presentMatchesZeroFalse: zeroFalse.status === 'verified' && zeroFalse.value,
    presentMatchesEmpty:
      emptyString.status === 'verified' && emptyString.value === 'present-matches-empty',
    eqMatchesElement: arrayElement.status === 'verified' && arrayElement.value,
  };
  return [
    { ...base, letterCase: 'exact' },
    { ...base, letterCase: 'folded' },
  ];
}

function parsed(expression: string) {
  const result = parseRuleExpression(expression);
  if (!result.ok) throw new Error(`Fixture failed to parse: ${expression}`);
  return result.ast;
}

/** The user's whole group list, with real names: what Okta's own evaluation sees. */
function groupsOf(fakeUser: FakeUser): RuleGroupContext {
  return fakeUser.groups.map((id) => ({ id, name: NAME_OF.get(id) ?? '' }));
}

const EVERY_STATUS = userStatusSchema.options.map((s) => `status eq "${s}"`).join(' or ');
const searchOf = (constraint: string): string => `${constraint} and (${EVERY_STATUS})`;

function translate(
  expression: string,
  against: OktaUserProfileSchema = schema,
  facts?: RuleConditionFacts,
) {
  return candidateSearch(parsed(expression), against, facts);
}

const id = (groupId: string): RosterSource => ({ kind: 'id', groupId });

// ---------------------------------------------------------------------------
// Soundness
// ---------------------------------------------------------------------------

function expectSound(expression: string, facts: RuleConditionFacts) {
  const ast = parsed(expression);
  const candidates = candidateSearch(ast, schema, facts);
  for (const fakeUser of USERS) {
    const verdict = evaluateParsedRule(ast, { user: fakeUser.user, groups: groupsOf(fakeUser) });
    if (verdict.outcome !== 'match') continue;
    for (const reading of readingsFor(facts)) {
      expect(
        contains(candidates, fakeUser, reading),
        `${fakeUser.user.id} ${reading.letterCase}`,
      ).toBe(true);
    }
  }
}

function matchedBy(expression: string): readonly FakeUser[] {
  const ast = parsed(expression);
  return USERS.filter(
    (fakeUser) =>
      evaluateParsedRule(ast, { user: fakeUser.user, groups: groupsOf(fakeUser) }).outcome ===
      'match',
  );
}

describe('candidateSearch soundness', () => {
  const ALL = [...TRANSLATED, ...REFUSED.map(([expression]) => expression)];

  it.each(ALL)('every evaluator match is a candidate: %s', (expression) => {
    expectSound(expression, RULE_CONDITION_FACTS);
  });

  it.each([...ALL, ...TRANSLATED_WHEN_VERIFIED])(
    'every evaluator match is a candidate with the gates verified open: %s',
    (expression) => {
      expectSound(expression, OPEN);
    },
  );

  it.each(TRANSLATED)('the fixture is not vacuous — someone matches: %s', (expression) => {
    expect(matchedBy(expression).length).toBeGreaterThan(0);
    expect(translate(expression).kind).not.toBe('none');
  });

  it.each(TRANSLATED_WHEN_VERIFIED)(
    'the gated fixture is not vacuous, and translates once verified: %s',
    (expression) => {
      expect(matchedBy(expression).length).toBeGreaterThan(0);
      expect(translate(expression, schema, OPEN).kind).not.toBe('none');
    },
  );

  it('the matcher can exclude: a translated search does not hold every user', () => {
    // Guards the matcher itself — one that accepted everyone would pass soundness trivially.
    const [reading] = readingsFor(OPEN);
    for (const expression of [
      'user.department == "Engineering"',
      'String.stringContains(user.title, "vel")',
      'user.headcount != null',
      `isMemberOfGroup("${G1}") OR user.department == "Sales"`,
      'isMemberOfGroupNameContains("Sales")',
    ]) {
      const held = USERS.filter((fakeUser) =>
        contains(translate(expression, schema, OPEN), fakeUser, reading),
      );
      expect(held.length, expression).toBeGreaterThan(0);
      expect(held.length, expression).toBeLessThan(USERS.length);
    }
  });

  it('the string "is set" gate is load-bearing: a pr that skips "" would miss a match', () => {
    // The last fixture user holds title "" — set, to the evaluator.
    const candidates = translate('user.title != null', schema, OPEN);
    const skipping: OktaReading = {
      letterCase: 'exact',
      presentMatchesEmpty: false,
      eqMatchesElement: true,
      presentMatchesZeroFalse: true,
    };
    const missed = matchedBy('user.title != null').filter(
      (fakeUser) => !contains(candidates, fakeUser, skipping),
    );
    expect(missed.length).toBeGreaterThan(0);
  });

  it('the number and boolean "is set" gate is load-bearing: a pr that skips 0 or false would miss a match', () => {
    const skipping: OktaReading = {
      letterCase: 'exact',
      presentMatchesEmpty: true,
      eqMatchesElement: true,
      presentMatchesZeroFalse: false,
    };
    for (const expression of ['user.headcount != null', 'user.isContractor != null']) {
      const candidates = translate(expression, schema, OPEN);
      const missed = matchedBy(expression).filter(
        (fakeUser) => !contains(candidates, fakeUser, skipping),
      );
      expect(missed.length, expression).toBeGreaterThan(0);
    }
  });

  it('the array gate is load-bearing: an eq that ignores elements would miss a match', () => {
    const candidates = translate('Arrays.contains(user.roles, "admin")', schema, OPEN);
    const scalarOnly: OktaReading = {
      letterCase: 'exact',
      presentMatchesEmpty: true,
      eqMatchesElement: false,
      presentMatchesZeroFalse: true,
    };
    const missed = matchedBy('Arrays.contains(user.roles, "admin")').filter(
      (fakeUser) => !contains(candidates, fakeUser, scalarOnly),
    );
    expect(missed.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Name-resolved group context: decided exactly, not just bounded
// ---------------------------------------------------------------------------

describe('a name-resolved group context', () => {
  const NAME_BASED = TRANSLATED_WHEN_VERIFIED.filter((expression) =>
    expression.includes('GroupName'),
  );

  it.each(NAME_BASED)(
    'decides every user as their whole group list does, under both case readings: %s',
    (expression) => {
      const ast = parsed(expression);
      const references = membershipReferences(ast, OPEN);
      expect(references.contextable).toBe(true);
      for (const reading of readingsFor(OPEN)) {
        // What the read layer builds: each id's roster, and every group each
        // name search found, named as Okta returned it.
        const names = new Map<string, string>();
        const members = new Map<string, ReadonlySet<string>>();
        const groupIds = [...references.groupIds];
        for (const query of references.nameQueries) {
          for (const groupId of groupsFound(query.search, reading)) {
            names.set(groupId, NAME_OF.get(groupId) ?? '');
            groupIds.push(groupId);
          }
        }
        for (const groupId of groupIds) {
          members.set(
            groupId,
            new Set(USERS.filter((u) => u.groups.includes(groupId)).map((u) => u.user.id)),
          );
        }
        for (const fakeUser of USERS) {
          const whole = evaluateParsedRule(ast, {
            user: fakeUser.user,
            groups: groupsOf(fakeUser),
          }).outcome;
          const resolved = evaluateParsedRule(ast, {
            user: fakeUser.user,
            groups: groupContextFor(fakeUser.user.id, members, names),
          }).outcome;
          expect(resolved, `${fakeUser.user.id} ${reading.letterCase}`).toBe(whole);
        }
      }
    },
  );

  it('is withheld for a regex, a short contains, or a computed name', () => {
    for (const expression of [
      'isMemberOfGroupNameRegex("Fake.*")',
      'isMemberOfGroupNameContains("Sa")',
      'isMemberOfGroupName(user.department)',
    ]) {
      expect(membershipReferences(parsed(expression), OPEN).contextable, expression).toBe(false);
    }
  });

  it('is withheld while the group-search scope is unverified, or verified partial', () => {
    const ast = parsed('isMemberOfGroupName("Fake Sales")');
    expect(membershipReferences(ast).contextable).toBe(false);
    expect(membershipReferences(ast, withFacts(null, null, null, false)).contextable).toBe(false);
    expect(membershipReferences(ast, OPEN).contextable).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Translation
// ---------------------------------------------------------------------------

describe('candidateSearch translation', () => {
  it('string equality becomes a JSON-quoted eq, with every status named', () => {
    expect(translate('user.department == "Engineering"')).toEqual({
      kind: 'search',
      search: searchOf('profile.department eq "Engineering"'),
    });
  });

  it('mirrors a literal written on the left', () => {
    expect(translate('"Engineering" == user.department')).toEqual(
      translate('user.department == "Engineering"'),
    );
    expect(translate('10 < user.headcount')).toEqual({
      kind: 'search',
      search: searchOf('profile.headcount gt 10'),
    });
  });

  it('escapes quotes and backslashes through JSON', () => {
    expect(translate(`user.department == 'R&D "Labs"'`)).toEqual({
      kind: 'search',
      search: searchOf('profile.department eq "R&D \\"Labs\\""'),
    });
  });

  it.each([
    ['user.headcount > 10', 'profile.headcount gt 10'],
    ['user.headcount >= 10', 'profile.headcount ge 10'],
    ['user.headcount < 10', 'profile.headcount lt 10'],
    ['user.headcount <= 10', 'profile.headcount le 10'],
    ['user.score > -2', 'profile.score gt -2'],
    ['user.score == 7.5', 'profile.score eq 7.5'],
    ['user.isContractor == true', 'profile.isContractor eq true'],
    ['user.isContractor', 'profile.isContractor eq true'],
    ['user.isContractor eq false', 'profile.isContractor eq false'],
    ['String.startsWith(user.title, "Dev")', 'profile.title sw "Dev"'],
    ['String.stringContains(user.title, "vel")', 'profile.title co "vel"'],
    ['String.stringContains(user.city, "Zür")', 'profile.city co "Zür"'],
    ['user.status == "ACTIVE"', 'status eq "ACTIVE"'],
  ])('%s → %s', (expression, constraint) => {
    expect(translate(expression)).toEqual({ kind: 'search', search: searchOf(constraint) });
  });

  it('translates the gated clauses only once their fact is verified', () => {
    for (const [expression, constraint] of [
      ['user.headcount != null', 'profile.headcount pr'],
      ['null !== user.score', 'profile.score pr'],
      ['user.isContractor != null', 'profile.isContractor pr'],
    ]) {
      expect(translate(expression, schema, OPEN)).toEqual({
        kind: 'search',
        search: searchOf(constraint),
      });
    }
    expect(translate('user.headcount != null', schema, withFacts(null, null, false, null))).toEqual(
      { kind: 'none', reason: 'presence-misses-zero-false' },
    );
    expect(
      translate('isMemberOfGroupName("Fake Sales")', schema, withFacts(null, null, null, false)),
    ).toEqual({ kind: 'none', reason: 'group-search-scope-partial' });
    expect(translate('user.title != null', schema, OPEN)).toEqual({
      kind: 'search',
      search: searchOf('profile.title pr'),
    });
    expect(translate('user.title != null', schema, withFacts('stored-as-absent', null))).toEqual({
      kind: 'search',
      search: searchOf('profile.title pr'),
    });
    expect(translate('user.title != null', schema, withFacts('present-skips-empty', null))).toEqual(
      { kind: 'none', reason: 'presence-misses-empty' },
    );
    expect(translate('Arrays.contains(user.roles, "admin")', schema, OPEN)).toEqual({
      kind: 'search',
      search: searchOf('profile.roles eq "admin"'),
    });
    expect(
      translate('Arrays.contains(user.roles, "admin")', schema, withFacts(null, false)),
    ).toEqual({ kind: 'none', reason: 'array-function' });
  });

  it('ANDs the conjuncts that translate and drops the rest', () => {
    expect(translate('user.department == "Engineering" AND user.headcount > 10')).toEqual({
      kind: 'search',
      search: searchOf('(profile.department eq "Engineering" and profile.headcount gt 10)'),
    });
    expect(
      translate('user.department == "Engineering" && String.toLowerCase(user.title) == "x"'),
    ).toEqual({ kind: 'search', search: searchOf('profile.department eq "Engineering"') });
  });

  it('ORs disjuncts, nesting under AND with parentheses', () => {
    expect(
      translate('(user.department == "Sales" or user.isContractor) and user.status == "ACTIVE"'),
    ).toEqual({
      kind: 'search',
      search: searchOf(
        '((profile.department eq "Sales" or profile.isContractor eq true) and status eq "ACTIVE")',
      ),
    });
  });

  it('turns id-based group clauses into rosters', () => {
    expect(translate(`isMemberOfGroup("${G1}")`)).toEqual({
      kind: 'rosters',
      options: [[id(G1)]],
    });
    expect(translate(`isMemberOfAnyGroup("${G2}", "${G3}", "${G2}")`)).toEqual({
      kind: 'rosters',
      options: [[id(G2), id(G3)]],
    });
  });

  it('turns name-based group clauses into group searches', () => {
    expect(translate('isMemberOfGroupName("Fake Sales")', schema, OPEN)).toEqual({
      kind: 'rosters',
      options: [
        [
          {
            kind: 'name',
            query: { match: 'name', value: 'Fake Sales', search: 'profile.name eq "Fake Sales"' },
          },
        ],
      ],
    });
    expect(translate('isMemberOfGroupNameStartsWith("Fake")', schema, OPEN)).toMatchObject({
      options: [[{ kind: 'name', query: { search: 'profile.name sw "Fake"' } }]],
    });
    expect(translate('isMemberOfGroupNameContains("Sal")', schema, OPEN)).toMatchObject({
      options: [[{ kind: 'name', query: { search: 'profile.name co "Sal"' } }]],
    });
    expect(translate(`isMemberOfAnyGroupName('A "q"', "Fake Sales")`, schema, OPEN)).toMatchObject({
      options: [
        [
          { kind: 'name', query: { search: 'profile.name eq "A \\"q\\""' } },
          { kind: 'name', query: { search: 'profile.name eq "Fake Sales"' } },
        ],
      ],
    });
  });

  it('under AND, keeps the rosters and drops a search beside them: the rosters are walked anyway', () => {
    expect(translate(`isMemberOfGroup("${G1}") AND user.department == "Engineering"`)).toEqual({
      kind: 'rosters',
      options: [[id(G1)]],
    });
  });

  it('keeps every roster conjunct as an option, for the reader to pick the smallest', () => {
    expect(translate(`isMemberOfAnyGroup("${G2}", "${G3}") AND isMemberOfGroup("${G1}")`)).toEqual({
      kind: 'rosters',
      options: [[id(G2), id(G3)], [id(G1)]],
    });
  });

  it('merges roster disjuncts under OR, each contributing its fewest-group option', () => {
    expect(translate(`isMemberOfGroup("${G1}") OR isMemberOfGroup("${G2}")`)).toEqual({
      kind: 'rosters',
      options: [[id(G1), id(G2)]],
    });
    expect(
      translate(
        `(isMemberOfGroup("${G1}") AND user.title == "Developer") OR (isMemberOfGroup("${G3}") AND user.department == "Sales")`,
      ),
    ).toEqual({ kind: 'rosters', options: [[id(G1), id(G3)]] });
    expect(
      translate(
        `(isMemberOfAnyGroup("${G2}", "${G3}") AND isMemberOfGroup("${G1}")) OR isMemberOfGroup("${G4}")`,
      ),
    ).toEqual({ kind: 'rosters', options: [[id(G1), id(G4)]] });
  });

  it('unions a search and rosters when an OR mixes attribute and group clauses', () => {
    expect(translate(`isMemberOfGroup("${G1}") OR user.department == "Sales"`)).toEqual({
      kind: 'union',
      search: searchOf('profile.department eq "Sales"'),
      rosters: [id(G1)],
    });
    expect(
      translate(
        `user.department == "Sales" OR isMemberOfGroup("${G2}") OR user.headcount > 40 OR isMemberOfGroup("${G2}")`,
      ),
    ).toEqual({
      kind: 'union',
      search: searchOf('(profile.department eq "Sales" or profile.headcount gt 40)'),
      rosters: [id(G2)],
    });
  });

  it('under AND, prefers rosters over a union, and a search over a union', () => {
    expect(
      translate(`isMemberOfGroup("${G1}") AND (isMemberOfGroup("${G2}") OR user.isContractor)`),
    ).toEqual({ kind: 'rosters', options: [[id(G1)]] });
    expect(
      translate(`user.headcount > 1 AND (isMemberOfGroup("${G2}") OR user.isContractor)`),
    ).toEqual({ kind: 'search', search: searchOf('profile.headcount gt 1') });
  });

  it('reads a spanned tree from parseRuleSource the same way', () => {
    const expression = 'user.department == "Engineering" AND user.headcount > 10';
    const source = parseRuleSource(expression);
    if (!source.ok) throw new Error('fixture failed to parse');
    expect(candidateSearch(source.ast, schema)).toEqual(translate(expression));
  });
});

// ---------------------------------------------------------------------------
// Refusals
// ---------------------------------------------------------------------------

describe('candidateSearch refusals', () => {
  it.each(REFUSED)('%s → none (%s)', (expression, reason) => {
    expect(translate(expression)).toEqual({ kind: 'none', reason });
  });

  it('refuses a schema attribute that shadows a top-level field', () => {
    const shadowing: OktaUserProfileSchema = {
      definitions: { custom: { properties: { status: { type: 'string' } } } },
    };
    expect(translate('user.status == "ACTIVE"', shadowing)).toEqual({
      kind: 'none',
      reason: 'top-level-shadowed',
    });
  });

  it('refuses a literal carrying a control character', () => {
    expect(translate('user.department == "a\u0001b"')).toEqual({
      kind: 'none',
      reason: 'literal-unsearchable',
    });
    expect(translate('String.stringContains(user.title, "ab\u0001c")')).toEqual({
      kind: 'none',
      reason: 'literal-unsearchable',
    });
    expect(translate('isMemberOfGroupName("a\u0001b")')).toEqual({
      kind: 'none',
      reason: 'literal-unsearchable',
    });
  });

  it('refuses C1 controls and the Unicode line and paragraph separators', () => {
    for (const literal of ['a\u0085b', 'a\u009Fb', 'a\u2028b', 'a\u2029b']) {
      expect(translate(`user.department == "${literal}"`), JSON.stringify(literal)).toEqual({
        kind: 'none',
        reason: 'literal-unsearchable',
      });
    }
  });

  it('refuses a non-finite number on every number path, which JSON would write as null', () => {
    for (const expression of [
      'Arrays.contains(user.roles, 1e999)',
      'Arrays.contains(user.roles, -1e999)',
      'user.score == 1e999',
      'user.score > 1e999',
      'user.score < -1e999',
      'user.headcount >= 1e999',
    ]) {
      expect(translate(expression, schema, OPEN), expression).toEqual({
        kind: 'none',
        reason: 'literal-type',
      });
    }
  });

  it('counts a contains literal in code points, not UTF-16 units', () => {
    // Two astral characters are four UTF-16 units but two code points.
    expect(translate('String.stringContains(user.title, "😀😀")')).toEqual({
      kind: 'none',
      reason: 'short-substring',
    });
  });

  it('refuses an attribute the schema gives no type', () => {
    const untyped: OktaUserProfileSchema = {
      definitions: { custom: { properties: { mystery: {} } } },
    };
    expect(translate('user.mystery == "x"', untyped)).toEqual({
      kind: 'none',
      reason: 'attribute-type',
    });
  });
});
