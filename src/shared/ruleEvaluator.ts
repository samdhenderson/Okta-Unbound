/**
 * @module shared/ruleEvaluator
 * @description Best-effort client-side evaluator for Okta group-rule expressions.
 *
 * Syntax is parsed by [`jsep`](https://github.com/EricSmekens/jsep) — an
 * AST-only expression parser that performs no evaluation and generates no code,
 * configured for Okta's dialect in `shared/rules/ruleParser`.
 * **Semantics are ours**: the AST is walked against an explicit allow-list of
 * operators and Okta Expression Language functions ({@link SUPPORTED_FUNCTIONS}).
 * Anything outside that allow-list resolves to "unevaluable" — never to a guess,
 * and never to `eval`/`new Function` (which the MV3 extension CSP forbids anyway).
 * Rule expressions come from the Okta API and are treated as untrusted input.
 *
 * Three-valued (Kleene) logic is used throughout: an operand the evaluator cannot
 * resolve poisons only the parts of the expression that actually depend on it, so
 * `unresolvable || true` is still `true` and `unresolvable && false` is still
 * `false`. This is what lets {@link tryEvaluateRuleExpression} promise it will
 * never answer `no-match` when it merely failed to understand the expression.
 *
 * Group-membership functions are answered only against a caller-supplied group
 * list ({@link GROUP_MEMBERSHIP_FUNCTIONS}); the regex variant runs its
 * tenant-authored pattern through the linear-time engine in
 * `shared/rules/safeRegex` rather than a `RegExp` (ADR-0002). App-context
 * (`app.*`) expressions cannot be resolved client-side at all.
 *
 * Parsing is memoised in a bounded, FIFO-evicting cache; cached ASTs are shared
 * across calls and users, so both walks treat them as strictly read-only. There
 * is no boolean entry point: a two-valued API collapses "did not match" into
 * "could not tell", which membership attribution would read as a manual add.
 *
 * @see {@link tryEvaluateRuleExpression} — the three-outcome API new code should use.
 * @see {@link tryEvaluateRuleExpressionDetailed} — same outcomes, plus the reason code.
 */

import type jsep from 'jsep';
import { createLogger } from './utils/logger';
import {
  MAX_EXPRESSION_LENGTH,
  WORD_OPERATOR_SYMBOL,
  WORD_UNARY_OPERATORS,
  operatorSymbol,
  isBraceList,
  isElvisExpression,
  type ElvisExpression,
  parseOktaExpression,
} from './rules/ruleParser';
import { compileSafeRegex, matchCompiled, type SafeRegexDeclineReason } from './rules/safeRegex';
import type { OktaUser } from './types';

const log = createLogger('RuleEvaluator');

/**
 * Every unary *negation* operator this evaluator understands, symbolic and word
 * forms. Unary minus is handled separately, and only for a numeric literal.
 *
 * Exported so `shared/rules/explainExpression` recognises the same negations: a
 * missed negation is a description that says the opposite of the rule.
 */
export const RULE_NEGATION_OPERATORS: ReadonlySet<string> = new Set(['!', ...WORD_UNARY_OPERATORS]);

/** Module-internal alias of {@link RULE_NEGATION_OPERATORS}. */
const NEGATION_OPERATORS = RULE_NEGATION_OPERATORS;

/** A scalar an expression operand can resolve to. */
type ExprScalar = string | number | boolean | null;

/**
 * A value an expression operand can resolve to.
 *
 * Arrays are modelled because Okta allows a multi-valued profile attribute in a
 * group-rule condition, and a joined `String(raw)` would answer confidently
 * wrong. They are one level deep and scalar-valued; a nested array is a shape
 * Okta's rule surface does not produce and this module does not guess at.
 */
type ExprValue = ExprScalar | readonly ExprScalar[];

/**
 * A value an expression operand can resolve to — the public alias of the
 * evaluator's internal operand type.
 *
 * Values come from the user's Okta profile, so they are PII: render them, never
 * log them. A multi-valued attribute resolves to a real array, never a joined
 * string, so a surface must format it as a list rather than `String(value)`.
 */
export type RuleExprValue = ExprValue;

/**
 * Why the evaluator declined to answer — the payload behind an `unevaluable`
 * outcome, and behind a `not-evaluated` clause in the explainer.
 *
 * Every code is a **non-sensitive constant**: reason codes are safe to log,
 * expression text and resolved values are not.
 *
 * - `empty` — the expression was empty or whitespace-only.
 * - `too-long` — longer than {@link MAX_EXPRESSION_LENGTH}; rejected before parsing.
 * - `parse-error` — jsep could not parse it.
 * - `unsupported-operator` — a binary operator outside {@link SUPPORTED_BINARY_OPERATORS}
 *   (`-`, `*`, `/`, `%`), or a unary minus whose argument is not a numeric literal
 *   (`-user.x`, `-(expr)`, `-"a"`).
 * - `concat-non-string` — a `+` whose two operands did not both resolve to strings
 *   (a `null`, a number, a boolean or a list on either side). Okta documents `+`
 *   only as string concatenation; what its Java/SpEL runtime does with anything
 *   else is not documented, so it is declined rather than guessed.
 * - `group-membership-fn` — a {@link GROUP_MEMBERSHIP_FUNCTIONS} call made without
 *   a {@link RuleGroupContext}; answering it needs the user's full group list.
 * - `regex-unsupported-syntax` — `isMemberOfGroupNameRegex` was given a pattern the
 *   safe engine does not implement (lookaround, a backreference, `{n,m}`) or cannot
 *   parse at all. Declined, never approximated.
 * - `regex-too-complex` — the pattern or a group name is past one of the engine's
 *   hard caps (length, state count, step budget), so the check did not run.
 * - `unknown-fn` — a call outside {@link SUPPORTED_FUNCTIONS}.
 * - `fn-arity` — an allow-listed function called with the wrong argument count,
 *   fewer than a variadic function's minimum (`String.join` with no string), or
 *   (for `String.stringSwitch`) trailing arguments that do not come in complete
 *   key/value pairs.
 * - `unsupported-node` — a node shape we do not model (non-`user.*` member
 *   access, a non-string-literal or nested computed key (`user[x]`,
 *   `user["a"]["b"]`), a bare identifier, `this`, a regex literal, a
 *   `Compound`, a list written in square brackets (`[1, 2]` — Okta writes
 *   lists in braces), a list literal nested in a list literal, …).
 * - `operand-type` — allow-listed grammar, but an operand's runtime type is
 *   outside what the operator or function accepts (`user.department > 5`,
 *   `String.startsWith(user.employeeNumber, "4")`, an object-valued attribute).
 * - `negation-operand-type` — `!` applied to a string, number or list
 *   (`!user.department`). SpEL converts or throws and Okta does not say which, so
 *   no verdict is given.
 * - `negated-null` — `!` applied to a user's missing value (`!user.costCenter` on a
 *   user with none). SpEL's `!` throws on `null`; Okta reports nothing and does not
 *   match the user (ADR-0004 §4). This is a **verdict**, not a decline: it is the
 *   clause-level reason, and the rule as a whole resolves `no-match`.
 * - `field-not-fetched` —`user.<attribute>` names a **top-level** Okta user field
 *   ({@link USER_TOP_LEVEL_FIELDS}) that this response did not carry: a fact about
 *   our request, never about the org, so it declines. An attribute absent from the
 *   *profile* is a different fact — it is `null`, the only way Okta reports "no
 *   value" — and resolves rather than declining (ADR-0004).
 * - `not-a-boolean` — fully resolved, but not to a boolean, so it is not a
 *   condition (`user.department`, `"Engineering"`).
 * - `index-out-of-range` — an index (`x[n]`, `Arrays.get(x, n)`) is negative or
 *   past the list's last item. Okta does not document what it answers there.
 * - `index-not-integer` — an index that is not a whole number (`x[1.5]`).
 * - `index-on-null` — an index into a value that is `null` — an attribute the
 *   user holds no value for. Okta does not document what it answers there.
 * - `walk-failed` — the walk threw (a pathologically nested expression can
 *   exhaust the stack).
 */
export type RuleUnevaluableReason =
  | 'empty'
  | 'too-long'
  | 'parse-error'
  | 'unsupported-operator'
  | 'concat-non-string'
  | 'group-membership-fn'
  | 'regex-unsupported-syntax'
  | 'regex-too-complex'
  | 'unknown-fn'
  | 'fn-arity'
  | 'unsupported-node'
  | 'operand-type'
  | 'negation-operand-type'
  | 'negated-null'
  | 'field-not-fetched'
  | 'not-a-boolean'
  | 'index-out-of-range'
  | 'index-not-integer'
  | 'index-on-null'
  | 'walk-failed';

/**
 * One group the user belongs to, as the `isMemberOf*` functions need to see it.
 *
 * Both fields are required because the two families of membership function ask
 * different questions of the same list: `isMemberOfGroup` matches on `id`, and
 * every `…Name*` variant matches on `name`.
 */
export interface RuleGroupContextEntry {
  /** Okta group id, matched by the id-taking functions. */
  readonly id: string;
  /** Group display name, matched by the name-taking functions. **Untrusted.** */
  readonly name: string;
}

/**
 * The user's resolved group memberships — **every** group they are in.
 *
 * The list must be complete or the answers are wrong: membership functions answer
 * in both directions, so an unlisted group becomes a confident `false`. The
 * intended source is `GET /api/v1/users/{id}/groups`. Omit the option entirely
 * rather than passing a subset — absent leaves the functions unevaluable.
 */
export type RuleGroupContext = readonly RuleGroupContextEntry[];

/**
 * Everything the evaluation walk needs, as an object rather than positional
 * arguments.
 */
