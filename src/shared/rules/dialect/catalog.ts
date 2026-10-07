/**
 * @module shared/rules/dialect/catalog
 * @description The Okta Expression Language function catalog and the surfaces
 * that speak it, as typed data for the expression editor.
 *
 * The catalog gives every Okta EL function the panel knows of a signature —
 * typed parameters (with variadic and optional slots and a label code), a
 * return type, and a category. A surface (a group rule's condition, a profile
 * attribute mapping) then declares which sources it may read, what type its
 * expression must produce, and which catalog entries it allows or refuses, with
 * a reason code for each refusal.
 *
 * **Evaluability is not declared here.** Whether the panel can evaluate a
 * function is owned by the evaluator (`SUPPORTED_FUNCTIONS`,
 * `GROUP_MEMBERSHIP_FUNCTIONS` in `shared/ruleEvaluator`) and read through
 * {@link evaluabilityOf} / {@link isEvaluable}, so the two cannot drift. The
 * co-located test pins the catalog's arity against the evaluator's own arity
 * check for every evaluable function.
 *
 * Copy lives in the UI, never here: parameter labels and refusal reasons are
 * codes (`docs/claims.md`).
 */

import { GROUP_MEMBERSHIP_FUNCTIONS, SUPPORTED_FUNCTIONS } from '../../ruleEvaluator';

/** A concrete value type an operand or a function result can have. */
export type ValueType = 'string' | 'number' | 'boolean' | 'array';

/** A parameter or return type: a {@link ValueType}, or `any` for a slot that takes every scalar. */
export type CatalogValueType = ValueType | 'any';

/**
 * The family a function belongs to, which groups it in a picker.
 *
 * `status` is the category of the internal-property accessor a surface
 * declares (`user.getInternalProperty("status")`), not of a catalog function.
 */
export type FunctionCategory = 'text' | 'lists' | 'membership' | 'status' | 'conversion' | 'time';

/**
 * A parameter's label, as a code. The UI maps each to copy; a correctness
 * decision never reads it.
 */
export type ParamLabel =
  | 'text'
  | 'search'
  | 'prefix'
  | 'suffix'
  | 'separator'
  | 'target'
  | 'replacement'
  | 'start'
  | 'end'
  | 'input'
  | 'default'
  | 'key'
  | 'value'
  | 'list'
  | 'item'
  | 'position'
  | 'groupId'
  | 'groupName'
  | 'namePrefix'
  | 'nameFragment'
  | 'namePattern'
  | 'version'
  | 'time'
  | 'amount';

/**
 * One parameter of a function signature.
 *
 * - `variadic` — the trailing run of variadic parameters repeats zero or more
 *   times, as a unit (`key, value` in `String.stringSwitch` repeat as a pair).
 *   Variadic parameters must be the last ones in the list.
 * - `optional` — the parameter may be left off. Optional parameters must
 *   trail every required one, and a signature with a variadic run carries none.
 */
export interface CatalogParam {
  readonly type: CatalogValueType;
  readonly label: ParamLabel;
  readonly variadic?: true;
  readonly optional?: true;
}

/** A function whose parameters are pinned by the evaluator or the okta-api skill docs. */
interface PinnedFunction {
  readonly kind: 'function';
  readonly params: readonly CatalogParam[];
  readonly returns: CatalogValueType;
  readonly category: FunctionCategory;
}

/**
 * A single function the panel knows by name and result, whose parameters no
 * source in this repo pins — the evaluator does not implement it and the
 * okta-api skill lists it without an argument list. It has no `params` so no
 * editor can offer argument slots for it until they are pinned.
 */
interface UnpinnedFunction {
  readonly kind: 'function-unpinned';
  readonly returns: CatalogValueType;
  readonly category: FunctionCategory;
}

/**
 * A whole namespace (`Time.*`, `Instant`) the panel treats as one entry: its
 * members are not enumerated, because nothing in this repo pins them.
 */
interface NamespaceEntry {
  readonly kind: 'namespace';
  readonly category: FunctionCategory;
}

/** One catalog entry. */
export type CatalogEntry = PinnedFunction | UnpinnedFunction | NamespaceEntry;

