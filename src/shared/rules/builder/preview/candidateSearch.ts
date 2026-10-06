/**
 * @module shared/rules/builder/preview/candidateSearch
 * @description Translate a parsed group-rule condition into the candidate set the
 * rule builder's preview fetches: a `GET /api/v1/users?search=` expression, a
 * set of group rosters, the union of the two, or a coded refusal.
 *
 * **The candidates are a superset, never the answer.** Every candidate is
 * decided by `evaluateParsedRule`; the search only bounds who is asked. So the
 * one property this module must hold is soundness: every user the evaluator
 * would call `match` is a candidate. Precision is a cost, not a correctness
 * concern, and where soundness cannot be argued for a clause the clause
 * contributes no constraint (or the whole condition is refused).
 *
 * The translation, clause by clause:
 *
 * | Condition clause                                   | Candidate constraint              |
 * | -------------------------------------------------- | --------------------------------- |
 * | `a AND b AND …`                                    | the conjuncts that translate, ANDed (at least one); every roster conjunct kept as a choice |
 * | `a OR b OR …`                                      | every disjunct translated: searches ORed, rosters merged, a mix as a union — else refused |
 * | `!a`, `not a`, `!=`, `ne`                           | no constraint (`negation`)        |
 * | `user.attr == "s"` (string attribute)              | `profile.attr eq "s"`             |
 * | `user.attr == n` (number / integer attribute)      | `profile.attr eq n`               |
 * | `user.attr == true` (boolean attribute)            | `profile.attr eq true`            |
 * | `user.attr` alone (boolean attribute)              | `profile.attr eq true`            |
 * | `user.attr < n`, `<=`, `>`, `>=` (number attribute) | `profile.attr lt/le/gt/ge n`      |
 * | `String.startsWith(user.attr, "s")` (string attr)  | `profile.attr sw "s"`             |
 * | `String.stringContains(user.attr, "abc")` (string attr, 3+ characters) | `profile.attr co "abc"` |
 * | `user.attr != null` (number, integer, boolean)     | `profile.attr pr`, once `userSearchPresentZeroFalse` is verified |
 * | `user.attr != null` (string)                       | `profile.attr pr`, once `userSearchPresentEmptyString` is verified |
 * | `Arrays.contains(user.arr, "v")` (scalar items)    | `profile.arr eq "v"`, once `userSearchEqMatchesArrayElement` is verified |
 * | `user.status == "ACTIVE"` (no profile `status`)    | `status eq "ACTIVE"`              |
 * | `isMemberOfGroup("00g…")`, `isMemberOfAnyGroup(…)` | the rosters of those groups       |
 * | `isMemberOfGroupName("n")`, `isMemberOfAnyGroupName(…)` | the rosters of every group `profile.name eq "n"` finds, once `groupSearchCoversEveryType` is verified |
 * | `isMemberOfGroupNameStartsWith("n")`               | the rosters of every group `profile.name sw "n"` finds, likewise |
 * | `isMemberOfGroupNameContains("abc")` (3+ characters) | the rosters of every group `profile.name co "abc"` finds, likewise |
 *
 * A literal on the left is mirrored (`5 < user.x` is `user.x > 5`). Everything
 * else is refused with a {@link CandidateWithheldReason}: `String.endsWith`
 * (`ew` is System Log only), a `stringContains` or `…NameContains` literal under
 * three characters (Okta's `co` refuses it), any attribute under a transform
 * (`String.toLowerCase(user.x)` — whether `eq` folds case is unverified, and
 * other transforms have no search operator at all), the other `Arrays.*`
 * functions, and `isMemberOfGroupNameRegex` (no group search matches a regex).
 *
 * **Why `eq`, `sw` and `co` stay sound whatever Okta's case handling.** The
 * evaluator's `==`, `String.startsWith` and `String.stringContains` are
 * case-sensitive. A case-sensitive Okta operator returns exactly the users
 * holding the value; a case-insensitive one returns those plus their case
 * variants. Either set contains every evaluator match, so the translation never
 * consults `userSearchEqCaseSensitivity`. The fact matters only for the
 * *transformed* clauses refused above, where a case-insensitive `eq` would be
 * the superset and a case-sensitive one would not.
 *
 * **Why `pr` is gated.** The evaluator's `user.x != null` holds for every value
 * the user carries, `0`, `false` and `""` included. Okta documents `pr` only as
 * "has a non-empty value", which does not say which of those it counts. So `pr`
 * bounds an "is set" clause only once a live org has answered:
 * `userSearchPresentZeroFalse` for a number or boolean, and
 * `userSearchPresentEmptyString` for a string. Until then the clause is refused
 * (`presence-zero-false-unverified`, `presence-unverified`).
 *
 * **Name-based group functions resolve at read time.** This module cannot list
 * groups, so it emits each argument as a {@link GroupNameQuery}: the group
 * search (`GET /api/v1/groups?search=`) whose results include every group the
 * function can match. The read layer walks that search whole, then the rosters
 * of every group it found. A group search that folds case returns extra groups,
 * never fewer, so the roster union still holds every member of every matching
 * group; the evaluator then decides each user against the real names. The
 * function matches across every group source, so this holds only if the search
 * returns every group type; until `groupSearchCoversEveryType` is verified the
 * functions are refused (`group-search-scope-unverified`).
 *
 * **Status is never narrowed.** Every user search ends in `(status eq "ACTIVE"
 * or … every status)`, the `ask/engines/find` precedent, so the candidate set
 * does not depend on which statuses a bare `search` returns and the step-down
 * can split the matches by status itself. A status clause the condition states
 * is kept.
 *
 * Profile-first resolution is mirrored from the evaluator: `user.x` reads the
 * profile when the user carries `x`, and only otherwise a top-level field from
 * `USER_TOP_LEVEL_FIELDS`. A schema attribute that shares a top-level field's
 * name is therefore refused (`top-level-shadowed`) — no single search covers
 * both halves.
 *
 * Pure: no I/O, no logging. Literals, attribute names and group names are
 * tenant data; they leave here only inside a search string, JSON-quoted (the
 * form Okta's `search` takes for a string, as `ask/engines/find` sends it).
 */

