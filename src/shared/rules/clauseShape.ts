/**
 * @module shared/rules/clauseShape
 * @description The syntactic recognisers over a parsed Okta group-rule condition: what a
 * clause is, read off the jsep AST with no evaluation involved. Shared by the explain tree
 * (`explainExpression`) and anything else that has to project the same AST into structure.
 *
 * @remarks
 * - It holds the node narrowers, the unparser ({@link stringifyNode}), connective flattening
 *   ({@link connectiveKindOf}, {@link collectConnectiveOperands}), `user.*` read recognition
 *   ({@link attributePathOf}, {@link attributeNameOf}, {@link childExpressions}), the
 *   operator and function tables, and the {@link LeafPredicate} recogniser
 *   ({@link leafPredicateOf}, {@link subjectDescriptionOf}, {@link negatePredicate}).
 * - Everything here is exact or absent: a shape not recognised precisely yields `undefined`,
 *   never an approximation.
 * - It imports `jsep` for types only, so it cannot parse, and it logs nothing.
 * - Every literal and attribute name it hands back is untrusted tenant data: render
 *   escaped, never log.
 *
 * @see docs/rule-builder.md
 */

import type jsep from 'jsep';
import {
  RULE_CONJUNCTIVE_OPERATORS,
  RULE_DISJUNCTIVE_OPERATORS,
  RULE_NEGATION_OPERATORS,
  type RuleExprValue,
} from '../ruleEvaluator';
import { isBraceList, isElvisExpression, WORD_OPERATOR_SYMBOL } from './ruleParser';

/**
 * How an `isMemberOf*` argument identifies the group it asks about. `nameRegex` is
 * the tenant-authored pattern of `isMemberOfGroupNameRegex`, evaluated by
 * `shared/rules/safeRegex` with full-match semantics.
 */
export type ClauseGroupMatch = 'id' | 'name' | 'nameStartsWith' | 'nameContains' | 'nameRegex';

/** A {@link SubjectTransform} that takes no argument beyond the value it transforms. */
export type UnarySubjectTransformFn =
  'toLowerCase' | 'toUpperCase' | 'removeSpaces' | 'len' | 'size' | 'toCsvString';

/** A {@link SubjectTransform} that also takes a string-literal separator. */
export type SeparatorSubjectTransformFn = 'substringAfter' | 'substringBefore';

/**
 * A value-transforming Okta EL function this module can describe in words: a closed set,
 * listed only where there is an unambiguous English reading (`String.toLowerCase` →
 * "lowercased", `String.substringAfter(x, "@")` → the part after `"@"`). Discriminated on
 * `fn`. The separator forms are recognised only when the separator is a string literal; a
 * clause using `String.substring`, `String.stringSwitch`, or a non-literal separator carries
 * no {@link LeafPredicate} at all.
 */
export type SubjectTransform =
  | { readonly fn: UnarySubjectTransformFn }
  | {
      readonly fn: SeparatorSubjectTransformFn;
      /** The literal separator the value is split at. **Untrusted:** render escaped. */
      readonly separator: string;
    };

/** The attribute a clause is *about*, plus the functions wrapped around it. */
export interface SubjectDescription {
  /**
   * The attribute's display path, in the same normalised form as
   * `AttributeRead.path` in `explainExpression` (`user.department`,
   * `user["cost center"]`), so a
   * description and the evidence line under it name the attribute identically.
   * **Untrusted:** render escaped.
   */
  readonly path: string;
  /**
   * The transforms wrapped around {@link path}, **innermost first**:
   * `String.toLowerCase(String.removeSpaces(user.x))` is
   * `[{ fn: 'removeSpaces' }, { fn: 'toLowerCase' }]`. Empty for a bare attribute read.
   */
  readonly transforms: readonly SubjectTransform[];
}

/** The comparison a `compare` predicate makes, normalised to subject-on-left. */
export type ComparisonOperator = 'eq' | 'ne' | 'lt' | 'lte' | 'gt' | 'gte';