export interface RuleEvaluationOptions {
  /** The user whose profile `user.<attribute>` reads resolve against. */
  readonly user: OktaUser;
  /**
   * The user's complete group list, enabling the `isMemberOf*` functions.
   *
   * Omitted, those functions remain unevaluable (`group-membership-fn`). See
   * {@link RuleGroupContext} for why a partial list is worse than none at all.
   */
  readonly groups?: RuleGroupContext;
}

/**
 * Internal evaluation options: {@link RuleEvaluationOptions} plus an optional
 * observer that captures *why* a node could not be resolved.
 *
 * The observer receives reason codes only — never expression text, never
 * resolved values.
 */
interface EvaluationWalkOptions extends RuleEvaluationOptions {
  readonly onUnresolved?: (reason: RuleUnevaluableReason) => void;
}

/** Internal grammar-walk options. Same observer contract as {@link EvaluationWalkOptions}. */
interface GrammarWalkOptions {
  readonly onUnsupported?: (reason: RuleUnevaluableReason) => void;
  /**
   * Whether a {@link RuleGroupContext} will be available at evaluation time.
   *
   * The grammar gate answers "can this be resolved client-side at all", and for
   * the `isMemberOf*` functions that now depends on whether the caller holds the
   * user's group list. The gate and the evaluation walk must agree, or an
   * expression would pass support and then fail to resolve.
   */
  readonly hasGroupContext?: boolean;
}

/**
 * Sentinel for "this sub-expression cannot be resolved client-side". Distinct
 * from `false` and from `null`; the three are never conflated.
 */
const UNRESOLVED: unique symbol = Symbol('unresolved');
type Unresolved = typeof UNRESOLVED;

/**
 * Thrown by the walk where SpEL's own evaluation throws (`!` over `null`), and
 * caught where the walk ends or where an unresolved sibling makes the outcome
 * unknowable. Not `false` and not `UNRESOLVED`: a throw ends the whole
 * expression, so a later `|| true` cannot rescue it (ADR-0004 §4).
 */
const THROWN: unique symbol = Symbol('thrown');

/** Result of evaluating a node: a concrete value, or {@link UNRESOLVED}. */
type EvalResult = ExprValue | Unresolved;

/** Whether the three-valued evaluator failed to resolve a node. */
function isUnresolved(result: EvalResult): result is Unresolved {
  return result === UNRESOLVED;
}

// ---------------------------------------------------------------------------
// Allow-lists
// ---------------------------------------------------------------------------

/** Every word spelling of an operator symbol (`and`, `AND`, `And`, … for `&&`). */
const wordsFor = (symbol: string): string[] =>
  [...WORD_OPERATOR_SYMBOL].filter(([, means]) => means === symbol).map(([word]) => word);

/** Equality operators, including SpEL's `eq` word form in every spelling. */
const EQUALITY_OPERATORS = new Set(['==', '===', ...wordsFor('==')]);
/** Inequality operators, including Okta's `ne` word form. */
const INEQUALITY_OPERATORS = new Set(['!=', '!==', ...wordsFor('!=')]);
/** Ordering operators. Only applied when both operands are numbers or both are strings. */
const RELATIONAL_OPERATORS = new Set(
  ['<', '>', '<=', '>='].flatMap((symbol) => [symbol, ...wordsFor(symbol)]),
);
/** Boolean conjunction, including Okta's word forms. */
const AND_OPERATORS = new Set(['&&', ...wordsFor('&&')]);
/** Boolean disjunction, including Okta's word forms. */
const OR_OPERATORS = new Set(['||', ...wordsFor('||')]);
/**
 * String concatenation. Okta documents `+` for joining strings
 * (`user.firstName + " " + user.lastName`); it is applied only when both
 * operands are strings — numeric addition is not supported.
 */
const CONCAT_OPERATORS = new Set(['+']);

/**
 * The boolean connectives, symbolic and word forms.
 *
 * Exported because a rule condition's clauses are exactly the leaves reached by
 * descending through these; `shared/rules/explainExpression` splits on this set
 * rather than restating it.
 */
export const RULE_CONNECTIVE_OPERATORS: ReadonlySet<string> = new Set([
  ...AND_OPERATORS,
  ...OR_OPERATORS,
]);

/**
 * The conjunctive connectives alone.
 *
 * A rule's independently-reportable requirements are the leaves reached by
 * descending through these and stopping at a disjunction, whose parts are
 * alternatives rather than requirements.
 */
export const RULE_CONJUNCTIVE_OPERATORS: ReadonlySet<string> = new Set([...AND_OPERATORS]);

/**
 * The disjunctive connectives alone.
 *
 * The parts either side are alternatives: only one has to hold. Explanation
 * surfaces use this to keep an OR group whole as a single requirement.
 */
export const RULE_DISJUNCTIVE_OPERATORS: ReadonlySet<string> = new Set([...OR_OPERATORS]);

/** Every binary operator this evaluator understands. Anything else is unevaluable. */
const SUPPORTED_BINARY_OPERATORS: ReadonlySet<string> = new Set([
  ...EQUALITY_OPERATORS,
  ...INEQUALITY_OPERATORS,
  ...RELATIONAL_OPERATORS,
  ...AND_OPERATORS,
  ...OR_OPERATORS,
  ...CONCAT_OPERATORS,
]);

/**
 * A variadic function's argument shape: at least `minArgs` arguments and, when
 * `pairsFrom` is set, every argument from `pairsFrom` on must come in pairs
 * (`(key, value)` slots) — a lone trailing key with no value is a malformed
 * call, not a zero-argument one.
 *
 * - `String.stringSwitch(input, defaultString, key1, value1, …)` —
 *   `minArgs: 2`, `pairsFrom: 2`.
 * - `String.join(separator, string1, string2, …)` — `minArgs: 2`, no pairing.
 */
interface VariadicArity {
  readonly minArgs: number;
  readonly pairsFrom?: number;
}

/** An allow-listed Okta EL function: its arity plus a TypeScript implementation. */
interface SupportedFunction {
  /**
   * Exact number of arguments, or a {@link VariadicArity} shape for a function
   * that takes a minimum and then any number more (in key/value pairs, where
   * the shape says so). Calls outside either shape are unevaluable (`fn-arity`).
   */
  arity: number | VariadicArity;
  /** Pure implementation. Returns {@link UNRESOLVED} for argument types it cannot handle. */
  evaluate: (args: readonly ExprValue[]) => EvalResult | Declined;
}

/**
 * An implementation declining with a reason more precise than the
 * `operand-type` every other unhandled argument gets — an index past the end of
 * a list is not a type mismatch.
 */
interface Declined {
  readonly declined: RuleUnevaluableReason;
}

/** Whether an implementation's result is a {@link Declined}. */
function isDeclined(result: EvalResult | Declined): result is Declined {
  return typeof result === 'object' && result !== null && !Array.isArray(result);
}

/**
 * Item `position` of a list — the one rule `x[n]` and `Arrays.get(x, n)` share.
 *
 * Okta documents both forms (`{1, 2, 3}[0]`, `user.arrayProperty[0]`,
 * `Arrays.get({0, 1, 2}, 0)`) only for an index inside the list, counting from
 * 0. Everything else — past the end, negative, fractional, or into a `null` — is
 * undocumented, so it declines with a reason rather than guessing SpEL's
 * behaviour. Indexing a string is undocumented too (SpEL would answer a
 * character), so a non-list declines as `operand-type`.
 */
function indexInto(target: ExprValue, position: number): ExprValue | Declined {
  if (!Number.isInteger(position)) return { declined: 'index-not-integer' };
  if (target === null) return { declined: 'index-on-null' };
  if (!Array.isArray(target)) return { declined: 'operand-type' };
  if (position < 0 || position >= target.length) return { declined: 'index-out-of-range' };
  return target[position];
}

/** `Arrays.get(array, position)` — see {@link indexInto}. */
function evaluateArraysGet(args: readonly ExprValue[]): EvalResult | Declined {
  const position = args[1];
  if (typeof position !== 'number' || args[0] === undefined) return UNRESOLVED;
  return indexInto(args[0], position);
}

/** Whether `argCount` satisfies a {@link SupportedFunction}'s `arity`. */
function arityMatches(fn: SupportedFunction, argCount: number): boolean {
  if (typeof fn.arity === 'number') return argCount === fn.arity;
  const { minArgs, pairsFrom } = fn.arity;
  if (argCount < minArgs) return false;
  return pairsFrom === undefined || (argCount - pairsFrom) % 2 === 0;
}

/** Whether an operand is a scalar rather than an array. */
function isScalar(value: ExprValue): value is ExprScalar {
  return !Array.isArray(value);
}

/** Narrow an operand to a string, or give up. Okta EL string functions are string-typed. */
function asString(value: ExprValue | undefined): string | Unresolved {
  return typeof value === 'string' ? value : UNRESOLVED;
}

/** Narrow an operand to an integer, or give up. Index and length arguments are integral. */
function asInteger(value: ExprValue | undefined): number | Unresolved {
  return typeof value === 'number' && Number.isInteger(value) ? value : UNRESOLVED;
}

/** Narrow an operand to an array, or give up. The `Arrays.*` helpers are array-typed. */
function asArray(value: ExprValue | undefined): readonly ExprScalar[] | Unresolved {
  return Array.isArray(value) ? value : UNRESOLVED;
}

/** Apply `fn` to two string operands, giving up unless both really are strings. */
function withTwoStrings(
  args: readonly ExprValue[],
  fn: (a: string, b: string) => EvalResult,
): EvalResult {
  const first = asString(args[0]);
  const second = asString(args[1]);
  if (isUnresolved(first) || isUnresolved(second)) return UNRESOLVED;
  return fn(first, second);
}