import type jsep from 'jsep';
import { USER_TOP_LEVEL_FIELDS, RULE_NEGATION_OPERATORS } from '../../../ruleEvaluator';
import { userStatusSchema, type OktaUserProfileSchema } from '../../../schemas/okta';
import { RULE_CONDITION_FACTS, type RuleConditionFacts } from '../../ruleConditionFacts';
import {
  asBinaryExpression,
  asCallExpression,
  asLiteral,
  asUnaryExpression,
  attributeNameOf,
  calleeNameOf,
  collectConnectiveOperands,
  connectiveKindOf,
  GROUP_MATCH_BY_FUNCTION,
  type ClauseGroupMatch,
} from '../../clauseShape';

/** Why no candidate set could be built. A code; the sentence is copy. */
export type CandidateWithheldReason =
  /** A negation (`!`, `not`, `!=`, `ne`): its complement is no pinned search. */
  | 'negation'
  /** An attribute read under a transform (`String.toLowerCase(user.x)`, …). */
  | 'transformed-attribute'
  /** `String.endsWith`: `ew` is System Log only. */
  | 'substring-test'
  /** A `stringContains` / `…NameContains` literal under three characters, which `co` refuses. */
  | 'short-substring'
  /** An `Arrays.*` function other than `Arrays.contains`, or one Okta search was verified not to match. */
  | 'array-function'
  /** `Arrays.contains`: whether `eq` matches one element of an array is not verified. */
  | 'array-element-unverified'
  /** A string "is set" clause: what `pr` does with `""` is not verified. */
  | 'presence-unverified'
  /** A string "is set" clause: Okta was verified to keep `""` and leave it out of `pr`. */
  | 'presence-misses-empty'
  /** A number or boolean "is set" clause: whether `pr` returns `0` and `false` is not verified. */
  | 'presence-zero-false-unverified'
  /** A number or boolean "is set" clause: Okta was verified to leave `0` or `false` out of `pr`. */
  | 'presence-misses-zero-false'
  /** A name-based group function: whether a group search returns every group type is not verified. */
  | 'group-search-scope-unverified'
  /** A name-based group function: a group search was verified to miss some group type. */
  | 'group-search-scope-partial'
  /** `isMemberOfGroupNameRegex`: no group search matches a regular expression. */
  | 'group-name-regex'
  /** A group function not called with non-empty string literals of the right arity. */
  | 'group-argument'
  /** The attribute is not in the org's profile schema. */
  | 'unknown-attribute'
  /** The schema type is not one a search compares (string, number, integer, boolean). */
  | 'attribute-type'
  /** The literal does not fit the attribute's type or the operator (`null`, a string `>`, …). */
  | 'literal-type'
  /** The attribute name is not one a search expression can name safely. */
  | 'attribute-name'
  /** A literal holding a control character, unsafe to hand Okta's search parser. */
  | 'literal-unsearchable'
  /** A schema attribute shares its name with a top-level user field. */
  | 'top-level-shadowed'
  /** `user.status` compared with a string that is not an Okta status. */
  | 'unknown-status'
  /** `String.startsWith(user.x, "")`: Okta's `sw ""` is unpinned. */
  | 'empty-prefix'
  /** Any other shape (a ternary, a comparison of two attributes, a literal, …). */
  | 'unsupported-clause';