/**
 * What a leaf clause says, as data: the structured half of `LeafClauseNode.expressionText`
 * in `explainExpression`.
 *
 * Recognised syntactically off the same AST nodes the clause was evaluated from, with no
 * evaluation involved: it states what the rule asks, never what the answer was. Where
 * recognition is uncertain the field is absent rather than approximate, and a caller with
 * no predicate prints the clause text instead. Data, never prose; the wording lives in the
 * UI.
 */
export type LeafPredicate =
  | {
      readonly form: 'compare';
      readonly subject: SubjectDescription;
      readonly operator: ComparisonOperator;
      readonly operand: RuleExprValue;
    }
  | {
      readonly form: 'compare-subjects';
      readonly left: SubjectDescription;
      readonly operator: ComparisonOperator;
      readonly right: SubjectDescription;
    }
  | {
      readonly form: 'contains' | 'starts-with' | 'ends-with';
      readonly subject: SubjectDescription;
      readonly operand: string;
      readonly negated: boolean;
    }
  | {
      readonly form: 'array-contains';
      readonly subject: SubjectDescription;
      readonly operand: RuleExprValue;
      readonly negated: boolean;
    }
  | { readonly form: 'empty'; readonly subject: SubjectDescription; readonly negated: boolean }
  | {
      readonly form: 'boolean-attribute';
      readonly subject: SubjectDescription;
      readonly negated: boolean;
    };

/** Whether a `ConnectiveNode` (`explainExpression`) joins its children with `&&` or with `||`. */
export type ClauseConnectiveKind = 'and' | 'or';

// jsep's `Expression` carries an index signature, so each node shape is narrowed
// explicitly.

export function asLiteral(node: jsep.Expression): jsep.Literal | undefined {
  return node.type === 'Literal' ? (node as jsep.Literal) : undefined;
}

export function asIdentifier(node: jsep.Expression): jsep.Identifier | undefined {
  return node.type === 'Identifier' ? (node as jsep.Identifier) : undefined;
}

export function asMemberExpression(node: jsep.Expression): jsep.MemberExpression | undefined {
  return node.type === 'MemberExpression' ? (node as jsep.MemberExpression) : undefined;
}

export function asCallExpression(node: jsep.Expression): jsep.CallExpression | undefined {
  return node.type === 'CallExpression' ? (node as jsep.CallExpression) : undefined;
}

export function asUnaryExpression(node: jsep.Expression): jsep.UnaryExpression | undefined {
  return node.type === 'UnaryExpression' ? (node as jsep.UnaryExpression) : undefined;
}

export function asBinaryExpression(node: jsep.Expression): jsep.BinaryExpression | undefined {
  return node.type === 'BinaryExpression' ? (node as jsep.BinaryExpression) : undefined;
}

function asCompound(node: jsep.Expression): jsep.Compound | undefined {
  return node.type === 'Compound' ? (node as jsep.Compound) : undefined;
}

function asArrayExpression(node: jsep.Expression): jsep.ArrayExpression | undefined {
  return node.type === 'ArrayExpression' ? (node as jsep.ArrayExpression) : undefined;
}

function asConditionalExpression(node: jsep.Expression): jsep.ConditionalExpression | undefined {
  return node.type === 'ConditionalExpression' ? (node as jsep.ConditionalExpression) : undefined;
}

/** Placeholder for a node shape the unparser does not model. Plain text, never markup. */
const UNPRINTABLE_NODE = '[unsupported expression]';