/** A one-parameter shorthand that keeps the parameter's literal type. */
function p<T extends CatalogValueType>(
  type: T,
  label: ParamLabel,
): { readonly type: T; readonly label: ParamLabel } {
  return { type, label };
}

/** A variadic-parameter shorthand that keeps the parameter's literal type. */
function many<T extends CatalogValueType>(
  type: T,
  label: ParamLabel,
): { readonly type: T; readonly label: ParamLabel; readonly variadic: true } {
  return { type, label, variadic: true };
}

/**
 * Every Okta EL function the panel knows. Keys are fully-qualified Okta EL
 * names; a key ending in `.*` (or a bare namespace such as `Instant`) stands for
 * the whole namespace — resolve a call with {@link catalogNameOf}, not a direct
 * lookup.
 *
 * Arities follow the evaluator, which is what the test pins: `String.join` is
 * `separator` then one or more strings — Okta's `(String separator, String...
 * strings)` — declared as one required string and a variadic run, the way the
 * `…Any…` membership functions declare theirs.
 */
export const FUNCTION_CATALOG = {
  'String.toLowerCase': {
    kind: 'function',
    params: [p('string', 'text')],
    returns: 'string',
    category: 'text',
  },
  'String.toUpperCase': {
    kind: 'function',
    params: [p('string', 'text')],
    returns: 'string',
    category: 'text',
  },
  'String.removeSpaces': {
    kind: 'function',
    params: [p('string', 'text')],
    returns: 'string',
    category: 'text',
  },
  'String.substringAfter': {
    kind: 'function',
    params: [p('string', 'text'), p('string', 'separator')],
    returns: 'string',
    category: 'text',
  },
  'String.substringBefore': {
    kind: 'function',
    params: [p('string', 'text'), p('string', 'separator')],
    returns: 'string',
    category: 'text',
  },
  'String.len': {
    kind: 'function',
    params: [p('string', 'text')],
    returns: 'number',
    category: 'text',
  },
  'String.stringContains': {
    kind: 'function',
    params: [p('string', 'text'), p('string', 'search')],
    returns: 'boolean',
    category: 'text',
  },
  'String.startsWith': {
    kind: 'function',
    params: [p('string', 'text'), p('string', 'prefix')],
    returns: 'boolean',
    category: 'text',
  },
  'String.endsWith': {
    kind: 'function',
    params: [p('string', 'text'), p('string', 'suffix')],
    returns: 'boolean',
    category: 'text',
  },
  'Arrays.contains': {
    kind: 'function',
    params: [p('array', 'list'), p('any', 'item')],
    returns: 'boolean',
    category: 'lists',
  },
  'Arrays.isEmpty': {
    kind: 'function',
    params: [p('array', 'list')],
    returns: 'boolean',
    category: 'lists',
  },
  isMemberOfGroup: {
    kind: 'function',
    params: [p('string', 'groupId')],
    returns: 'boolean',
    category: 'membership',
  },
  isMemberOfAnyGroup: {
    kind: 'function',
    params: [p('string', 'groupId'), many('string', 'groupId')],
    returns: 'boolean',
    category: 'membership',
  },
  isMemberOfGroupName: {
    kind: 'function',
    params: [p('string', 'groupName')],
    returns: 'boolean',
    category: 'membership',
  },
  isMemberOfAnyGroupName: {
    kind: 'function',
    params: [p('string', 'groupName'), many('string', 'groupName')],
    returns: 'boolean',
    category: 'membership',
  },
  isMemberOfGroupNameStartsWith: {
    kind: 'function',
    params: [p('string', 'namePrefix')],
    returns: 'boolean',
    category: 'membership',
  },
  isMemberOfGroupNameContains: {
    kind: 'function',
    params: [p('string', 'nameFragment')],
    returns: 'boolean',
    category: 'membership',
  },
  isMemberOfGroupNameRegex: {
    kind: 'function',
    params: [p('string', 'namePattern')],
    returns: 'boolean',
    category: 'membership',
  },
  'String.stringSwitch': {
    kind: 'function',
    params: [
      p('string', 'input'),
      p('string', 'default'),
      many('string', 'key'),
      many('string', 'value'),
    ],
    returns: 'string',
    category: 'text',
  },
  'String.substring': {
    kind: 'function',
    params: [p('string', 'text'), p('number', 'start'), p('number', 'end')],
    returns: 'string',
    category: 'text',
  },
  'String.replace': {
    kind: 'function',
    params: [p('string', 'text'), p('string', 'target'), p('string', 'replacement')],
    returns: 'string',
    category: 'text',
  },
  'String.append': {
    kind: 'function',
    params: [p('string', 'text'), p('string', 'suffix')],
    returns: 'string',
    category: 'text',
  },
  'String.join': {
    kind: 'function',
    params: [p('string', 'separator'), p('string', 'text'), many('string', 'text')],
    returns: 'string',
    category: 'text',
  },
  'Arrays.size': {
    kind: 'function',
    params: [p('array', 'list')],
    returns: 'number',
    category: 'lists',
  },
  'Arrays.toCsvString': {
    kind: 'function',
    params: [p('array', 'list')],
    returns: 'string',
    category: 'lists',
  },
  'Arrays.get': {
    kind: 'function',
    params: [p('array', 'list'), p('number', 'position')],
    returns: 'any',
    category: 'lists',
  },
  'Time.*': { kind: 'namespace', category: 'time' },
  'Convert.*': { kind: 'namespace', category: 'conversion' },
  Instant: { kind: 'namespace', category: 'time' },
  DateTime: { kind: 'namespace', category: 'time' },
  'String.replaceFirst': { kind: 'function-unpinned', returns: 'string', category: 'text' },
  'Arrays.add': {
    kind: 'function',
    params: [p('array', 'list'), p('any', 'item')],
    returns: 'array',
    category: 'lists',
  },
  'Arrays.remove': {
    kind: 'function',
    params: [p('array', 'list'), p('any', 'item')],
    returns: 'array',
    category: 'lists',
  },
  'Arrays.clear': {
    kind: 'function',
    params: [p('array', 'list')],
    returns: 'array',
    category: 'lists',
  },
  // Okta: `Arrays.flatten(list of values)` — `Arrays.flatten(10, {20, 30}, 40)`
  // and `Arrays.flatten('10, 20, 30, 40')`, so one or more values of any kind.
  'Arrays.flatten': {
    kind: 'function',
    params: [p('any', 'item'), many('any', 'item')],
    returns: 'array',
    category: 'lists',
  },
  // Okta's group-claims-only functions (`Groups.contains`, `Groups.startsWith`,
  // `Groups.endsWith`): "designed to work only with group claims. You can't use
  // these functions with property mappings."
  'Groups.*': { kind: 'namespace', category: 'membership' },
  // Identity Engine only: `device.profile.osVersion.versionGreaterThan('14.2.1')`.
  // Okta: compare a version with these, never `<`/`>`, which compare it as text.
  // Classic EL has no spelling for them, so both classic surfaces refuse them.
  'Version.greaterThan': {
    kind: 'function',
    params: [p('string', 'text'), p('string', 'version')],
    returns: 'boolean',
    category: 'text',
  },
  'Version.lessThan': {
    kind: 'function',
    params: [p('string', 'text'), p('string', 'version')],
    returns: 'boolean',
    category: 'text',
  },
  // Identity Engine only: `user.isMemberOf({…}, {…})` and `user.getGroups({…})` with
  // criteria no single Classic membership function states (`group.type`,
  // `group.source.id`, several criteria, several name prefixes). The criteria ride
  // on the call node (`CallNode.criteria`); the arguments are their values in order.
  // Identity Engine only: `user.created.withinDays(7)` — whether a date-time lies
  // within that many days (hours, …) of now. Classic EL has no spelling for them.
  'Within.days': {
    kind: 'function',
    params: [p('any', 'time'), p('number', 'amount')],
    returns: 'boolean',
    category: 'time',
  },
  'Within.hours': {
    kind: 'function',
    params: [p('any', 'time'), p('number', 'amount')],
    returns: 'boolean',
    category: 'time',
  },
  'Within.minutes': {
    kind: 'function',
    params: [p('any', 'time'), p('number', 'amount')],
    returns: 'boolean',
    category: 'time',
  },
  'Within.seconds': {
    kind: 'function',
    params: [p('any', 'time'), p('number', 'amount')],
    returns: 'boolean',
    category: 'time',
  },
  isMemberOfCriteria: {
    kind: 'function',
    params: [many('any', 'value')],
    returns: 'boolean',
    category: 'membership',
  },
  getGroupsCriteria: {
    kind: 'function',
    params: [many('any', 'value')],
    returns: 'array',
    category: 'membership',
  },
} as const satisfies Readonly<Record<string, CatalogEntry>>;