/**
 * Apply a string **predicate** to two operands, answering `false` when the subject
 * is `null`.
 *
 * The subject — argument 0, in practice a `user.*` read — is the one operand a
 * `null` may reach, because an absent attribute *is* `null` (ADR-0004). A user
 * who holds no value cannot satisfy a containment or prefix test, so `false` is
 * the honest answer.
 *
 * The needle still has to be a real string: a `null` needle asks "does this
 * contain nothing?", which has no defensible answer, so it declines. Predicates
 * only — a value-returning function handed `null` would have to invent a value.
 */
function withStringPredicate(
  args: readonly ExprValue[],
  fn: (subject: string, needle: string) => boolean,
): EvalResult {
  const needle = asString(args[1]);
  if (isUnresolved(needle)) return UNRESOLVED;
  if (args[0] === null) return false;
  const subject = asString(args[0]);
  return isUnresolved(subject) ? UNRESOLVED : fn(subject, needle);
}

/** Apply `fn` to a single string operand, giving up unless it really is a string. */
function withOneString(args: readonly ExprValue[], fn: (a: string) => EvalResult): EvalResult {
  const first = asString(args[0]);
  return isUnresolved(first) ? UNRESOLVED : fn(first);
}

/** Apply `fn` to a single array operand, giving up unless it really is an array. */
function evaluateOverArray(
  args: readonly ExprValue[],
  fn: (items: readonly ExprScalar[]) => ExprValue,
): EvalResult {
  const items = asArray(args[0]);
  return isUnresolved(items) ? UNRESOLVED : fn(items);
}

/**
 * `Arrays.contains(array, value)` — strict membership, no coercion.
 *
 * Strict because the surrounding evaluator's equality is strict: a coercing
 * helper would answer `true` where `==` answers `false`.
 */
function evaluateArraysContains(args: readonly ExprValue[]): EvalResult {
  const items = asArray(args[0]);
  if (isUnresolved(items)) return UNRESOLVED;
  const needle = args[1];
  // An array operand has no meaning as a *member* of another array here, and
  // Okta's rule surface does not nest them — so decline rather than compare by
  // reference, which would always be `false`.
  if (Array.isArray(needle) || needle === undefined) return UNRESOLVED;
  return items.some((item) => item === needle);
}

/**
 * `String.join(separator, string1, string2, …)` — the strings in order, the
 * separator between each pair. Okta documents it as `(String separator,
 * String... strings)`, with `String.join(",", "This", "is", "a", "test")` →
 * `This,is,a,test`.
 *
 * At least one string is required (the arity is `minArgs: 2`): Okta does not
 * document a call with none, so none is never answered. Every argument, the
 * separator included, must really be a string — a `null` or a number gives up,
 * as it always has, because Okta does not document how it renders either.
 */
function evaluateJoin(args: readonly ExprValue[]): EvalResult {
  const separator = asString(args[0]);
  if (isUnresolved(separator)) return UNRESOLVED;
  const strings: string[] = [];
  for (const arg of args.slice(1)) {
    const value = asString(arg);
    if (isUnresolved(value)) return UNRESOLVED;
    strings.push(value);
  }
  return strings.join(separator);
}

/** `String.replace(str, target, replacement)` — every occurrence, target literal. */
function evaluateReplace(args: readonly ExprValue[]): EvalResult {
  const source = asString(args[0]);
  const target = asString(args[1]);
  const replacement = asString(args[2]);
  if (isUnresolved(source) || isUnresolved(target) || isUnresolved(replacement)) return UNRESOLVED;
  // `replaceAll` with string arguments is literal — no pattern is compiled, so a
  // tenant-authored target carries no backtracking risk. An empty target would
  // splice the replacement between every character, which is not a substitution
  // anyone writes a rule to mean.
  if (target === '') return UNRESOLVED;
  // `split`/`join` rather than `replaceAll`: the repo's TypeScript lib target
  // predates it, and both are literal — no pattern is compiled either way.
  return source.split(target).join(replacement);
}

/**
 * `String.substring(str, startIndex, endIndex)`.
 *
 * Out-of-range gives up rather than clamping: Java's `substring` throws on a bad
 * range, so there is no defined value to report and a clamped one would feed a
 * comparison.
 */
function evaluateSubstring(args: readonly ExprValue[]): EvalResult {
  const source = asString(args[0]);
  const start = asInteger(args[1]);
  const end = asInteger(args[2]);
  if (isUnresolved(source) || isUnresolved(start) || isUnresolved(end)) return UNRESOLVED;
  if (start < 0 || end > source.length || start > end) return UNRESOLVED;
  return source.slice(start, end);
}

/**
 * `String.substringAfter` / `String.substringBefore`, **for the found case only**.
 *
 * When the separator is absent the underlying library's two functions disagree
 * and Okta does not publish which convention it follows, so the not-found case
 * resolves to nothing rather than picking one.
 */
function substringAfter(source: string, separator: string): ExprValue | Unresolved {
  const at = source.indexOf(separator);
  return at === -1 ? UNRESOLVED : source.slice(at + separator.length);
}

/** See {@link substringAfter} — same not-found reasoning, other side of the split. */
function substringBefore(source: string, separator: string): ExprValue | Unresolved {
  const at = source.indexOf(separator);
  return at === -1 ? UNRESOLVED : source.slice(0, at);
}

/**
 * `String.stringSwitch(input, defaultString, key1, value1, key2, value2, …)`.
 *
 * Matching is substring containment, not equality: `"Substrings"` contains
 * `"ring"`. Pairs are tried in the order supplied and the first key contained in
 * the input wins; no pair matching falls through to the required `defaultString`.
 * Every branch is pinned by Okta's own documented examples — see ADR-0003.
 */
function evaluateStringSwitch(args: readonly ExprValue[]): EvalResult {
  const input = asString(args[0]);
  const fallback = asString(args[1]);
  if (isUnresolved(input) || isUnresolved(fallback)) return UNRESOLVED;
  for (let i = 2; i + 1 < args.length; i += 2) {
    const key = asString(args[i]);
    const value = asString(args[i + 1]);
    if (isUnresolved(key) || isUnresolved(value)) return UNRESOLVED;
    if (input.includes(key)) return value;
  }
  return fallback;
}

/**
 * The Okta Expression Language functions this evaluator implements, keyed by
 * their fully-qualified name.
 *
 * A function is listed only when its Okta semantics are unambiguous: an
 * approximation produces a confidently wrong answer, which is worse than
 * reporting the expression unevaluable.
 *
 * Notable absences: `Time.*` and `Convert.*` (Okta rejects both inside a
 * group-rule condition), `Instant`/`DateTime` (the org's evaluation timezone is
 * not readable here), `String.replaceFirst` (its target is a regular expression,
 * and a faithful implementation needs the matched span — capture tracking
 * `shared/rules/safeRegex` does not implement), `Arrays.add`/`Arrays.remove`/
 * `Arrays.clear`/`Arrays.flatten` (they return collections rather than answering
 * anything), and `Groups.*` (Okta documents them for group claims only).
 */
export const SUPPORTED_FUNCTIONS: ReadonlyMap<string, SupportedFunction> = new Map<
  string,
  SupportedFunction
>([
  ['String.toUpperCase', { arity: 1, evaluate: (a) => withOneString(a, (s) => s.toUpperCase()) }],
  ['String.toLowerCase', { arity: 1, evaluate: (a) => withOneString(a, (s) => s.toLowerCase()) }],
  ['String.len', { arity: 1, evaluate: (a) => withOneString(a, (s) => s.length) }],
  [
    'String.stringContains',
    { arity: 2, evaluate: (a) => withStringPredicate(a, (s, search) => s.includes(search)) },
  ],
  [
    'String.startsWith',
    { arity: 2, evaluate: (a) => withStringPredicate(a, (s, prefix) => s.startsWith(prefix)) },
  ],
  [
    'String.endsWith',
    { arity: 2, evaluate: (a) => withStringPredicate(a, (s, suffix) => s.endsWith(suffix)) },
  ],
  ['String.append', { arity: 2, evaluate: (a) => withTwoStrings(a, (s, suffix) => s + suffix) }],
  ['String.join', { arity: { minArgs: 2 }, evaluate: (a) => evaluateJoin(a) }],
  [
    'String.removeSpaces',
    { arity: 1, evaluate: (a) => withOneString(a, (s) => s.replace(/ /g, '')) },
  ],
  ['String.replace', { arity: 3, evaluate: (a) => evaluateReplace(a) }],
  ['String.substring', { arity: 3, evaluate: (a) => evaluateSubstring(a) }],
  [
    'String.stringSwitch',
    {
      arity: { minArgs: 2, pairsFrom: 2 },
      evaluate: (a) => evaluateStringSwitch(a),
    },
  ],
  [
    'String.substringAfter',
    { arity: 2, evaluate: (a) => withTwoStrings(a, (s, sep) => substringAfter(s, sep)) },
  ],
  [
    'String.substringBefore',
    { arity: 2, evaluate: (a) => withTwoStrings(a, (s, sep) => substringBefore(s, sep)) },
  ],
  ['Arrays.contains', { arity: 2, evaluate: (a) => evaluateArraysContains(a) }],
  ['Arrays.size', { arity: 1, evaluate: (a) => evaluateOverArray(a, (items) => items.length) }],
  [
    'Arrays.isEmpty',
    { arity: 1, evaluate: (a) => evaluateOverArray(a, (items) => items.length === 0) },
  ],
  ['Arrays.get', { arity: 2, evaluate: (a) => evaluateArraysGet(a) }],
  [
    'Arrays.toCsvString',
    { arity: 1, evaluate: (a) => evaluateOverArray(a, (items) => items.join(',')) },
  ],
]);