/** {@link stringifyNode}'s unguarded recursion. */
function printNode(node: jsep.Expression): string {
  const literal = asLiteral(node);
  // `raw` preserves the tenant's own quoting; `value` is the fallback for a node
  // a jsep plugin might add without one.
  if (literal) return typeof literal.raw === 'string' ? literal.raw : String(literal.value);

  const identifier = asIdentifier(node);
  if (identifier) return identifier.name;

  const member = asMemberExpression(node);
  if (member) {
    const object = printNode(member.object);
    return member.computed
      ? `${object}[${printNode(member.property)}]`
      : `${object}.${printNode(member.property)}`;
  }

  const call = asCallExpression(node);
  if (call) {
    const args = call.arguments.map(printNode).join(', ');
    return `${printNode(call.callee)}(${args})`;
  }

  const unary = asUnaryExpression(node);
  if (unary) {
    // A word operator (`not`, `NOT`) needs a space or it fuses with its operand.
    const separator = /^[a-z]/i.test(unary.operator) ? ' ' : '';
    return `${unary.operator}${separator}${printOperand(unary.argument)}`;
  }

  const binary = asBinaryExpression(node);
  if (binary) {
    return `${printOperand(binary.left)} ${binary.operator} ${printOperand(binary.right)}`;
  }

  const compound = asCompound(node);
  if (compound) return compound.body.map(printNode).join(' ');

  const array = asArrayExpression(node);
  if (array) {
    const items = array.elements.map((el) => (el ? printNode(el) : '')).join(', ');
    // The bracket the source wrote: `{…}` is Okta's list literal, `[…]` is kept as written.
    return isBraceList(array) ? `{${items}}` : `[${items}]`;
  }

  const conditional = asConditionalExpression(node);
  if (conditional) {
    return `${printOperand(conditional.test)} ? ${printOperand(conditional.consequent)} : ${printOperand(conditional.alternate)}`;
  }

  if (isElvisExpression(node)) {
    return `${printOperand(node.left)} ?: ${printNode(node.right)}`;
  }

  if (node.type === 'ThisExpression') return 'this';
  return UNPRINTABLE_NODE;
}

/** {@link stringifyOperand}'s unguarded recursion. */
function printOperand(node: jsep.Expression): string {
  const text = printNode(node);
  const loose =
    asBinaryExpression(node) || asConditionalExpression(node) || isElvisExpression(node);
  return loose ? `(${text})` : text;
}

/**
 * Reconstruct a node's source text. jsep records no source offsets, so clause text
 * is unparsed from the AST. Output is plain text, rendered through React's
 * escaping and never as HTML.
 *
 * A tree nested deep enough to exhaust the stack while printing yields the
 * plain placeholder rather than a throw into the explainer.
 */
export function stringifyNode(node: jsep.Expression): string {
  try {
    return printNode(node);
  } catch {
    return UNPRINTABLE_NODE;
  }
}

/**
 * {@link stringifyNode}, parenthesising a nested binary, ternary or Elvis so precedence
 * stays visible and the text still reads as the same tree.
 */
export function stringifyOperand(node: jsep.Expression): string {
  try {
    return printOperand(node);
  } catch {
    return UNPRINTABLE_NODE;
  }
}

/** `isMemberOf*` function → the group field its arguments are matched against. */
export const GROUP_MATCH_BY_FUNCTION = new Map<string, ClauseGroupMatch>([
  ['isMemberOfGroup', 'id'],
  ['isMemberOfAnyGroup', 'id'],
  ['isMemberOfGroupName', 'name'],
  ['isMemberOfAnyGroupName', 'name'],
  ['isMemberOfGroupNameStartsWith', 'nameStartsWith'],
  ['isMemberOfGroupNameContains', 'nameContains'],
  ['isMemberOfGroupNameRegex', 'nameRegex'],
]);

// Predicate description: purely syntactic recognition over the same AST nodes the
// clause is evaluated from. Anything not recognised exactly yields no description.

/** Fully-qualified callee name: `String.toLowerCase`, or a bare `isMemberOfGroup`. */
export function calleeNameOf(call: jsep.CallExpression): string | undefined {
  const identifier = asIdentifier(call.callee);
  if (identifier) return identifier.name;
  const member = asMemberExpression(call.callee);
  if (!member || member.computed) return undefined;
  const object = asIdentifier(member.object);
  const property = asIdentifier(member.property);
  return object && property ? `${object.name}.${property.name}` : undefined;
}