/** A key of {@link FUNCTION_CATALOG}. */
export type CatalogName = keyof typeof FUNCTION_CATALOG;

/** Every catalog key, in declaration order. */
export const CATALOG_NAMES = Object.keys(FUNCTION_CATALOG) as readonly CatalogName[];

/** Whether `key` is a {@link CatalogName}. */
function isCatalogName(key: string): key is CatalogName {
  return Object.prototype.hasOwnProperty.call(FUNCTION_CATALOG, key);
}

/**
 * The catalog key a called function resolves to, or `undefined` for a name the
 * catalog does not know. Matches namespace entries (`Time.now` → `Time.*`,
 * `Instant.x` → `Instant`) as well as exact keys.
 */
export function catalogNameOf(name: string): CatalogName | undefined {
  if (isCatalogName(name)) return name;
  const dot = name.indexOf('.');
  const namespace = dot === -1 ? name : name.slice(0, dot);
  const wildcard = `${namespace}.*`;
  if (isCatalogName(wildcard)) return wildcard;
  if (isCatalogName(namespace)) return namespace;
  return undefined;
}

/**
 * The argument counts a pinned signature accepts: at least `min`, and — when
 * `repeat` is above zero — `min` plus any whole number of `repeat`-sized runs;
 * otherwise at most `max`.
 */