/** The name-based group matches a group search can bound (every one but the regex). */
export type GroupNameMatch = Exclude<ClauseGroupMatch, 'id' | 'nameRegex'>;

/**
 * One name-based group function argument, as the group search that finds every
 * group it can match: `GET /api/v1/groups?search=<search>`, walked whole.
 */
export interface GroupNameQuery {
  /** Which comparison the evaluator makes against each group's name. */
  readonly match: GroupNameMatch;
  /** The argument, as written. Tenant data: never log. */
  readonly value: string;
  /** The unencoded group `search=` expression. Tenant data: never log. */
  readonly search: string;
}

/** One place a candidate's membership is read from: a group by id, or every group a name search finds. */
export type RosterSource =
  | { readonly kind: 'id'; readonly groupId: string }
  | { readonly kind: 'name'; readonly query: GroupNameQuery };

/** Groups whose members, unioned, hold every candidate: a match is in at least one. */
export type RosterUnion = readonly RosterSource[];

/**
 * The candidate set for a condition.
 *
 * - `search` — every possible match satisfies this user `search=` expression
 *   (unencoded; the caller URL-encodes it).
 * - `rosters` — every possible match is a member of at least one group of
 *   **every** option. Each option is a superset on its own, so a caller may
 *   read whichever it likes, or several and keep the smallest.
 * - `union` — every possible match satisfies `search` **or** is a member of a
 *   group in `rosters`. The caller reads both and unions the rows by user id.
 * - `none` — no superset could be argued; preview needs a group scope
 *   (`useGroupScopedPreview`).
 */
export type CandidateSearch =
  | { readonly kind: 'search'; readonly search: string }
  | { readonly kind: 'rosters'; readonly options: readonly RosterUnion[] }
  | { readonly kind: 'union'; readonly search: string; readonly rosters: RosterUnion }
  | { readonly kind: 'none'; readonly reason: CandidateWithheldReason };

/** A search fragment, with whether it needs parentheses to be combined. */
interface Fragment {
  readonly text: string;
  readonly atomic: boolean;
}

/** One subtree's constraint, before the status clause is appended. */
type Constraint =
  | { readonly kind: 'search'; readonly search: Fragment }
  | { readonly kind: 'rosters'; readonly options: readonly RosterUnion[] }
  | { readonly kind: 'union'; readonly search: Fragment; readonly rosters: RosterUnion }
  | { readonly kind: 'none'; readonly reason: CandidateWithheldReason };

/** What every clause translation reads. */
interface Context {
  readonly schema: OktaUserProfileSchema;
  readonly facts: RuleConditionFacts;
}

/** An attribute name Okta's search can address without quoting (`ask/slots` precedent). */
const ATTRIBUTE_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * A character unsafe inside a search string even when JSON-escaped: C0 and C1
 * controls, DEL, and the Unicode line and paragraph separators.
 */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTER = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;

/**
 * The fewest characters Okta's `co` takes on the Users and Groups APIs. Counted
 * in code points, the smallest of the units Okta could mean, so a literal that
 * passes here passes under any of them.
 */
export const MIN_CONTAINS_LENGTH = 3;

/**
 * Every status a user can hold, ORed, so a bare `search`'s own default never
 * narrows the set.
 */
export const EVERY_STATUS = userStatusSchema.options
  .map((status) => `status eq "${status}"`)
  .join(' or ');

