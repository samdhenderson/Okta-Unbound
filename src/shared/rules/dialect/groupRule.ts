/**
 * @module shared/rules/dialect/groupRule
 * @description The Okta group-rule expression dialect, as typed data for the rule builder:
 * which variables and internal properties a condition may read, the role each Okta EL
 * function plays in a visual row, which operators a subject of each type offers, and the
 * limits Okta enforces on a rule.
 *
 * @remarks
 * - It is a view over the function catalog (`./catalog`): the variables, internal properties
 *   and refused functions are the catalog's `groupRule` surface, and a transform's arity and
 *   types are read off its catalog signature.
 * - What this module adds is the row grammar, the `role` each allowed function plays in a
 *   visual row, which stays until the expression tree retires the rows.
 * - Evaluability is not declared here. Whether the panel can evaluate a function is owned by
 *   the evaluator (`SUPPORTED_FUNCTIONS`, `GROUP_MEMBERSHIP_FUNCTIONS` in
 *   `shared/ruleEvaluator`) and read through {@link evaluabilityOf} / {@link isEvaluable},
 *   so the two cannot drift.
 * - The table only says how the builder models a function; the co-located test pins every
 *   modelled function as evaluator-supported and every refused one as not.
 * - The refused set mirrors the permanent-refusal list in `docs/claims.md` ("Every withheld
 *   answer is scheduled work"); the test reads that paragraph.
 *
 * @see docs/rule-expression.md
 */

import { MAX_EXPRESSION_LENGTH } from '../ruleParser';
import { MAX_RULE_NAME_LENGTH, MAX_RULE_TARGETS } from '../ruleTargets';
import {
  catalogNameOf,
  FUNCTION_CATALOG,
  SURFACES,
  type CatalogName,
  type RefusalReason,
  type ValueType,
} from './catalog';

export { evaluabilityOf, isEvaluable, type RefusalReason } from './catalog';

/** A value type a subject or function operand can have in a group-rule condition. */
export type DialectValueType = ValueType;

/**
 * Every operator id a visual row can carry. A closed union: the builder
 * branches on these ids, and copy for each lives in the UI, never here.
 */
export const OPERATOR_IDS = [
  'eq',
  'ne',
  'lt',
  'lte',
  'gt',
  'gte',
  'is-set',
  'not-set',
  'includes',
  'is-empty',
] as const;

/** One of {@link OPERATOR_IDS}. */
export type OperatorId = (typeof OPERATOR_IDS)[number];

/**
 * A function that rewrites a subject before it is compared, rendered as a pill on the
 * row's attribute (`String.toLowerCase(user.email)`).
 */
interface TransformFunction {
  readonly role: 'transform';
  /** Total argument count, the subject included. */
  readonly arity: number;
  /** Type of the subject the transform accepts. */
  readonly in: DialectValueType;
  /** Type the transform produces, which decides the row's operators. */
  readonly out: DialectValueType;
  /** Whether the pill takes a second argument (a separator) from the admin. */
  readonly takesArg: boolean;
  /** Plain-English pill label. */
  readonly label: string;
}

/** A function that answers a yes/no question, rendered as a row's operator. */
interface TestFunction {
  readonly role: 'test';
  /** Plain-English operator label. */
  readonly label: string;
}

/**
 * A function the evaluator supports but the builder does not model as a row
 * part; a clause using one is kept as written (an island).
 */
interface OtherFunction {
  readonly role: 'other';
}

/** A function (or whole namespace) the builder refuses, with the reason code. */
interface RefusedFunction {
  readonly role: 'refused';
  readonly reason: RefusalReason;
}

/** The role one function plays in the builder. */
export type DialectFunction = TransformFunction | TestFunction | OtherFunction | RefusedFunction;

/** A row role: every role but `refused`, which the surface's refusals supply. */
type RowRole = TransformFunction | TestFunction | OtherFunction;

/** A function the `groupRule` surface allows. */
type GroupRuleAllowedName = (typeof SURFACES.groupRule.allowed)[number];

/** The catalog signature shape a transform role can be read off. */
interface TransformableSignature {
  readonly params: readonly [{ readonly type: DialectValueType }, ...unknown[]];
  readonly returns: DialectValueType;
}

/** An allowed function whose first parameter and result are concrete value types. */
type TransformableName = {
  [K in GroupRuleAllowedName]: (typeof FUNCTION_CATALOG)[K] extends TransformableSignature
    ? K
    : never;
}[GroupRuleAllowedName];

/**
 * A transform role read off the function's catalog signature: its arity is the
 * parameter count, it accepts its first parameter's type and produces the
 * function's return type, and it takes an admin argument when it has a second
 * parameter.
 */
function transform(name: TransformableName, label: string): TransformFunction {
  const signature: TransformableSignature = FUNCTION_CATALOG[name];
  const arity = signature.params.length;
  return {
    role: 'transform',
    arity,
    in: signature.params[0].type,
    out: signature.returns,
    takesArg: arity === 2,
    label,
  };
}

/**
 * The row role of every function the `groupRule` surface allows. The
 * `satisfies` clause requires exactly the surface's allowed set, so a function
 * the surface allows cannot go unmodelled.
 */