export interface Arity {
  readonly min: number;
  readonly max: number;
  readonly repeat: number;
}

/** The {@link Arity} of a pinned signature's parameter list. */
export function arityOf(params: readonly CatalogParam[]): Arity {
  const fixed = params.filter((param) => !param.variadic);
  const required = fixed.filter((param) => !param.optional).length;
  return { min: required, max: fixed.length, repeat: params.length - fixed.length };
}

/** Whether a pinned signature accepts a call with `argCount` arguments. */
export function acceptsArgCount(params: readonly CatalogParam[], argCount: number): boolean {
  const { min, max, repeat } = arityOf(params);
  if (repeat === 0) return argCount >= min && argCount <= max;
  return argCount >= max && (argCount - max) % repeat === 0;
}

/**
 * Whether the panel's evaluator can answer a call to `name`:
 *
 * - `always` — in `SUPPORTED_FUNCTIONS`.
 * - `with-group-context` — a group-membership function, answered only when the
 *   user's complete group list is supplied.
 * - `never` — the evaluator reports any call to it unevaluable.
 */
export function evaluabilityOf(name: string): 'always' | 'with-group-context' | 'never' {
  if (SUPPORTED_FUNCTIONS.has(name)) return 'always';
  if (GROUP_MEMBERSHIP_FUNCTIONS.has(name)) return 'with-group-context';
  return 'never';
}

/** Whether the evaluator can answer a call to `name` at all (see {@link evaluabilityOf}). */
export function isEvaluable(name: string): boolean {
  return evaluabilityOf(name) !== 'never';
}

/**
 * Why a function is refused outright — a code, never a sentence (`docs/claims.md`).
 *
 * - `okta-rejects-in-group-rule` — Okta itself rejects it inside a group-rule condition.
 * - `org-timezone-unreadable`    — its answer depends on the org's timezone, which the panel cannot read.
 * - `java-regex-target`          — its target is a Java regex the bounded engine does not yet extend to.
 * - `returns-collection`         — it returns a collection, which no comparison here accepts.
 * - `group-claims-only`          — Okta documents it for group claims only, not for any expression surface here.
 * - `oie-only`                   — it exists only in Identity Engine EL; Classic EL has no spelling for it.
 * - `not-in-oie-reference`       — Okta's Identity Engine EL reference does not list it; read, never offered.
 * - `no-oie-spelling`            — Identity Engine EL has no way to write it (no `isMemberOf` criterion does).
 * - `read-only-shape`            — read and stated, but the editor has no rows to write it with.
 */