/** Okta's statuses, for checking a `user.status` literal. */
const STATUSES: ReadonlySet<string> = new Set(userStatusSchema.options);

/** Evaluator relational operator → Okta search operator (subject on the left). */
const RELATIONAL_SEARCH_OPERATORS: ReadonlyMap<string, string> = new Map([
  ['<', 'lt'],
  ['<=', 'le'],
  ['>', 'gt'],
  ['>=', 'ge'],
]);

/** The mirror of a relational operator, for a literal written on the left. */
const MIRRORED: ReadonlyMap<string, string> = new Map([
  ['<', '>'],
  ['<=', '>='],
  ['>', '<'],
  ['>=', '<='],
]);

/** Equality operators, matching the evaluator's `EQUALITY_OPERATORS`. */
const EQUALITY = new Set(['==', '===', 'eq']);
/** Inequality operators, matching the evaluator's `INEQUALITY_OPERATORS`. */
const INEQUALITY = new Set(['!=', '!==', 'ne']);

/** Group-name match → the group search operator whose results include every match. */
const GROUP_NAME_OPERATORS: Readonly<Record<GroupNameMatch, string>> = {
  name: 'eq',
  nameStartsWith: 'sw',
  nameContains: 'co',
};

/** The group functions Okta lets take more than one argument. */
const VARIADIC_GROUP_FUNCTIONS: ReadonlySet<string> = new Set([
  'isMemberOfAnyGroup',
  'isMemberOfAnyGroupName',
]);

/** A scalar literal, folding the evaluator's unary minus on a number. */
type Scalar = string | number | boolean | null;

/** The schema's type for an attribute, as the search needs to know it. */
type AttributeType = 'string' | 'number' | 'integer' | 'boolean';

/** How a `user.*` read resolves for search purposes, or why it cannot. */
type Subject =
  | { readonly kind: 'profile'; readonly name: string; readonly type: AttributeType }
  | { readonly kind: 'status' }
  | { readonly kind: 'refused'; readonly reason: CandidateWithheldReason };

/** A profile attribute's declared schema type, the bare `status` field, or a refusal. */
type Declared =
  | { readonly kind: 'profile'; readonly declared: string | null }
  | { readonly kind: 'status' }
  | { readonly kind: 'refused'; readonly reason: CandidateWithheldReason };

const none = (reason: CandidateWithheldReason): Constraint => ({ kind: 'none', reason });

const atom = (text: string): Constraint => ({ kind: 'search', search: { text, atomic: true } });

/** A literal's value, or `undefined` when the node is not a scalar literal. */
function scalarOf(node: jsep.Expression): Scalar | undefined {
  const unary = asUnaryExpression(node);
  if (unary?.operator === '-') {
    const value = asLiteral(unary.argument)?.value;
    return typeof value === 'number' ? -value : undefined;
  }
  const literal = asLiteral(node);
  if (!literal) return undefined;
  const { value } = literal;
  if (value === null) return null;
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? value
    : undefined;
}

/** The schema's declared type for `name`, base block first; `undefined` when not defined. */
function schemaTypeOf(schema: OktaUserProfileSchema, name: string): string | null | undefined {
  for (const properties of [
    schema.definitions?.base?.properties,
    schema.definitions?.custom?.properties,
  ]) {
    if (properties && Object.prototype.hasOwnProperty.call(properties, name)) {
      return properties[name]?.type ?? null;
    }
  }
  return undefined;
}

/** Whether a node is a `user.*` read, a transformed one, or neither. */
function isTransformedRead(node: jsep.Expression): boolean {
  const call = asCallExpression(node);
  if (!call) return false;
  return call.arguments.some(
    (argument) => attributeNameOf(argument) !== undefined || isTransformedRead(argument),
  );
}

/**
 * How a `user.*` read resolves, mirroring the evaluator: the profile first,
 * then — only for a user who does not carry the attribute — a top-level field.
 * The shadowing, unknown and unsafe-name checks every subject shares.
 */
function declaredOf(name: string, schema: OktaUserProfileSchema): Declared {
  const declared = schemaTypeOf(schema, name);
  const topLevel = USER_TOP_LEVEL_FIELDS.has(name);
  if (declared !== undefined && topLevel) return { kind: 'refused', reason: 'top-level-shadowed' };
  if (declared === undefined) {
    return name === 'status'
      ? { kind: 'status' }
      : { kind: 'refused', reason: 'unknown-attribute' };
  }
  if (!ATTRIBUTE_NAME.test(name)) return { kind: 'refused', reason: 'attribute-name' };
  return { kind: 'profile', declared };
}