/**
 * Okta EL functions that ask whether the user is in some other group.
 *
 * Answered against a {@link RuleGroupContext} when the caller supplies one, and
 * reported as `group-membership-fn` unevaluable when it does not.
 * `isMemberOfGroupName` matches across all group sources, which is why the
 * context must be the user's complete membership set.
 *
 * `isMemberOfGroupNameRegex` never builds a `RegExp` from a tenant-authored
 * pattern — that would hand an untrusted author a catastrophic-backtracking
 * lever over the panel's only thread. It runs through `shared/rules/safeRegex`,
 * a linear-time engine with full-match (Java `matches()`) semantics, and
 * patterns or inputs past its caps are declined as `regex-unsupported-syntax` /
 * `regex-too-complex` rather than guessed (ADR-0002).
 */
export const GROUP_MEMBERSHIP_FUNCTIONS: ReadonlySet<string> = new Set([
  'isMemberOfGroup',
  'isMemberOfGroupName',
  'isMemberOfAnyGroup',
  'isMemberOfAnyGroupName',
  'isMemberOfGroupNameStartsWith',
  'isMemberOfGroupNameContains',
  'isMemberOfGroupNameRegex',
]);

/**
 * One argument's answer against the user's whole group list: a definite
 * membership verdict, or the reason none could be produced.
 *
 * A decline is not a `false`. Only the id/name comparisons can always answer;
 * the bounded regex engine is entitled to have no opinion.
 */
type GroupArgumentVerdict =
  | { readonly kind: 'answer'; readonly matched: boolean }
  | { readonly kind: 'declined'; readonly reason: RuleUnevaluableReason };

/**
 * How one membership function reads its arguments against the group list.
 *
 * `variadic` distinguishes the `…Any…` forms, which Okta lets take any number of
 * groups, from the single-argument forms. Both require at least one argument, so
 * arity is checked as a minimum rather than an exact count.
 */
interface GroupMembershipFunction {
  /**
   * Whether the user is in a group matching one argument.
   *
   * Takes the whole list rather than one group so per-argument setup is paid
   * once: the regex variant compiles its pattern here, not per group name.
   */
  readonly matchesAny: (groups: RuleGroupContext, argument: string) => GroupArgumentVerdict;
  /** Whether Okta allows more than one group argument. */
  readonly variadic: boolean;
}

/** A verdict that is definitely known, either way. */
function groupAnswer(matched: boolean): GroupArgumentVerdict {
  return { kind: 'answer', matched };
}

/**
 * The six functions that compare an argument against a field of each group.
 *
 * Every one of them can always answer, because the comparison is a plain string
 * operation over a list documented to be complete.
 */
function byField(
  matches: (group: RuleGroupContextEntry, argument: string) => boolean,
): GroupMembershipFunction['matchesAny'] {
  return (groups, argument) => groupAnswer(groups.some((group) => matches(group, argument)));
}

/**
 * Map a `safeRegex` decline onto this module's vocabulary.
 *
 * The codes meaning "the engine does not implement this pattern" become
 * `regex-unsupported-syntax`; those meaning "the engine stopped rather than
 * spend unbounded work" become `regex-too-complex` (ADR-0002). Both are reason
 * codes, safe to log; the pattern and the group names are not.
 */
function regexDeclineReason(reason: SafeRegexDeclineReason): RuleUnevaluableReason {
  return reason === 'unsupported-syntax' || reason === 'parse-error'
    ? 'regex-unsupported-syntax'
    : 'regex-too-complex';
}

/**
 * `isMemberOfGroupNameRegex`, run through the linear-time engine (ADR-0002).
 * The pattern is compiled once and matched against each group name in full
 * (Java `matches()` semantics, as Okta evaluates it server-side).
 *
 * A per-name decline must not silently drop that group: any definite `true`
 * still answers `true`, but a `false` is only claimable when every name
 * evaluated. Otherwise the whole call declines.
 */
function matchesAnyByRegex(groups: RuleGroupContext, pattern: string): GroupArgumentVerdict {
  const program = compileSafeRegex(pattern);
  if (program.kind === 'declined') {
    return { kind: 'declined', reason: regexDeclineReason(program.reason) };
  }
  let declined: RuleUnevaluableReason | undefined;
  for (const group of groups) {
    const result = matchCompiled(program, group.name);
    if (result.kind === 'declined') {
      declined ??= regexDeclineReason(result.reason);
      continue;
    }
    if (result.matched) return groupAnswer(true);
  }
  return declined === undefined ? groupAnswer(false) : { kind: 'declined', reason: declined };
}

/**
 * Name matching is case-sensitive, mirroring Okta's own evaluation: two groups
 * differing only in case are two different groups, and lower-casing here would
 * report a membership the tenant does not have.
 */
const GROUP_MEMBERSHIP_IMPLEMENTATIONS: ReadonlyMap<string, GroupMembershipFunction> = new Map([
  ['isMemberOfGroup', { matchesAny: byField((g, a) => g.id === a), variadic: false }],
  ['isMemberOfAnyGroup', { matchesAny: byField((g, a) => g.id === a), variadic: true }],
  ['isMemberOfGroupName', { matchesAny: byField((g, a) => g.name === a), variadic: false }],
  ['isMemberOfAnyGroupName', { matchesAny: byField((g, a) => g.name === a), variadic: true }],
  [
    'isMemberOfGroupNameStartsWith',
    { matchesAny: byField((g, a) => g.name.startsWith(a)), variadic: false },
  ],
  [
    'isMemberOfGroupNameContains',
    { matchesAny: byField((g, a) => g.name.includes(a)), variadic: false },
  ],
  ['isMemberOfGroupNameRegex', { matchesAny: matchesAnyByRegex, variadic: false }],
]);

// ---------------------------------------------------------------------------
// AST narrowing helpers (jsep's Expression carries an index signature, so each
// node type is narrowed explicitly rather than by property access).
// ---------------------------------------------------------------------------

function isLiteral(node: jsep.Expression): node is jsep.Literal {
  return node.type === 'Literal';
}

function isIdentifier(node: jsep.Expression): node is jsep.Identifier {
  return node.type === 'Identifier';
}

function isMemberExpression(node: jsep.Expression): node is jsep.MemberExpression {
  return node.type === 'MemberExpression';
}

function isCallExpression(node: jsep.Expression): node is jsep.CallExpression {
  return node.type === 'CallExpression';
}

function isUnaryExpression(node: jsep.Expression): node is jsep.UnaryExpression {
  return node.type === 'UnaryExpression';
}

function isBinaryExpression(node: jsep.Expression): node is jsep.BinaryExpression {
  return node.type === 'BinaryExpression';
}

function isConditionalExpression(node: jsep.Expression): node is jsep.ConditionalExpression {
  return node.type === 'ConditionalExpression';
}

/**
 * Fully-qualified name of a call's callee — `String.startsWith`, or a bare
 * `isMemberOfGroup`. Returns `undefined` for any callee shape we do not model
 * (computed access, nested namespaces, a call returning a function, …).
 */
function calleeName(node: jsep.CallExpression): string | undefined {
  const callee = node.callee;
  if (isIdentifier(callee)) return callee.name;
  if (isMemberExpression(callee) && !callee.computed) {
    const { object, property } = callee;
    if (isIdentifier(object) && isIdentifier(property)) return `${object.name}.${property.name}`;
  }
  return undefined;
}

/**
 * Hard cap on {@link parseCache} entries. Sized for the whole org's distinct
 * rule conditions, not one group's: Ask, the rules tab and the user path all
 * feed the same memo, and an org with a few hundred rules would otherwise
 * thrash a smaller cap on every sweep. At most {@link MAX_EXPRESSION_LENGTH}
 * characters per key bounds the memo's worst case.
 */
const PARSE_CACHE_LIMIT = 1024;

/**
 * One memoised parse: the AST (or `undefined` for a parse failure) and the
 * grammar gate's verdict on it, filled in on first use per group-context mode.
 *
 * The verdict is a pure function of the AST and `hasGroupContext` — the
 * allow-list walk reads no other state — so caching it cannot change an answer;
 * it only stops {@link tryEvaluateRuleExpression} re-walking the same tree once
 * per member.
 */
interface ParseEntry {
  readonly ast: jsep.Expression | undefined;
  /** {@link canEvaluateAst} without a group context; `undefined` until asked. */
  supportedWithoutGroups?: boolean;
  /** {@link canEvaluateAst} with a group context; `undefined` until asked. */
  supportedWithGroups?: boolean;
}

/**
 * Bounded memo of parsed expressions, keyed by the raw expression text.
 *
 * Membership attribution evaluates the same handful of conditions once per
 * member, so the memo turns a 500-member group's 1,500 parses into 3.
 *
 * Bounded with least-recently-used eviction — a hit moves the entry to the back
 * of the `Map`'s insertion order — because expressions are untrusted tenant
 * data and the panel is long-lived, and because a sweep over more distinct
 * expressions than the cap must not evict the conditions in constant use.
 * Entries are inserted only after {@link parseEntry}'s empty/length gates, so
 * every key is at most {@link MAX_EXPRESSION_LENGTH} characters. Parse failures
 * are cached too (as an entry whose `ast` is `undefined`), or an ungrammatical
 * expression re-parses per member. Cached ASTs are shared across calls and
 * users, so every consumer treats them as strictly read-only. Nothing here is
 * ever logged: the keys are expression text, which can carry tenant PII.
 */
const parseCache = new Map<string, ParseEntry>();

/** Record a parse outcome, evicting the least recently used entry at the cap. */
function rememberParse(expression: string, ast: jsep.Expression | undefined): ParseEntry {
  if (parseCache.size >= PARSE_CACHE_LIMIT) {
    const oldest = parseCache.keys().next();
    if (!oldest.done) parseCache.delete(oldest.value);
  }
  const entry: ParseEntry = { ast };
  parseCache.set(expression, entry);
  return entry;
}