export type RefusalReason =
  | 'okta-rejects-in-group-rule'
  | 'org-timezone-unreadable'
  | 'java-regex-target'
  | 'returns-collection'
  | 'group-claims-only'
  | 'oie-only'
  | 'not-in-oie-reference'
  | 'no-oie-spelling'
  | 'read-only-shape';

/** The sources Classic EL reads from (`user.department`, `appuser.email`, …). */
export const CLASSIC_SOURCE_IDS = ['user', 'appuser', 'app', 'source'] as const;

/**
 * Identity Engine EL's context objects in an app sign-in rule: the request's
 * risk and behaviours, the signing-in device, and the session. They describe
 * the sign-in attempt, not the user.
 */
export const OIE_CONTEXT_SOURCE_IDS = ['security', 'device', 'session', 'accessRequest'] as const;

/**
 * Every source an expression can read from. Which ones a surface offers is the
 * surface's call.
 */
export const SOURCE_IDS = [...CLASSIC_SOURCE_IDS, ...OIE_CONTEXT_SOURCE_IDS] as const;

/** One of {@link SOURCE_IDS}. */
export type SourceId = (typeof SOURCE_IDS)[number];

/**
 * What an expression on a surface must produce: `boolean` for a condition, or
 * `value` for an expression whose result is the answer (a mapped attribute).
 */
export type SurfaceResult = 'boolean' | 'value';

/**
 * Every surface an expression is written for: a group rule's condition, a
 * profile attribute mapping, or an app sign-in policy rule's custom expression.
 * {@link SURFACES} declares what each allows.
 */
export type Surface = 'groupRule' | 'profileMapping' | 'appSignIn' | 'accountManagement';

/**
 * An internal property a surface reads on one of its sources: through an
 * accessor call (`user.getInternalProperty("status")`, Classic), or — with
 * `form: 'member'` — as a plain member (`user.status`, Identity Engine), where
 * `accessor` is unused.
 */
export interface InternalProperty {
  readonly name: string;
  readonly source: SourceId;
  readonly accessor: string;
  readonly category: FunctionCategory;
  readonly form?: 'member';
}

/**
 * An Okta EL general operator a surface may offer beyond comparison and the
 * connectives:
 *
 * - `concat` — `+` joining two strings (`user.firstName + " " + user.lastName`),
 *   which Okta's expression reference lists under its general operators.
 */
export type SurfaceOperator = 'concat';

/**
 * Which spelling of Okta EL a surface is written in:
 *
 * - `classic` — Okta Classic EL: attributes read as `user.department`, and the
 *   function catalog above. Every surface declared here is classic.
 * - `oie` — Identity Engine EL (`user.profile.department`, its own function
 *   names). A slot only: no surface is declared in it, and anything keyed by
 *   dialect (the sentence lens's writers) has no `oie` entry until one is.
 */
export type Dialect = 'classic' | 'oie';

/** What one surface allows: its sources, result type, operators and function partition. */
export interface SurfaceSpec {
  /** The EL dialect the surface's expressions are written in ({@link Dialect}). */
  readonly dialect: Dialect;
  readonly sources: readonly SourceId[];
  readonly internalProperties: readonly InternalProperty[];
  readonly result: SurfaceResult;
  /** The general operators the surface offers ({@link SurfaceOperator}). */
  readonly operators: readonly SurfaceOperator[];
  /** Catalog entries the surface offers. With `refused`, partitions the catalog. */
  readonly allowed: readonly CatalogName[];
  /** Catalog entries the surface refuses, each with its reason code. */
  readonly refused: Readonly<Partial<Record<CatalogName, RefusalReason>>>;
}