/** A scalar subject a comparison can search on, or why not. */
function subjectOf(name: string, schema: OktaUserProfileSchema): Subject {
  const resolved = declaredOf(name, schema);
  if (resolved.kind !== 'profile') return resolved;
  const { declared } = resolved;
  if (
    declared === 'string' ||
    declared === 'number' ||
    declared === 'integer' ||
    declared === 'boolean'
  ) {
    return { kind: 'profile', name, type: declared };
  }
  return { kind: 'refused', reason: 'attribute-type' };
}

/** Whether a literal fits an attribute type exactly as the evaluator's `===` compares. */
function fits(value: Scalar, type: AttributeType): boolean {
  switch (type) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
  }
}

/** A literal as Okta's search writes it: JSON for strings, bare for numbers and booleans. */
function searchLiteral(value: string | number | boolean): string {
  return JSON.stringify(value);
}

/** A string's length in code points. */
function codePoints(value: string): number {
  return Array.from(value).length;
}

/**
 * The group search for one name-based group function argument, or why none
 * bounds it. Shared with the preview's group-context check, so the two never
 * disagree about which arguments resolve.
 *
 * @param match - The function's match (`GROUP_MATCH_BY_FUNCTION`).
 * @param value - The argument, a string literal.
 * @returns The query, or the refusal code.
 */
export function groupNameQueryOf(
  match: ClauseGroupMatch,
  value: string,
): GroupNameQuery | CandidateWithheldReason {
  if (match === 'id') return 'group-argument';
  if (match === 'nameRegex') return 'group-name-regex';
  if (value.length === 0) return 'group-argument';
  if (CONTROL_CHARACTER.test(value)) return 'literal-unsearchable';
  if (match === 'nameContains' && codePoints(value) < MIN_CONTAINS_LENGTH) {
    return 'short-substring';
  }
  return {
    match,
    value,
    search: `profile.name ${GROUP_NAME_OPERATORS[match]} ${searchLiteral(value)}`,
  };
}

/** A stable key for a roster source, for de-duplication. */
function sourceKey(source: RosterSource): string {
  return source.kind === 'id' ? `id:${source.groupId}` : `name:${source.query.search}`;
}