/**
 * The memo entry for an expression, parsing it on a miss; `undefined` only when
 * the expression is empty or oversized (neither is cached).
 */
function parseEntry(expression: string): ParseEntry | undefined {
  if (!expression || !expression.trim()) return undefined;
  if (expression.length > MAX_EXPRESSION_LENGTH) {
    log.debugLazy(() => [
      'Rule expression rejected',
      { reason: 'too-long', length: expression.length },
    ]);
    return undefined;
  }
  const cached = parseCache.get(expression);
  if (cached) {
    // Refresh recency: re-inserting moves the key to the back of the queue.
    parseCache.delete(expression);
    parseCache.set(expression, cached);
    return cached;
  }
  try {
    return rememberParse(expression, parseOktaExpression(expression.trim()));
  } catch {
    // Never log the expression itself: literals can carry tenant PII.
    log.debug('Rule expression rejected', { reason: 'parse-error' });
    return rememberParse(expression, undefined);
  }
}

/** Parse an expression, or `undefined` if it is empty, oversized, or ungrammatical. */
function parseExpression(expression: string): jsep.Expression | undefined {
  return parseEntry(expression)?.ast;
}

/**
 * {@link canEvaluateAst} for a memoised parse, walking the tree at most once per
 * group-context mode. No `onUnsupported` observer is involved — a caller that
 * wants the reason code walks the tree itself via {@link checkRuleNodeSupport}.
 *
 * @param entry - The memo entry; its verdict fields are filled in place.
 * @param ast - `entry.ast`, already narrowed to a successful parse.
 */