/**
 * Every surface an expression is written for, and what each allows.
 *
 * - `groupRule` — a group rule's condition. Reads `user` only: Okta does not
 *   resolve `app.*` or `session.*` in a group-rule condition, and rejects the
 *   `Convert` and `Time` families there (okta-api skill,
 *   `groups-and-rules.md`). Its refusals mirror the permanent-refusal list in
 *   `docs/claims.md` ("Every withheld answer is scheduled work"). It offers
 *   `+` string concatenation: Okta lists `+` among its general operators, and
 *   nothing this repo holds says a group rule rejects it.
 * - `profileMapping` — a profile attribute mapping, declared but not yet built:
 *   it reads `user`, `appuser`, `app` and `source`, and its result is a value.
 *   It refuses nothing yet; its refusals are pinned when the mapping surface
 *   is built, from what Okta accepts in a mapping.
 */
/** The Identity-Engine-only catalog entries, as every classic surface refuses them. */
const OIE_ONLY_REFUSALS = {
  'Version.greaterThan': 'oie-only',
  'Version.lessThan': 'oie-only',
  isMemberOfCriteria: 'oie-only',
  getGroupsCriteria: 'oie-only',
  'Within.days': 'oie-only',
  'Within.hours': 'oie-only',
  'Within.minutes': 'oie-only',
  'Within.seconds': 'oie-only',
} as const satisfies Readonly<Partial<Record<CatalogName, RefusalReason>>>;

/**
 * The user's top-level properties Identity Engine EL reads as plain members
 * (`user.status`, not `user.profile.status`), per Okta's Identity Engine EL
 * reference. Everything else on `user.` is read through `user.profile.`.
 */
const OIE_USER_PROPERTIES = [
  { name: 'id', source: 'user', accessor: '', category: 'status', form: 'member' },
  { name: 'status', source: 'user', accessor: '', category: 'status', form: 'member' },
  { name: 'created', source: 'user', accessor: '', category: 'time', form: 'member' },
  { name: 'lastUpdated', source: 'user', accessor: '', category: 'time', form: 'member' },
  { name: 'passwordChanged', source: 'user', accessor: '', category: 'time', form: 'member' },
  { name: 'lastLogin', source: 'user', accessor: '', category: 'time', form: 'member' },
] as const satisfies readonly InternalProperty[];

/**
 * What an Identity Engine custom expression offers: what Okta's Identity Engine
 * reference lists with a spelling in that dialect. The rest is refused with a
 * reason — read, never offered.
 */
const OIE_ALLOWED = [
  'String.toLowerCase',
  'String.toUpperCase',
  'String.removeSpaces',
  'String.substringAfter',
  'String.substringBefore',
  'String.len',
  'String.stringContains',
  'String.substring',
  'String.replace',
  'Arrays.contains',
  'Arrays.isEmpty',
  'Arrays.size',
  'isMemberOfGroup',
  'isMemberOfAnyGroup',
  'isMemberOfGroupName',
  'isMemberOfAnyGroupName',
  'isMemberOfGroupNameStartsWith',
  'Version.greaterThan',
  'Version.lessThan',
  'Within.days',
  'Within.hours',
  'Within.minutes',
  'Within.seconds',
] as const satisfies readonly CatalogName[];

/** What an Identity Engine custom expression refuses, each with its reason. */
const OIE_REFUSED = {
  'String.startsWith': 'not-in-oie-reference',
  'String.endsWith': 'not-in-oie-reference',
  'String.stringSwitch': 'not-in-oie-reference',
  'String.append': 'not-in-oie-reference',
  'String.join': 'not-in-oie-reference',
  'Arrays.get': 'not-in-oie-reference',
  'Arrays.toCsvString': 'not-in-oie-reference',
  isMemberOfGroupNameContains: 'no-oie-spelling',
  isMemberOfGroupNameRegex: 'no-oie-spelling',
  'Time.*': 'org-timezone-unreadable',
  'Convert.*': 'not-in-oie-reference',
  Instant: 'org-timezone-unreadable',
  DateTime: 'org-timezone-unreadable',
  'String.replaceFirst': 'java-regex-target',
  'Arrays.add': 'returns-collection',
  'Arrays.remove': 'returns-collection',
  'Arrays.clear': 'returns-collection',
  'Arrays.flatten': 'returns-collection',
  'Groups.*': 'group-claims-only',
  isMemberOfCriteria: 'read-only-shape',
  getGroupsCriteria: 'read-only-shape',
} as const satisfies Readonly<Partial<Record<CatalogName, RefusalReason>>>;