/** Sources de-duplicated, first-seen order. */
function distinctSources(sources: readonly RosterSource[]): RosterUnion {
  const seen = new Set<string>();
  return sources.filter((source) => {
    const key = sourceKey(source);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * `user.attr != null`: the attribute holds any value. See the module note for
 * why `pr` is sound for numbers and booleans and gated for strings.
 */
function presence(name: string, { schema, facts }: Context): Constraint {
  const subject = subjectOf(name, schema);
  if (subject.kind === 'refused') return none(subject.reason);
  // Every user has a status: the clause bounds no one.
  if (subject.kind === 'status') return none('unsupported-clause');
  if (subject.type === 'string') {
    const { state } = facts.userSearchPresentEmptyString;
    if (state.status === 'pending') return none('presence-unverified');
    if (state.value === 'present-skips-empty') return none('presence-misses-empty');
  } else {
    const { state } = facts.userSearchPresentZeroFalse;
    if (state.status === 'pending') return none('presence-zero-false-unverified');
    if (!state.value) return none('presence-misses-zero-false');
  }
  return atom(`profile.${subject.name} pr`);
}

/**
 * Why a name-based group function cannot be bounded by a group search under
 * these facts, or `undefined` when it can. Shared with the preview's
 * group-context check.
 *
 * @param facts - The Okta behaviours; `groupSearchCoversEveryType` gates this.
 */
export function groupNameScopeRefusal(
  facts: RuleConditionFacts,
): CandidateWithheldReason | undefined {
  const { state } = facts.groupSearchCoversEveryType;
  if (state.status === 'pending') return 'group-search-scope-unverified';
  return state.value ? undefined : 'group-search-scope-partial';
}

/** `subject <operator> literal`, normalised to subject-on-the-left. */
function comparison(operator: string, name: string, value: Scalar, context: Context): Constraint {
  if (INEQUALITY.has(operator)) return value === null ? presence(name, context) : none('negation');
  const subject = subjectOf(name, context.schema);
  if (subject.kind === 'refused') return none(subject.reason);
  if (value === null) return none('literal-type');
  if (typeof value === 'string' && CONTROL_CHARACTER.test(value)) {
    return none('literal-unsearchable');
  }

  if (subject.kind === 'status') {
    if (!EQUALITY.has(operator) || typeof value !== 'string') return none('literal-type');
    if (!STATUSES.has(value)) return none('unknown-status');
    return atom(`status eq ${searchLiteral(value)}`);
  }

  if (!fits(value, subject.type)) return none('literal-type');
  if (EQUALITY.has(operator)) return atom(`profile.${subject.name} eq ${searchLiteral(value)}`);

  const relational = RELATIONAL_SEARCH_OPERATORS.get(operator);
  if (!relational) return none('unsupported-clause');
  // The evaluator orders numbers only; a relational test on any other type is
  // unevaluable, so it never matches and needs no candidate.
  if (subject.type !== 'number' && subject.type !== 'integer') return none('literal-type');
  return atom(`profile.${subject.name} ${relational} ${searchLiteral(value)}`);
}

/** A binary comparison clause. */
function binaryClause(binary: jsep.BinaryExpression, context: Context): Constraint {
  const { operator } = binary;
  const isComparison =
    EQUALITY.has(operator) || INEQUALITY.has(operator) || RELATIONAL_SEARCH_OPERATORS.has(operator);
  if (!isComparison) return none('unsupported-clause');

  const leftName = attributeNameOf(binary.left);
  const rightName = attributeNameOf(binary.right);
  if (leftName !== undefined && rightName === undefined) {
    const value = scalarOf(binary.right);
    if (value !== undefined) return comparison(operator, leftName, value, context);
  }
  if (rightName !== undefined && leftName === undefined) {
    const value = scalarOf(binary.left);
    if (value !== undefined) {
      return comparison(MIRRORED.get(operator) ?? operator, rightName, value, context);
    }
  }
  if (isTransformedRead(binary.left) || isTransformedRead(binary.right)) {
    return none(INEQUALITY.has(operator) ? 'negation' : 'transformed-attribute');
  }
  return none(INEQUALITY.has(operator) ? 'negation' : 'unsupported-clause');
}

/** A group-membership call: id rosters, or the groups a name search finds. */
function groupClause(
  name: string,
  match: ClauseGroupMatch,
  call: jsep.CallExpression,
  facts: RuleConditionFacts,
): Constraint {
  if (match === 'nameRegex') return none('group-name-regex');
  const values: string[] = [];
  for (const argument of call.arguments) {
    const value = scalarOf(argument);
    if (typeof value !== 'string' || value.length === 0) return none('group-argument');
    values.push(value);
  }
  const arityOk = VARIADIC_GROUP_FUNCTIONS.has(name) ? values.length >= 1 : values.length === 1;
  if (!arityOk) return none('group-argument');

  const sources: RosterSource[] = [];
  for (const value of values) {
    if (match === 'id') {
      sources.push({ kind: 'id', groupId: value });
      continue;
    }
    const query = groupNameQueryOf(match, value);
    if (typeof query === 'string') return none(query);
    sources.push({ kind: 'name', query });
  }
  // Checked after the arguments, so a malformed one is named for what it is.
  if (match !== 'id') {
    const scope = groupNameScopeRefusal(facts);
    if (scope) return none(scope);
  }
  return { kind: 'rosters', options: [distinctSources(sources)] };
}

/** `String.startsWith` / `String.stringContains` on a string attribute. */
function stringTestClause(name: string, call: jsep.CallExpression, context: Context): Constraint {
  const [subjectNode, needleNode] = call.arguments;
  if (call.arguments.length !== 2 || !subjectNode || !needleNode) {
    return none('unsupported-clause');
  }
  const attribute = attributeNameOf(subjectNode);
  if (attribute === undefined) {
    return none(isTransformedRead(subjectNode) ? 'transformed-attribute' : 'unsupported-clause');
  }
  const needle = scalarOf(needleNode);
  if (typeof needle !== 'string') return none('literal-type');
  const contains = name === 'String.stringContains';
  if (contains && codePoints(needle) < MIN_CONTAINS_LENGTH) return none('short-substring');
  if (!contains && needle.length === 0) return none('empty-prefix');
  if (CONTROL_CHARACTER.test(needle)) return none('literal-unsearchable');

  const subject = subjectOf(attribute, context.schema);
  if (subject.kind === 'refused') return none(subject.reason);
  if (subject.kind === 'status' || subject.type !== 'string') return none('attribute-type');
  return atom(`profile.${subject.name} ${contains ? 'co' : 'sw'} ${searchLiteral(needle)}`);
}

/**
 * `Arrays.contains(user.arr, literal)` → `profile.arr eq literal`, only once
 * `userSearchEqMatchesArrayElement` is verified true.
 */
function arrayContainsClause(call: jsep.CallExpression, { schema, facts }: Context): Constraint {
  const [subjectNode, needleNode] = call.arguments;
  if (call.arguments.length !== 2 || !subjectNode || !needleNode) {
    return none('unsupported-clause');
  }
  const attribute = attributeNameOf(subjectNode);
  if (attribute === undefined) {
    return none(isTransformedRead(subjectNode) ? 'transformed-attribute' : 'unsupported-clause');
  }
  const resolved = declaredOf(attribute, schema);
  if (resolved.kind === 'refused') return none(resolved.reason);
  if (resolved.kind === 'status' || resolved.declared !== 'array') return none('attribute-type');
  const needle = scalarOf(needleNode);
  if (needle === undefined || needle === null) return none('literal-type');
  // `JSON.stringify(Infinity)` is `null`: a non-finite number has no search literal.
  if (typeof needle === 'number' && !Number.isFinite(needle)) return none('literal-type');
  if (typeof needle === 'string' && CONTROL_CHARACTER.test(needle)) {
    return none('literal-unsearchable');
  }
  const { state } = facts.userSearchEqMatchesArrayElement;
  if (state.status === 'pending') return none('array-element-unverified');
  if (!state.value) return none('array-function');
  return atom(`profile.${attribute} eq ${searchLiteral(needle)}`);
}

/** A function-call clause. */
function callClause(call: jsep.CallExpression, context: Context): Constraint {
  const name = calleeNameOf(call);
  if (name === undefined) return none('unsupported-clause');

  const match = GROUP_MATCH_BY_FUNCTION.get(name);
  if (match !== undefined) return groupClause(name, match, call, context.facts);
  if (name === 'Arrays.contains') return arrayContainsClause(call, context);
  if (name.startsWith('Arrays.')) return none('array-function');
  if (name === 'String.endsWith') return none('substring-test');
  if (name === 'String.startsWith' || name === 'String.stringContains') {
    return stringTestClause(name, call, context);
  }
  return none(isTransformedRead(call) ? 'transformed-attribute' : 'unsupported-clause');
}

/** A bare `user.flag` standing as a clause: true only when the boolean is `true`. */
function bareReadClause(name: string, schema: OktaUserProfileSchema): Constraint {
  const subject = subjectOf(name, schema);
  if (subject.kind === 'refused') return none(subject.reason);
  // A bare string or number is truthy for many values; only a boolean pins one.
  if (subject.kind === 'status' || subject.type !== 'boolean') return none('attribute-type');
  return atom(`profile.${subject.name} eq true`);
}

/** A fragment ready to sit beside others under `and`/`or`. */
function grouped(fragment: Fragment): string {
  return fragment.atomic ? fragment.text : `(${fragment.text})`;
}

/** Join fragments under one connective; a single fragment passes through. */
function joinFragments(fragments: readonly Fragment[], connective: 'and' | 'or'): Fragment {
  if (fragments.length === 1 && fragments[0]) return fragments[0];
  return { text: fragments.map(grouped).join(` ${connective} `), atomic: false };
}

/**
 * AND: the conjuncts that translate. The candidate set may be wider than the
 * condition — a dropped conjunct only widens it — but never narrower.
 *
 * Roster conjuncts win over search ones, and every roster conjunct is kept as
 * an option. The preview walks each referenced group's members anyway, to give
 * the evaluator its group context, so a roster costs no extra walk where a
 * search beside it would; and with every option read the caller keeps the one
 * that came back smallest — a measured count, not a forecast. Without a
 * roster, the searches are ANDed; failing that, the first union stands.
 */
function conjunction(operands: readonly Constraint[]): Constraint {
  const translated = operands.filter((operand) => operand.kind !== 'none');
  if (translated.length === 0) {
    const first = operands.find((operand) => operand.kind === 'none');
    return first ?? none('unsupported-clause');
  }
  const options = translated.flatMap((operand) =>
    operand.kind === 'rosters' ? operand.options : [],
  );
  if (options.length > 0) return { kind: 'rosters', options };
  const searches = translated.flatMap((operand) =>
    operand.kind === 'search' ? [operand.search] : [],
  );
  if (searches.length > 0) return { kind: 'search', search: joinFragments(searches, 'and') };
  return translated[0] ?? none('unsupported-clause');
}

/** The option naming the fewest groups — the one a roster disjunct contributes to a union. */
function fewestSources(options: readonly RosterUnion[]): RosterUnion {
  let best: RosterUnion = [];
  for (const option of options) {
    if (best.length === 0 || option.length < best.length) best = option;
  }
  return best;
}

/**
 * OR: every disjunct must translate. Searches are ORed; roster disjuncts
 * contribute one option each, merged; a mix of the two becomes a union, read
 * from both sources. A roster disjunct's match is a member of every option it
 * carries, so contributing any one of them keeps the union a superset.
 */
function disjunction(operands: readonly Constraint[]): Constraint {
  const refused = operands.find((operand) => operand.kind === 'none');
  if (refused) return refused;
  const searches: Fragment[] = [];
  const sources: RosterSource[] = [];
  for (const operand of operands) {
    if (operand.kind === 'search') searches.push(operand.search);
    if (operand.kind === 'union') {
      searches.push(operand.search);
      sources.push(...operand.rosters);
    }
    if (operand.kind === 'rosters') sources.push(...fewestSources(operand.options));
  }
  if (sources.length === 0) return { kind: 'search', search: joinFragments(searches, 'or') };
  const rosters = distinctSources(sources);
  if (searches.length === 0) return { kind: 'rosters', options: [rosters] };
  return { kind: 'union', search: joinFragments(searches, 'or'), rosters };
}

/** The constraint one subtree places on who can match it. */
function constraintOf(node: jsep.Expression, context: Context): Constraint {
  const kind = connectiveKindOf(node);
  if (kind) {
    const operands: jsep.Expression[] = [];
    collectConnectiveOperands(node, kind, operands);
    const translated = operands.map((operand) => constraintOf(operand, context));
    return kind === 'and' ? conjunction(translated) : disjunction(translated);
  }

  const unary = asUnaryExpression(node);
  if (unary && RULE_NEGATION_OPERATORS.has(unary.operator)) return none('negation');

  const binary = asBinaryExpression(node);
  if (binary) return binaryClause(binary, context);

  const call = asCallExpression(node);
  if (call) return callClause(call, context);

  const name = attributeNameOf(node);
  if (name !== undefined) return bareReadClause(name, context.schema);

  return none('unsupported-clause');
}

/** A finished search: the condition's constraint, with every status named. */
function finish(fragment: Fragment): string {
  return `${grouped(fragment)} and (${EVERY_STATUS})`;
}

/**
 * Build the candidate set for a parsed condition.
 *
 * @param ast - A tree from `parseRuleSource` or `parseRuleExpression`. Read-only.
 * @param schema - The org's user-profile schema (`getUserProfileSchema`), the
 *   source of every attribute's type.
 * @param facts - The Okta behaviours a translation rests on; `pr` on a string
 *   and `Arrays.contains` wait on theirs.
 * @returns A superset of the users the condition can match, as a search, group
 *   rosters, or the two unioned, or the reason none could be built.
 */
export function candidateSearch(
  ast: jsep.Expression,
  schema: OktaUserProfileSchema,
  facts: RuleConditionFacts = RULE_CONDITION_FACTS,
): CandidateSearch {
  const constraint = constraintOf(ast, { schema, facts });
  switch (constraint.kind) {
    case 'none':
    case 'rosters':
      return constraint;
    case 'search':
      return { kind: 'search', search: finish(constraint.search) };
    case 'union':
      return { kind: 'union', search: finish(constraint.search), rosters: constraint.rosters };
  }
}