function entrySupported(
  entry: ParseEntry,
  ast: jsep.Expression,
  hasGroupContext: boolean,
): boolean {
  if (hasGroupContext) {
    return (entry.supportedWithGroups ??= canEvaluateAst(ast, { hasGroupContext: true }));
  }
  return (entry.supportedWithoutGroups ??= canEvaluateAst(ast, { hasGroupContext: false }));
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

/**
 * Truthiness of a resolved value, propagating {@link UNRESOLVED}.
 *
 * An array is never a truth value here: `Boolean([])` is `true` in JavaScript,
 * so an empty multi-valued attribute in a conjunction would read as satisfied on
 * a language rule Okta does not share. It resolves to nothing instead.
 */
function truthiness(result: EvalResult): boolean | Unresolved {
  if (isUnresolved(result) || Array.isArray(result)) return UNRESOLVED;
  return Boolean(result);
}

/**
 * Give up on a node, attributing a reason to the walk's observer.
 *
 * Only a reason **code** is recorded — never the node, its text or its value.
 */
function giveUp(reason: RuleUnevaluableReason, options: EvaluationWalkOptions): Unresolved {
  options.onUnresolved?.(reason);
  return UNRESOLVED;
}

/** {@link giveUp}, for the sites that also emit a debug line. */
function giveUpLogged(reason: RuleUnevaluableReason, options: EvaluationWalkOptions): Unresolved {
  log.debug('Rule expression not evaluable', { reason });
  return giveUp(reason, options);
}

/**
 * Top-level `OktaUser` fields a rule may reference as `user.<name>`.
 *
 * Okta's rule syntax does not distinguish a profile attribute from a user
 * property — `user.status` and `user.department` are written identically — while
 * `OktaUser` keeps the first group beside `profile` rather than inside it.
 *
 * Listed explicitly rather than derived, so a field Okta does *not* expose to
 * rule conditions cannot silently become addressable from a tenant-authored
 * expression. `managedBy` and `credentials` are absent: they are objects, and
 * `credentials` is adjacent to material that must never reach an expression.
 *
 * Exported so the rule builder's candidate search (`rules/builder/preview`)
 * reads the same profile-first, top-level-fallback resolution this walk does.
 */
export const USER_TOP_LEVEL_FIELDS: ReadonlySet<string> = new Set([
  'id',
  'status',
  'created',
  'activated',
  'statusChanged',
  'lastLogin',
  'lastUpdated',
  'passwordChanged',
]);

/**
 * Top-level `OktaUser` fields a rule may name that this evaluator **cannot** read.
 *
 * These exist on Okta's user object but not on the value reaching us: the zod
 * boundary strips `credentials` (credential material) and does not carry the
 * rest. Listed rather than left to fall through, because the fall-through
 * resolves to `null` — right for a profile attribute nobody filled in (ADR-0004),
 * wrong here, where the org may hold a value we simply do not address.
 */
export const USER_FIELDS_NOT_FETCHED: ReadonlySet<string> = new Set([
  'credentials',
  'profile',
  'type',
  'transitioningToStatus',
  '_links',
  '_embedded',
]);

/**
 * Narrow one raw attribute value to an operand, or decline.
 *
 * A scalar resolves; an array resolves as an array, never a joined string; an
 * object resolves to nothing, because comparing `"[object Object]"` is a
 * confident answer about a value nobody has read.
 */
function asOperand(raw: unknown, options: EvaluationWalkOptions): EvalResult {
  // `undefined` alongside `null`: a draft that clears an attribute leaves the key
  // present holding `undefined`, and "the user will hold no value" is `null`.
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') return raw;
  if (Array.isArray(raw)) {
    const scalars: ExprScalar[] = [];
    for (const item of raw) {
      if (item === null) {
        scalars.push(null);
      } else if (
        typeof item === 'string' ||
        typeof item === 'number' ||
        typeof item === 'boolean'
      ) {
        scalars.push(item);
      } else {
        // A nested array or object inside a multi-valued attribute is a shape
        // this module does not model. Declining the whole array is right: a
        // partial one would answer `Arrays.size` and `Arrays.contains` about a
        // collection that is not the user's.
        return giveUp('operand-type', options);
      }
    }
    return scalars;
  }
  return giveUp('operand-type', options);
}

/**
 * Read `user.<attribute>`, from the profile or from the user's own top-level
 * fields. Only the single-level `user.*` form is modelled, dotted
 * (`user.department`) or computed with a string-literal key
 * (`user["cost center"]`); `app.*`, `session.*`, a non-literal or nested
 * computed key, and any deeper path are unresolvable.
 *
 * An absent profile attribute *is* `null` (ADR-0004): Okta reports a null
 * attribute by omitting it, and Okta EL is SpEL, where `null == 'x'` is `false`.
 * So absence resolves rather than declining.
 *
 * The one absence that still declines is a top-level field the response did not
 * carry — a fact about our request, not about the org — which keeps its own
 * reason code.
 */
function resolveMember(node: jsep.MemberExpression, options: EvaluationWalkOptions): EvalResult {
  const { object, property } = node;
  if (!isIdentifier(object) || object.name !== 'user') return giveUp('unsupported-node', options);

  // `user.<name>` is the dotted form; `user["<name>"]` is the computed form with
  // a string-literal key — same attribute, same resolution below. A computed key
  // that is not a string literal (`user[x]`), or nested computed access, is a
  // shape this module does not model.
  let attributeName: string;
  if (node.computed) {
    if (!isLiteral(property) || typeof property.value !== 'string') {
      return giveUp('unsupported-node', options);
    }
    attributeName = property.value;
  } else {
    if (!isIdentifier(property)) return giveUp('unsupported-node', options);
    attributeName = property.name;
  }

  const profile = options.user.profile as Record<string, unknown>;
  // The profile wins over the top-level field of the same name. An org whose
  // schema defines a custom `status` attribute means that one when it writes
  // `user.status`, and Okta resolves the profile first for exactly that reason.
  // `hasOwnProperty.call`, not `in`: a profile attribute is only what this user
  // actually carries, and `in` would find inherited `toString` and answer about
  // a function.
  if (Object.prototype.hasOwnProperty.call(profile, attributeName)) {
    return asOperand(profile[attributeName], options);
  }
  if (USER_TOP_LEVEL_FIELDS.has(attributeName)) {
    const raw = (options.user as unknown as Record<string, unknown>)[attributeName];
    // Present in the type but not on this response — `lastLogin` on a user who has
    // never signed in, say. We cannot tell "the org holds no value" from "we did
    // not ask for it" here, so this half declines where the profile half resolves.
    if (raw === undefined) return giveUp('field-not-fetched', options);
    return asOperand(raw, options);
  }
  // A field we know exists on Okta's user object but do not carry: declining is the
  // only honest answer, because the org may hold a value we cannot see.
  if (USER_FIELDS_NOT_FETCHED.has(attributeName)) {
    return giveUp('field-not-fetched', options);
  }
  // Not on the profile, not a readable top-level field, and not one we know we
  // are missing: the org holds no value for this name (ADR-0004).
  return null;
}

/**
 * Run a walk that may throw ({@link THROWN}); when `tolerate`, a throw becomes
 * {@link UNRESOLVED} — the walk may never have reached it.
 */
function tolerateThrow(walk: () => EvalResult, tolerate: boolean): EvalResult {
  try {
    return walk();
  } catch (thrown) {
    if (tolerate && thrown === THROWN) return UNRESOLVED;
    throw thrown;
  }
}

/** Three-valued conjunction: `false` wins over unresolved, unresolved wins over `true`. */
function evaluateAnd(left: EvalResult, right: EvalResult): EvalResult {
  const a = truthiness(left);
  const b = truthiness(right);
  if (a === false || b === false) return false;
  if (isUnresolved(a) || isUnresolved(b)) return UNRESOLVED;
  return true;
}

/** Three-valued disjunction: `true` wins over unresolved, unresolved wins over `false`. */
function evaluateOr(left: EvalResult, right: EvalResult): EvalResult {
  const a = truthiness(left);
  const b = truthiness(right);
  if (a === true || b === true) return true;
  if (isUnresolved(a) || isUnresolved(b)) return UNRESOLVED;
  return false;
}

/**
 * Ordering. Two numbers compare numerically; two strings compare by UTF-16
 * code-unit order (JS `<` on strings), which sorts `""` below every populated
 * value and uppercase before lowercase. Anything else — `null`, a boolean, a
 * list, or a string against a number — is unresolvable rather than coerced.
 *
 * Okta's "Blank versus null attribute values" article states the blank rule
 * ("a blank string will always evaluate as 'less than' any other populated string
 * value") and its recommended guard is itself a string `>`; SpEL orders
 * `Comparable`s, which strings are.
 */
function evaluateRelational(
  operator: string,
  left: EvalResult,
  right: EvalResult,
  options: EvaluationWalkOptions,
): EvalResult {
  const bothNumbers = typeof left === 'number' && typeof right === 'number';
  const bothStrings = typeof left === 'string' && typeof right === 'string';
  if (!bothNumbers && !bothStrings) return giveUp('operand-type', options);
  switch (operatorSymbol(operator)) {
    case '<':
      return left < right;
    case '>':
      return left > right;
    case '<=':
      return left <= right;
    case '>=':
      return left >= right;
    default:
      return giveUp('unsupported-operator', options);
  }
}

function evaluateBinary(node: jsep.BinaryExpression, options: EvaluationWalkOptions): EvalResult {
  const { operator } = node;
  const left = evaluateNode(node.left, options);
  const isAnd = AND_OPERATORS.has(operator);
  if (isAnd || OR_OPERATORS.has(operator)) {
    // SpEL reads left to right and stops once the left side decides, so a right
    // side that would throw is never reached then.
    const decided = truthiness(left);
    if (decided === !isAnd) return decided;
    // An unresolved left may or may not have stopped the walk, so a right side
    // that throws leaves the answer unknown.
    const right = tolerateThrow(() => evaluateNode(node.right, options), isUnresolved(decided));
    return isAnd ? evaluateAnd(left, right) : evaluateOr(left, right);
  }
  const right = evaluateNode(node.right, options);

  // Comparison operators cannot answer anything about an unresolved operand.
  if (isUnresolved(left) || isUnresolved(right)) return UNRESOLVED;

  // `+` joins two strings, and only two strings. A chain (`a + " " + b`) parses
  // left-associative, so it is joined left to right. Anything else on either
  // side — `null`, a number, a boolean, a list — is a `+` whose result Okta does
  // not document, so it declines rather than inventing numeric addition or a
  // rendering of `null`.
  if (CONCAT_OPERATORS.has(operator)) {
    if (typeof left !== 'string' || typeof right !== 'string') {
      return giveUp('concat-non-string', options);
    }
    return left + right;
  }

  // Nor about an array one. `===` on two arrays is reference equality, which is
  // `false` for every pair this module can construct — a confident "these differ"
  // about values that may well be identical. `Arrays.*` is how a collection is
  // compared; `==` is not.
  if (Array.isArray(left) || Array.isArray(right)) return giveUp('operand-type', options);

  // Strict, type-sensitive equality — matching Okta's case-sensitive comparison
  // and the behaviour this module has always had.
  if (EQUALITY_OPERATORS.has(operator)) return left === right;
  if (INEQUALITY_OPERATORS.has(operator)) return left !== right;
  if (RELATIONAL_OPERATORS.has(operator)) {
    return evaluateRelational(operator, left, right, options);
  }

  return giveUpLogged('unsupported-operator', options);
}

/**
 * Answer one `isMemberOf*` call against the supplied group list.
 *
 * Returns {@link UNRESOLVED} only for genuinely unknowable reasons — no group
 * list, bad arity, a non-string argument, a declined tenant pattern. Otherwise
 * the answer is definite in both directions, which is sound only because
 * {@link RuleGroupContext} is the user's complete membership set.
 *
 * A variadic `…Any…` call's arguments are an eager OR: one match answers `true`
 * even if another declined; only an all-false pass with no decline answers
 * `false`.
 */
function evaluateGroupMembershipCall(
  node: jsep.CallExpression,
  name: string,
  options: EvaluationWalkOptions,
): EvalResult {
  const { groups } = options;
  if (!groups) return giveUpLogged('group-membership-fn', options);

  const fn = GROUP_MEMBERSHIP_IMPLEMENTATIONS.get(name);
  if (!fn) return giveUpLogged('group-membership-fn', options);

  const wrongArity = fn.variadic ? node.arguments.length < 1 : node.arguments.length !== 1;
  if (wrongArity) return giveUpLogged('fn-arity', options);

  const targets: string[] = [];
  for (const argument of node.arguments) {
    const value = evaluateNode(argument, options);
    if (isUnresolved(value)) return UNRESOLVED;
    // Okta names every group by a string literal; anything else is a rule we do
    // not model rather than a membership we can rule out.
    if (typeof value !== 'string') return giveUp('operand-type', options);
    targets.push(value);
  }

  let declined: RuleUnevaluableReason | undefined;
  for (const target of targets) {
    const verdict = fn.matchesAny(groups, target);
    if (verdict.kind === 'declined') {
      declined ??= verdict.reason;
      continue;
    }
    if (verdict.matched) return true;
  }
  return declined === undefined ? false : giveUpLogged(declined, options);
}

function evaluateCall(node: jsep.CallExpression, options: EvaluationWalkOptions): EvalResult {
  const name = calleeName(node);
  const fn = name ? SUPPORTED_FUNCTIONS.get(name) : undefined;
  if (!name || !fn) {
    if (name && GROUP_MEMBERSHIP_FUNCTIONS.has(name)) {
      return evaluateGroupMembershipCall(node, name, options);
    }
    return giveUpLogged('unknown-fn', options);
  }
  if (!arityMatches(fn, node.arguments.length)) {
    return giveUpLogged('fn-arity', options);
  }

  const args: ExprValue[] = [];
  for (const argument of node.arguments) {
    const value = evaluateNode(argument, options);
    // The argument's own walk has already attributed a reason.
    if (isUnresolved(value)) return UNRESOLVED;
    args.push(value);
  }
  const result = fn.evaluate(args);
  if (isDeclined(result)) return giveUp(result.declined, options);
  // The only way an allow-listed implementation gives up is an argument type it
  // cannot handle (e.g. `String.startsWith` on a number).
  return isUnresolved(result) ? giveUp('operand-type', options) : result;
}

/**
 * Whether two resolved values are the *same* value, under the same equality
 * discipline {@link evaluateBinary} applies to `==`.
 *
 * Strict and scalar-only: `===` on two arrays is reference equality, a confident
 * "these differ" about collections that may be identical, so two array branches
 * are never the same value.
 */
function isSameValue(left: ExprValue, right: ExprValue): boolean {
  if (Array.isArray(left) || Array.isArray(right)) return false;
  return left === right;
}

/**
 * Three-valued conditional (`test ? consequent : alternate`).
 *
 * The test goes through the module's one {@link truthiness} discipline, so a
 * resolved test selects its branch and that branch's {@link UNRESOLVED}
 * propagates.
 *
 * An unresolved test does not automatically poison the conditional: both branches
 * are evaluated, and if they resolve to the same value the structure has already
 * determined the answer. Anything else stays unresolved.
 */
function evaluateConditional(
  node: jsep.ConditionalExpression,
  options: EvaluationWalkOptions,
): EvalResult {
  const test = truthiness(evaluateNode(node.test, options));
  if (!isUnresolved(test)) {
    return evaluateNode(test ? node.consequent : node.alternate, options);
  }
  // The test is unknown, so a branch the walk may never have taken cannot throw it.
  const consequent = tolerateThrow(() => evaluateNode(node.consequent, options), true);
  const alternate = tolerateThrow(() => evaluateNode(node.alternate, options), true);
  if (isUnresolved(consequent) || isUnresolved(alternate)) return UNRESOLVED;
  return isSameValue(consequent, alternate) ? consequent : UNRESOLVED;
}

/**
 * A brace list literal (`{"a", "b"}`) as an array operand.
 *
 * Each element must resolve to a scalar: an operand is one level deep
 * ({@link ExprValue}), so an element that resolves to an array — a
 * multi-valued attribute inside the braces — declines rather than being
 * flattened, which Okta does not document for a literal. An unresolved element
 * poisons the list. The grammar gate has already refused holes, nested list
 * literals and square brackets.
 */
function evaluateBraceList(node: jsep.ArrayExpression, options: EvaluationWalkOptions): EvalResult {
  const items: ExprScalar[] = [];
  for (const element of node.elements) {
    if (!element) return giveUp('unsupported-node', options);
    const value = evaluateNode(element, options);
    if (isUnresolved(value)) return UNRESOLVED;
    if (!isScalar(value)) return giveUp('operand-type', options);
    items.push(value);
  }
  return items;
}

/**
 * The position of an index read (`x[0]`, `x[-1]`, `x[1.5]`), or `undefined` when
 * the member is not one.
 *
 * An index read is a computed member whose key is a number literal (a minus
 * over one included) and whose object is not a bare identifier: `user[0]` stays
 * a member of `user`, which no rule reads by position. A non-literal key
 * (`x[user.n]`) is not modelled.
 */
function indexPositionOf(node: jsep.MemberExpression): number | undefined {
  if (!node.computed || node.optional === true || isIdentifier(node.object)) return undefined;
  const { property } = node;
  if (isLiteral(property)) return typeof property.value === 'number' ? property.value : undefined;
  if (isUnaryExpression(property) && property.operator === '-' && isLiteral(property.argument)) {
    const magnitude = property.argument.value;
    return typeof magnitude === 'number' ? -magnitude : undefined;
  }
  return undefined;
}

/** `x[n]` — item `n` of the list `x` resolves to (see {@link indexInto}). */
function evaluateIndex(
  node: jsep.MemberExpression,
  position: number,
  options: EvaluationWalkOptions,
): EvalResult {
  const target = evaluateNode(node.object, options);
  if (isUnresolved(target)) return UNRESOLVED;
  const item = indexInto(target, position);
  return isDeclined(item) ? giveUp(item.declined, options) : item;
}

/**
 * Okta's Elvis operator, `value ?: fallback`: Okta documents it as "a default
 * value if an expression evaluates to null or an empty string" — so `null`
 * and `""` both select the fallback, and any other resolved value (`false`,
 * `0`, a list) is the answer itself.
 *
 * An unresolved value poisons the answer: whether it would have been `null` is
 * exactly what is unknown. The fallback is walked only when it is selected.
 */
function evaluateElvis(node: ElvisExpression, options: EvaluationWalkOptions): EvalResult {
  const value = evaluateNode(node.left, options);
  if (isUnresolved(value)) return UNRESOLVED;
  return value === null || value === '' ? evaluateNode(node.right, options) : value;
}

/** Walk one AST node against the allow-list. Never throws for unsupported input. */
function evaluateNode(node: jsep.Expression, options: EvaluationWalkOptions): EvalResult {
  if (isLiteral(node)) {
    const { value } = node;
    if (value === null) return null;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return value;
    }
    return giveUp('unsupported-node', options); // e.g. a regular-expression literal
  }
  if (isMemberExpression(node)) {
    const position = indexPositionOf(node);
    return position === undefined
      ? resolveMember(node, options)
      : evaluateIndex(node, position, options);
  }
  if (isCallExpression(node)) return evaluateCall(node, options);
  if (isBinaryExpression(node)) return evaluateBinary(node, options);
  if (isConditionalExpression(node)) return evaluateConditional(node, options);
  if (isElvisExpression(node)) return evaluateElvis(node, options);
  if (isBraceList(node)) return evaluateBraceList(node, options);
  if (isUnaryExpression(node)) {
    if (node.operator === '-') {
      // Unary minus on a numeric literal only — `-1`, `-0.5`. `-user.x`,
      // `-(expr)` and `-"a"` are not group-rule conditions Okta's own syntax
      // produces, so they stay unevaluable under the same reason a foreign
      // binary operator gets rather than the generic `unsupported-node`.
      const { argument } = node;
      if (isLiteral(argument) && typeof argument.value === 'number') {
        return -argument.value;
      }
      return giveUp('unsupported-operator', options);
    }
    if (!NEGATION_OPERATORS.has(node.operator)) return giveUp('unsupported-node', options);
    // `!` negates a boolean. SpEL's `!` throws on `null` and Okta reports nothing,
    // so the user is not matched (ADR-0004 §4); it converts or throws on a string,
    // number or list and Okta does not say which, so those are withheld (D-188).
    // An operand that already failed to resolve keeps the reason it was given.
    const argument = evaluateNode(node.argument, options);
    if (isUnresolved(argument)) return UNRESOLVED;
    if (argument === null) throw THROWN;
    if (typeof argument !== 'boolean') return giveUp('negation-operand-type', options);
    return !argument;
  }
  // Identifier, Compound, a square-bracket ArrayExpression, ThisExpression,
  // SequenceExpression — none are meaningful group-rule conditions.
  return giveUpLogged('unsupported-node', options);
}