/** Okta EL function → the {@link SubjectTransform} it applies to its one argument. */
export const SUBJECT_TRANSFORM_BY_FUNCTION = new Map<string, UnarySubjectTransformFn>([
  ['String.toLowerCase', 'toLowerCase'],
  ['String.toUpperCase', 'toUpperCase'],
  ['String.removeSpaces', 'removeSpaces'],
  ['String.len', 'len'],
  ['Arrays.size', 'size'],
  ['Arrays.toCsvString', 'toCsvString'],
]);

/**
 * Okta EL function → the separator {@link SubjectTransform} it applies to its first
 * argument, split at its second (which must be a string literal to be recognised).
 */
const SEPARATOR_TRANSFORM_BY_FUNCTION = new Map<string, SeparatorSubjectTransformFn>([
  ['String.substringAfter', 'substringAfter'],
  ['String.substringBefore', 'substringBefore'],
]);

/** Binary operator (symbolic and Okta's word forms) → {@link ComparisonOperator}. */
const SYMBOL_COMPARISONS: ReadonlyArray<readonly [string, ComparisonOperator]> = [
  ['==', 'eq'],
  ['===', 'eq'],
  ['!=', 'ne'],
  ['!==', 'ne'],
  ['<', 'lt'],
  ['<=', 'lte'],
  ['>', 'gt'],
  ['>=', 'gte'],
];

export const COMPARISON_OPERATORS = new Map<string, ComparisonOperator>([
  ...SYMBOL_COMPARISONS,
  // SpEL's word forms in every spelling (`eq`, `EQ`, `gt`, `Le`, …), by the symbol they mean.
  ...[...WORD_OPERATOR_SYMBOL].flatMap(([word, symbol]) => {
    const comparison = SYMBOL_COMPARISONS.find(([text]) => text === symbol)?.[1];
    return comparison ? [[word, comparison] as const] : [];
  }),
]);

/**
 * A `user.*` read, optionally wrapped in {@link SUBJECT_TRANSFORM_BY_FUNCTION}
 * calls or `String.substringAfter/Before` with a string-literal separator, or `undefined`
 * for anything else. Transforms come back innermost first, the order they are applied in.
 */
export function subjectDescriptionOf(node: jsep.Expression): SubjectDescription | undefined {
  const path = attributePathOf(node);
  if (path !== undefined) return { path, transforms: [] };

  const call = asCallExpression(node);
  if (!call) return undefined;
  const transform = subjectTransformOf(call);
  if (!transform) return undefined;

  const argument = call.arguments[0];
  const inner = argument ? subjectDescriptionOf(argument) : undefined;
  if (!inner) return undefined;
  return { path: inner.path, transforms: [...inner.transforms, transform] };
}

/**
 * The transform a call applies to its first argument, or `undefined` when the call
 * is not exactly a recognised transform: wrong arity, an unlisted function, or a separator
 * that is not a string literal.
 */
function subjectTransformOf(call: jsep.CallExpression): SubjectTransform | undefined {
  const name = calleeNameOf(call);
  if (name === undefined) return undefined;

  const unary = SUBJECT_TRANSFORM_BY_FUNCTION.get(name);
  if (unary) return call.arguments.length === 1 ? { fn: unary } : undefined;

  const separatorFn = SEPARATOR_TRANSFORM_BY_FUNCTION.get(name);
  if (!separatorFn || call.arguments.length !== 2) return undefined;
  const separatorNode = call.arguments[1];
  const separator = separatorNode ? asLiteral(separatorNode)?.value : undefined;
  return typeof separator === 'string' ? { fn: separatorFn, separator } : undefined;
}

/** A scalar literal's value, or `undefined` for any other node. `null` is a value. */
function scalarLiteralValueOf(node: jsep.Expression): RuleExprValue | undefined {
  const literal = asLiteral(node);
  if (!literal) return undefined;
  const { value } = literal;
  if (value === null) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return undefined;
}

/** The mirror of a comparison, for normalising a literal-on-the-left clause. */
function mirrorOperator(operator: ComparisonOperator): ComparisonOperator {
  switch (operator) {
    case 'lt':
      return 'gt';
    case 'lte':
      return 'gte';
    case 'gt':
      return 'lt';
    case 'gte':
      return 'lte';
    default:
      return operator;
  }
}