const ROW_ROLES = {
  'String.toLowerCase': transform('String.toLowerCase', 'lowercased'),
  'String.toUpperCase': transform('String.toUpperCase', 'uppercased'),
  'String.removeSpaces': transform('String.removeSpaces', 'without spaces'),
  'String.substringAfter': transform('String.substringAfter', 'text after'),
  'String.substringBefore': transform('String.substringBefore', 'text before'),
  'String.len': transform('String.len', 'length of'),
  'String.stringContains': { role: 'test', label: 'contains' },
  'String.startsWith': { role: 'test', label: 'starts with' },
  'String.endsWith': { role: 'test', label: 'ends with' },
  'Arrays.contains': { role: 'test', label: 'includes' },
  'Arrays.isEmpty': { role: 'test', label: 'is empty' },
  isMemberOfGroup: { role: 'test', label: 'is a member of group' },
  isMemberOfAnyGroup: { role: 'test', label: 'is a member of any of the groups' },
  isMemberOfGroupName: { role: 'test', label: 'is a member of the group named' },
  isMemberOfAnyGroupName: { role: 'test', label: 'is a member of any group named' },
  isMemberOfGroupNameStartsWith: {
    role: 'test',
    label: 'is a member of a group whose name starts with',
  },
  isMemberOfGroupNameContains: {
    role: 'test',
    label: 'is a member of a group whose name contains',
  },
  isMemberOfGroupNameRegex: {
    role: 'test',
    label: 'is a member of a group whose name matches',
  },
  'String.stringSwitch': { role: 'other' },
  'String.substring': { role: 'other' },
  'String.replace': { role: 'other' },
  'String.append': { role: 'other' },
  'String.join': { role: 'other' },
  'Arrays.size': { role: 'other' },
  'Arrays.toCsvString': { role: 'other' },
  'Arrays.get': { role: 'other' },
} as const satisfies { readonly [K in GroupRuleAllowedName]: RowRole };

/** The `groupRule` surface's refusals as `refused` roles, in declaration order. */
const REFUSED_ROLES: Readonly<Partial<Record<CatalogName, RefusedFunction>>> = Object.fromEntries(
  Object.entries(SURFACES.groupRule.refused).map(([name, reason]) => {
    const role: RefusedFunction = { role: 'refused', reason };
    return [name, role];
  }),
);

/**
 * The group-rule dialect. Function keys are fully-qualified Okta EL names; a key
 * ending in `.*` (or a bare namespace such as `Instant`) refuses the whole
 * namespace, so match a call with {@link functionRoleOf}, not a direct lookup.
 */
export const GROUP_RULE_DIALECT = {
  surface: 'groupRule',
  /** Variables a condition may read. */
  variables: SURFACES.groupRule.sources,
  /**
   * Internal properties readable through `accessor`. Not yet evaluable: the evaluator does
   * not support `getInternalProperty`, and {@link isEvaluable}(`'getInternalProperty'`)
   * reports so, so the builder must not claim a status clause evaluable until it does.
   */
  internalProperties: SURFACES.groupRule.internalProperties,
  /** Allowed functions in their row roles, then the surface's refusals. */
  functions: { ...ROW_ROLES, ...REFUSED_ROLES },
  /**
   * Operators a row offers per subject type. Relational operators are not
   * offered on strings: the evaluator declines a relational string comparison,
   * so a row built from one could never be previewed.
   */
  operatorsByType: {
    string: ['eq', 'ne', 'is-set', 'not-set'],
    number: ['eq', 'ne', 'lt', 'lte', 'gt', 'gte'],
    boolean: ['eq', 'ne'],
    array: ['includes', 'is-empty'],
  },
  limits: {
    /** Characters in a rule name (Okta). */
    ruleNameLength: MAX_RULE_NAME_LENGTH,
    /** Target groups per rule (Okta). */
    targetsPerRule: MAX_RULE_TARGETS,
    /** Excluded users per rule (Okta). */
    exclusionsPerRule: 100,
    /** Group rules per org (Okta). */
    rulesPerOrg: 2000,
    /** Longest expression the evaluator will parse at all. */
    expressionLength: MAX_EXPRESSION_LENGTH,
  },
} as const satisfies {
  surface: 'groupRule';
  variables: readonly string[];
  internalProperties: readonly { name: string; accessor: string }[];
  functions: Readonly<Record<string, DialectFunction>>;
  operatorsByType: Readonly<Record<DialectValueType, readonly OperatorId[]>>;
  limits: Readonly<Record<string, number>>;
};

/**
 * The dialect role of a called function, or `undefined` for a name the dialect
 * does not know. Matches namespace refusals (`Time.now` → `Time.*`, `Instant.x` →
 * `Instant`) as well as exact keys.
 */
export function functionRoleOf(name: string): DialectFunction | undefined {
  const key = catalogNameOf(name);
  if (key === undefined) return undefined;
  const functions: Readonly<Partial<Record<CatalogName, DialectFunction>>> =
    GROUP_RULE_DIALECT.functions;
  return functions[key];
}