export const SURFACES = {
  groupRule: {
    dialect: 'classic',
    sources: ['user'],
    /**
     * Internal properties readable through `accessor`. Not yet evaluable: the
     * evaluator does not support `getInternalProperty`, and
     * {@link isEvaluable}(`'getInternalProperty'`) reports so — the builder must
     * not claim a status clause evaluable until it does.
     */
    internalProperties: [
      { name: 'status', source: 'user', accessor: 'getInternalProperty', category: 'status' },
    ],
    result: 'boolean',
    operators: ['concat'],
    allowed: [
      'String.toLowerCase',
      'String.toUpperCase',
      'String.removeSpaces',
      'String.substringAfter',
      'String.substringBefore',
      'String.len',
      'String.stringContains',
      'String.startsWith',
      'String.endsWith',
      'Arrays.contains',
      'Arrays.isEmpty',
      'isMemberOfGroup',
      'isMemberOfAnyGroup',
      'isMemberOfGroupName',
      'isMemberOfAnyGroupName',
      'isMemberOfGroupNameStartsWith',
      'isMemberOfGroupNameContains',
      'isMemberOfGroupNameRegex',
      'String.stringSwitch',
      'String.substring',
      'String.replace',
      'String.append',
      'String.join',
      'Arrays.size',
      'Arrays.toCsvString',
      'Arrays.get',
    ],
    refused: {
      'Time.*': 'okta-rejects-in-group-rule',
      'Convert.*': 'okta-rejects-in-group-rule',
      Instant: 'org-timezone-unreadable',
      DateTime: 'org-timezone-unreadable',
      'String.replaceFirst': 'java-regex-target',
      'Arrays.add': 'returns-collection',
      'Arrays.remove': 'returns-collection',
      'Arrays.clear': 'returns-collection',
      'Arrays.flatten': 'returns-collection',
      'Groups.*': 'group-claims-only',
      ...OIE_ONLY_REFUSALS,
    },
  },
  profileMapping: {
    dialect: 'classic',
    sources: ['user', 'appuser', 'app', 'source'],
    internalProperties: [],
    result: 'value',
    operators: ['concat'],
    allowed: CATALOG_NAMES.filter((name) => name !== 'Groups.*' && !(name in OIE_ONLY_REFUSALS)),
    refused: { 'Groups.*': 'group-claims-only', ...OIE_ONLY_REFUSALS },
  },
  /**
   * An `ACCESS_POLICY` rule's `conditions.elCondition.condition`: Identity
   * Engine EL, a boolean. Okta: "All policy conditions, as well as conditions
   * for at least one rule must be met" — the expression is one condition among
   * the rule's others, never the rule's whole verdict.
   *
   * Allowed is what Okta's Identity Engine reference lists with a spelling in
   * that dialect; what it does not list is read and never offered.
   */
  appSignIn: {
    dialect: 'oie',
    sources: ['user', 'security', 'device', 'session'],
    internalProperties: OIE_USER_PROPERTIES,
    result: 'boolean',
    operators: ['concat'],
    allowed: OIE_ALLOWED,
    refused: OIE_REFUSED,
  },
  /**
   * The Okta account management policy's rules: the same `elCondition`, on the
   * one `ACCESS_POLICY` whose `_embedded.resourceType` is
   * `END_USER_ACCOUNT_MANAGEMENT`. Its rules also read `accessRequest` — the
   * operation (`enroll`, `unenroll`, `recover`, `unlockAccount`) and the
   * authenticator it is for — per Okta's account management policy guide.
   */
  accountManagement: {
    dialect: 'oie',
    sources: ['user', 'security', 'device', 'session', 'accessRequest'],
    internalProperties: OIE_USER_PROPERTIES,
    result: 'boolean',
    operators: ['concat'],
    allowed: OIE_ALLOWED,
    refused: OIE_REFUSED,
  },
} as const satisfies { readonly [S in Surface]: SurfaceSpec };