/**
 * The **exact complement** of a comparison, for describing `!(…)`. Sound because
 * the evaluator's relational operators resolve only when both operands are genuine
 * numbers, so trichotomy holds, and equality is strict `===`/`!==`.
 */
function complementOperator(operator: ComparisonOperator): ComparisonOperator {
  switch (operator) {
    case 'eq':
      return 'ne';
    case 'ne':
      return 'eq';
    case 'lt':
      return 'gte';
    case 'gte':
      return 'lt';
    case 'gt':
      return 'lte';
    case 'lte':
      return 'gt';
  }
}

/** `!p` as a predicate of its own: comparisons invert, flag-carrying forms flip. */
export function negatePredicate(predicate: LeafPredicate): LeafPredicate {
  switch (predicate.form) {
    case 'compare':
      return { ...predicate, operator: complementOperator(predicate.operator) };
    case 'compare-subjects':
      return { ...predicate, operator: complementOperator(predicate.operator) };
    default:
      return { ...predicate, negated: !predicate.negated };
  }
}

/** The `compare` / `compare-subjects` forms, normalised to subject-on-the-left. */
function comparisonPredicateOf(binary: jsep.BinaryExpression): LeafPredicate | undefined {
  const operator = COMPARISON_OPERATORS.get(binary.operator);
  if (!operator) return undefined;

  const left = subjectDescriptionOf(binary.left);
  const right = subjectDescriptionOf(binary.right);
  if (left && right) return { form: 'compare-subjects', left, operator, right };

  if (left) {
    const operand = scalarLiteralValueOf(binary.right);
    return operand === undefined
      ? undefined
      : { form: 'compare', subject: left, operator, operand };
  }
  if (right) {
    // `"sales" == user.department` mirrors, so the sentence reads subject-first.
    const operand = scalarLiteralValueOf(binary.left);
    return operand === undefined
      ? undefined
      : { form: 'compare', subject: right, operator: mirrorOperator(operator), operand };
  }
  return undefined;
}

/** The call forms: `String.stringContains`, `Arrays.contains`, `Arrays.isEmpty`. */
function callPredicateOf(call: jsep.CallExpression): LeafPredicate | undefined {
  const name = calleeNameOf(call);
  if (name === undefined) return undefined;

  const [first, second] = call.arguments;
  const subject = first ? subjectDescriptionOf(first) : undefined;
  if (!subject) return undefined;

  if (name === 'Arrays.isEmpty' && call.arguments.length === 1) {
    return { form: 'empty', subject, negated: false };
  }
  if (call.arguments.length !== 2 || !second) return undefined;

  if (name === 'Arrays.contains') {
    const operand = scalarLiteralValueOf(second);
    return operand === undefined
      ? undefined
      : { form: 'array-contains', subject, operand, negated: false };
  }

  const stringForm =
    name === 'String.stringContains'
      ? 'contains'
      : name === 'String.startsWith'
        ? 'starts-with'
        : name === 'String.endsWith'
          ? 'ends-with'
          : undefined;
  if (!stringForm) return undefined;
  const operand = scalarLiteralValueOf(second);
  if (typeof operand !== 'string') return undefined;
  return { form: stringForm, subject, operand, negated: false };
}

/**
 * A clause's predicate **without** looking through a negation: the positive shapes only.
 * Separate from {@link leafPredicateOf} so that `!!x` describes nothing.
 */
function positivePredicateOf(node: jsep.Expression): LeafPredicate | undefined {
  const binary = asBinaryExpression(node);
  if (binary) return comparisonPredicateOf(binary);

  const call = asCallExpression(node);
  if (call) return callPredicateOf(call);

  // A bare attribute standing as a whole clause is a boolean question about it;
  // the evaluator resolves it only when the attribute really is a boolean.
  const subject = subjectDescriptionOf(node);
  return subject && subject.transforms.length === 0
    ? { form: 'boolean-attribute', subject, negated: false }
    : undefined;
}