/**
 * Walk an already-parsed AST. Returns {@link UNRESOLVED} for anything outside
 * the allow-list, and never throws.
 *
 * Takes the AST rather than the expression text so a caller that also needs the
 * {@link canEvaluateAst} gate can parse once and share the tree. Read-only: the
 * node may come from {@link parseCache}.
 */
function evaluateAst(
  ast: jsep.Expression,
  options: EvaluationWalkOptions,
): EvalResult | typeof THROWN {
  try {
    return evaluateNode(ast, options);
  } catch (thrown) {
    if (thrown === THROWN) return THROWN;
    // Defensive: a pathologically nested expression can exhaust the stack.
    return giveUpLogged('walk-failed', options);
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Whether a rule expression matched a user, or whether that could not be
 * determined client-side.
 *
 * - `match` — the user satisfies the condition.
 * - `no-match` — the expression was fully understood and the user does **not**
 *   satisfy it.
 * - `unevaluable` — the expression is outside the supported subset; nothing at
 *   all is implied about the user.
 */
export type RuleMatchOutcome = 'match' | 'no-match' | 'unevaluable';

/**
 * Evaluate a group-rule condition against a user, distinguishing "does not
 * match" from "cannot tell".
 *
 * This is the API callers that act on the answer (e.g. membership attribution)
 * must use. It returns `unevaluable` — **never** `no-match` — when the
 * expression is empty, oversized, ungrammatical, uses an unsupported node type
 * or operator, calls a function outside {@link SUPPORTED_FUNCTIONS} (including
 * every {@link GROUP_MEMBERSHIP_FUNCTIONS} entry **unless** `groups` is supplied),
 * references anything other than a `user.*` profile attribute, or does not reduce
 * to a boolean.
 *
 * @param expression - The rule's condition expression (untrusted Okta data).
 * @param user - The user to evaluate the condition against.
 * @param groups - The user's **complete** group list, enabling the `isMemberOf*`
 *   functions. Omit it rather than passing a partial list — see
 *   {@link RuleGroupContext}.
 * @returns The {@link RuleMatchOutcome}. Pure — no API calls, no code execution.
 */
export function tryEvaluateRuleExpression(
  expression: string,
  user: OktaUser,
  groups?: RuleGroupContext,
): RuleMatchOutcome {
  // Parsed once and shared by both gates below. jsep runs at most once per
  // expression, and the grammar walk at most once per group-context mode: both
  // are memoised on the {@link parseCache} entry.
  const entry = parseEntry(expression);
  const ast = entry?.ast;
  if (!entry || !ast) return 'unevaluable';

  // Gate 1 — grammar: is every node of the expression on the allow-list?
  if (!entrySupported(entry, ast, groups !== undefined)) return 'unevaluable';

  // Gate 2 — shape, and deliberately INDEPENDENT of gate 1: an expression can
  // be entirely allow-listed and still not be a condition (`user.department`,
  // `"Engineering"`, `String.toUpperCase(user.department)` all pass gate 1). A
  // condition that does not reduce to a boolean is not a condition we
  // understand, whatever it reduced to. Collapsing the two gates would turn
  // those into `no-match`, which membership attribution reads as a manual add.
  const result = evaluateAst(ast, { user, groups });
  // A throw is Okta evaluating to an error: it reports nothing and does not match.
  if (result === THROWN) return 'no-match';
  if (typeof result !== 'boolean') return 'unevaluable';
  return result ? 'match' : 'no-match';
}

/** Reject a node, attributing a reason code (never node text) to the observer. */
function reject(reason: RuleUnevaluableReason, options: GrammarWalkOptions): false {
  options.onUnsupported?.(reason);
  return false;
}

/** Recursively check a parsed node against the allow-list. */
function isSupportedNode(node: jsep.Expression, options: GrammarWalkOptions = {}): boolean {
  if (isLiteral(node)) {
    const { value } = node;
    const supported =
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean';
    return supported || reject('unsupported-node', options);
  }
  if (isMemberExpression(node)) {
    // `x[n]` with a number-literal index: supported exactly when `x` is. Whether
    // `n` is inside the list is an evaluation question, answered with a reason.
    if (indexPositionOf(node) !== undefined) return isSupportedNode(node.object, options);
    const isUserObject = isIdentifier(node.object) && node.object.name === 'user';
    // Dotted access (`user.department`) needs an identifier property; computed
    // access (`user["cost center"]`) needs a string-literal one — `user[x]` and
    // nested computed access (`user["a"]["b"]`) are not. Both routes resolve
    // through the identical `resolveMember` lookup.
    const supported =
      isUserObject &&
      (node.computed
        ? isLiteral(node.property) && typeof node.property.value === 'string'
        : isIdentifier(node.property));
    return supported || reject('unsupported-node', options);
  }
  if (isCallExpression(node)) {
    const name = calleeName(node);
    const fn = name ? SUPPORTED_FUNCTIONS.get(name) : undefined;
    if (!fn) {
      if (!name || !GROUP_MEMBERSHIP_FUNCTIONS.has(name)) return reject('unknown-fn', options);
      // Support for these tracks what the evaluation walk can actually do, so the
      // two never disagree: all seven, the regex variant included (ADR-0002), are
      // supported exactly when a group list will be there to answer them. Whether
      // a given tenant pattern is inside the safe engine's subset is not a
      // grammar question — that decline surfaces from the evaluation walk.
      if (!options.hasGroupContext) return reject('group-membership-fn', options);
      const membershipFn = GROUP_MEMBERSHIP_IMPLEMENTATIONS.get(name);
      if (!membershipFn) return reject('group-membership-fn', options);
      const wrongArity = membershipFn.variadic
        ? node.arguments.length < 1
        : node.arguments.length !== 1;
      if (wrongArity) return reject('fn-arity', options);
      return node.arguments.every((argument) => isSupportedNode(argument, options));
    }
    if (!arityMatches(fn, node.arguments.length)) return reject('fn-arity', options);
    // Arrow, not a bare reference: `every` would otherwise pass the index as the
    // options object.
    return node.arguments.every((argument) => isSupportedNode(argument, options));
  }
  if (isUnaryExpression(node)) {
    if (node.operator === '-') {
      const supported = isLiteral(node.argument) && typeof node.argument.value === 'number';
      return supported || reject('unsupported-operator', options);
    }
    if (!NEGATION_OPERATORS.has(node.operator)) return reject('unsupported-node', options);
    return isSupportedNode(node.argument, options);
  }
  if (isBinaryExpression(node)) {
    if (!SUPPORTED_BINARY_OPERATORS.has(node.operator)) {
      return reject('unsupported-operator', options);
    }
    return isSupportedNode(node.left, options) && isSupportedNode(node.right, options);
  }
  if (isBraceList(node)) {
    // Okta's `{a, b}` list. A hole cannot be written in braces (the parser
    // refuses it), a nested list literal is a shape the one-level operand model
    // does not carry, and every element must itself be supported.
    for (const element of node.elements) {
      if (!element || element.type === 'ArrayExpression')
        return reject('unsupported-node', options);
      if (!isSupportedNode(element, options)) return false;
    }
    return true;
  }
  if (isElvisExpression(node)) {
    // Okta's `value ?: fallback`: supported exactly when both sides are, as the
    // walk may read either.
    return isSupportedNode(node.left, options) && isSupportedNode(node.right, options);
  }
  if (isConditionalExpression(node)) {
    // Okta EL's `test ? a : b`. Supported exactly when all three parts are — the
    // mirror of `evaluateConditional`, which may have to read either branch (and
    // reads both when the test is unresolved).
    return (
      isSupportedNode(node.test, options) &&
      isSupportedNode(node.consequent, options) &&
      isSupportedNode(node.alternate, options)
    );
  }
  return reject('unsupported-node', options);
}

/**
 * Check an already-parsed AST against the allow-list, defensively.
 *
 * Takes the AST rather than the expression text so {@link tryEvaluateRuleExpression}
 * can share one parse between this gate and {@link evaluateAst}. **Read-only:**
 * the node may come from {@link parseCache} and be shared with other calls.
 */
function canEvaluateAst(ast: jsep.Expression, options: GrammarWalkOptions = {}): boolean {
  try {
    return isSupportedNode(ast, options);
  } catch {
    // Defensive: a pathologically nested expression can exhaust the stack. No
    // reason has been recorded yet — a rejection would have returned instead of
    // recursing further.
    return reject('walk-failed', options);
  }
}

// AST seam — for callers that explain an expression rather than just evaluate
// it. Everything below reuses the one memoised parse and the one allow-list
// above; none of it parses, and none of it mutates a node.

/**
 * Outcome of {@link parseRuleExpression}: the shared AST, or why there isn't one.
 *
 * Discriminated on `ok` so the failure reason cannot be read off a success.
 */
export type ParsedRuleExpression =
  | {
      readonly ok: true;
      /**
       * The parsed tree. **Read-only** — it may be the memoised instance shared
       * with every other caller of this module.
       */
      readonly ast: jsep.Expression;
    }
  | {
      readonly ok: false;
      readonly reasonCode: Extract<RuleUnevaluableReason, 'empty' | 'too-long' | 'parse-error'>;
    };

/**
 * Parse a rule expression through the module's bounded parse memo, reporting
 * *why* it could not be parsed.
 *
 * Delegates to the same private parser {@link tryEvaluateRuleExpression} uses, so
 * jsep sees a given expression at most once; the reason is classified afterwards
 * from the input, not by a second parse attempt.
 *
 * @param expression - The rule's condition expression (untrusted Okta data).
 * @returns The shared AST, or a {@link RuleUnevaluableReason} for the failure.
 */
export function parseRuleExpression(expression: string): ParsedRuleExpression {
  const ast = parseExpression(expression);
  if (ast) return { ok: true, ast };
  if (!expression || !expression.trim()) return { ok: false, reasonCode: 'empty' };
  if (expression.length > MAX_EXPRESSION_LENGTH) return { ok: false, reasonCode: 'too-long' };
  return { ok: false, reasonCode: 'parse-error' };
}

/** Whether a node is on the allow-list, and if not, which rule rejected it. */
export type RuleNodeSupport =
  | { readonly supported: true }
  | { readonly supported: false; readonly reasonCode: RuleUnevaluableReason };

/**
 * Grammar-gate one already-parsed node, surfacing the reason code the walk would
 * otherwise only have written to a debug line.
 *
 * The same allow-list walk {@link tryEvaluateRuleExpression} applies as its
 * grammar gate, exposed so it can run against a sub-tree — a clause-level
 * explainer therefore cannot drift from what the evaluator answers.
 *
 * @param node - A node from {@link parseRuleExpression}. Treated as read-only.
 * @param options - Set `hasGroupContext` when a {@link RuleGroupContext} will be
 *   supplied at evaluation time, so the `isMemberOf*` calls this gate would
 *   otherwise reject are recognised as answerable.
 * @returns Supported, or the **first** reason the walk rejected it.
 */
export function checkRuleNodeSupport(
  node: jsep.Expression,
  options: { readonly hasGroupContext?: boolean } = {},
): RuleNodeSupport {
  let reasonCode: RuleUnevaluableReason | undefined;
  const supported = canEvaluateAst(node, {
    hasGroupContext: options.hasGroupContext,
    onUnsupported: (reason) => {
      reasonCode ??= reason;
    },
  });
  return supported
    ? { supported: true }
    : { supported: false, reasonCode: reasonCode ?? 'walk-failed' };
}

/** A node's resolved value, or why the three-valued walk could not resolve it. */
export type RuleNodeEvaluation =
  | { readonly resolved: true; readonly value: RuleExprValue }
  | { readonly resolved: false; readonly reasonCode: RuleUnevaluableReason };

/**
 * Evaluate one already-parsed node against a user, surfacing {@link UNRESOLVED}
 * as a reason code instead of silently collapsing it.
 *
 * The `resolved: false` case is the {@link UNRESOLVED} sentinel reported rather
 * than discarded. A caller must never present it as "did not match".
 *
 * @param node - A node from {@link parseRuleExpression}. Treated as read-only.
 * @param options - {@link RuleEvaluationOptions}; the seam for future context.
 * @returns The resolved value (**PII**: render, never log) or a reason code.
 */
export function evaluateRuleNode(
  node: jsep.Expression,
  options: RuleEvaluationOptions,
): RuleNodeEvaluation {
  let reasonCode: RuleUnevaluableReason | undefined;
  const result = evaluateAst(node, {
    ...options,
    onUnresolved: (reason) => {
      reasonCode ??= reason;
    },
  });
  if (result === THROWN) return { resolved: false, reasonCode: 'negated-null' };
  return isUnresolved(result)
    ? { resolved: false, reasonCode: reasonCode ?? 'operand-type' }
    : { resolved: true, value: result };
}

/**
 * {@link RuleMatchOutcome} plus the reason behind an `unevaluable` answer.
 *
 * `RuleMatchOutcome` stays a bare 3-string union; this discriminated union
 * carries the detail alongside it. `reasonCode` is reachable only on the
 * `unevaluable` arm, so no caller can read a reason off a real match.
 */
export type RuleMatchResult =
  | { readonly outcome: 'match' }
  | { readonly outcome: 'no-match' }
  | { readonly outcome: 'unevaluable'; readonly reasonCode: RuleUnevaluableReason };

/**
 * Evaluate an already-parsed rule condition, with the reason for an
 * `unevaluable` answer.
 *
 * Applies the same two independent gates as {@link tryEvaluateRuleExpression}:
 * the grammar gate, then "did it reduce to a boolean?". They stay separate
 * because `user.department` and `"Engineering"` are allow-listed yet are not
 * conditions, and collapsing the gates would report them as `no-match`.
 *
 * @param ast - A node from {@link parseRuleExpression}. Treated as read-only.
 * @param options - {@link RuleEvaluationOptions}.
 * @returns A {@link RuleMatchResult}; `no-match` only when fully understood.
 */
export function evaluateParsedRule(
  ast: jsep.Expression,
  options: RuleEvaluationOptions,
): RuleMatchResult {
  // The gate must be told what the walk will have: with a group list in hand the
  // `isMemberOf*` calls it would otherwise reject are answerable.
  const support = checkRuleNodeSupport(ast, { hasGroupContext: options.groups !== undefined });
  if (!support.supported) return { outcome: 'unevaluable', reasonCode: support.reasonCode };

  const evaluation = evaluateRuleNode(ast, options);
  if (!evaluation.resolved) {
    // Only a throw yields this code, and a throw is a verdict (ADR-0004 §4).
    if (evaluation.reasonCode === 'negated-null') return { outcome: 'no-match' };
    return { outcome: 'unevaluable', reasonCode: evaluation.reasonCode };
  }
  if (typeof evaluation.value !== 'boolean') {
    return { outcome: 'unevaluable', reasonCode: 'not-a-boolean' };
  }
  return { outcome: evaluation.value ? 'match' : 'no-match' };
}

/**
 * {@link tryEvaluateRuleExpression} with the reason code attached.
 *
 * Returns exactly the same outcome as `tryEvaluateRuleExpression` for every
 * input — a test table pins that agreement — and adds the payload the UI needs to
 * say *why* it cannot tell. Like that function it never answers `no-match` for an
 * expression it merely failed to understand.
 *
 * @param expression - The rule's condition expression (untrusted Okta data).
 * @param user - The user to evaluate the condition against.
 * @param groups - The user's **complete** group list, enabling the `isMemberOf*`
 *   functions. Omit it rather than passing a partial list — see
 *   {@link RuleGroupContext}.
 * @returns A {@link RuleMatchResult}. Pure — no API calls, no code execution.
 */
export function tryEvaluateRuleExpressionDetailed(
  expression: string,
  user: OktaUser,
  groups?: RuleGroupContext,
): RuleMatchResult {
  const parsed = parseRuleExpression(expression);
  if (!parsed.ok) return { outcome: 'unevaluable', reasonCode: parsed.reasonCode };
  return evaluateParsedRule(parsed.ast, { user, groups });
}