/**
 * What one leaf clause asks, or `undefined` when it is not a shape this module can
 * state exactly. One level of negation is folded in (see {@link negatePredicate}).
 * Group-membership calls are never described here — they keep their
 * `LeafClauseNode.groupRequirement` treatment in `explainExpression`.
 */
export function leafPredicateOf(node: jsep.Expression): LeafPredicate | undefined {
  const unary = asUnaryExpression(node);
  if (unary && RULE_NEGATION_OPERATORS.has(unary.operator)) {
    const inner = positivePredicateOf(unary.argument);
    return inner ? negatePredicate(inner) : undefined;
  }
  return positivePredicateOf(node);
}

/**
 * The sub-expressions a node encloses: the child walk used to find the attribute reads
 * under a leaf. Every shape {@link stringifyNode} can print is descended.
 */
export function childExpressions(node: jsep.Expression): readonly jsep.Expression[] {
  const member = asMemberExpression(node);
  if (member) return member.computed ? [member.object, member.property] : [member.object];

  const call = asCallExpression(node);
  if (call) return [call.callee, ...call.arguments];

  const unary = asUnaryExpression(node);
  if (unary) return [unary.argument];

  const binary = asBinaryExpression(node);
  if (binary) return [binary.left, binary.right];

  const conditional = asConditionalExpression(node);
  if (conditional) return [conditional.test, conditional.consequent, conditional.alternate];

  const compound = asCompound(node);
  if (compound) return compound.body;

  const array = asArrayExpression(node);
  if (array) {
    return array.elements.filter((element): element is jsep.Expression => Boolean(element));
  }

  return [];
}

/**
 * The display path of a `user.*` read, or `undefined` for any other node.
 * Normalises the computed form to double quotes (`user["cost center"]`) so the path
 * is a stable dedupe key. A computed key that is not a string literal (`user[x]`)
 * has no nameable path.
 */
export function attributePathOf(node: jsep.Expression): string | undefined {
  const member = asMemberExpression(node);
  if (!member) return undefined;
  if (asIdentifier(member.object)?.name !== 'user') return undefined;

  if (member.computed) {
    const key = asLiteral(member.property)?.value;
    return typeof key === 'string' ? `user[${JSON.stringify(key)}]` : undefined;
  }
  const property = asIdentifier(member.property);
  return property ? `user.${property.name}` : undefined;
}

/**
 * The **attribute name** a `user.*` read names, or `undefined` for any other node:
 * `department` rather than {@link attributePathOf}'s `user.department`, so it can be
 * compared against a draft's keys. Both spellings collapse to one name.
 */
export function attributeNameOf(node: jsep.Expression): string | undefined {
  const member = asMemberExpression(node);
  if (!member) return undefined;
  if (asIdentifier(member.object)?.name !== 'user') return undefined;

  if (member.computed) {
    const key = asLiteral(member.property)?.value;
    return typeof key === 'string' ? key : undefined;
  }
  return asIdentifier(member.property)?.name;
}

/** Which connective a node is, or `undefined` for anything the tree keeps whole. */
export function connectiveKindOf(node: jsep.Expression): ClauseConnectiveKind | undefined {
  const binary = asBinaryExpression(node);
  if (!binary) return undefined;
  if (RULE_CONJUNCTIVE_OPERATORS.has(binary.operator)) return 'and';
  if (RULE_DISJUNCTIVE_OPERATORS.has(binary.operator)) return 'or';
  return undefined;
}

/**
 * The operands of one connective group, flattening an adjacent chain of the
 * **same** kind into one n-ary list: `a && b && c` is three operands, and
 * `a && (b || c)` is two.
 */
export function collectConnectiveOperands(
  node: jsep.Expression,
  kind: ClauseConnectiveKind,
  into: jsep.Expression[],
): void {
  const binary = asBinaryExpression(node);
  if (binary && connectiveKindOf(node) === kind) {
    collectConnectiveOperands(binary.left, kind, into);
    collectConnectiveOperands(binary.right, kind, into);
    return;
  }
  into.push(node);
}
