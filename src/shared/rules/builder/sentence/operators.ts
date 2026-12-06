/**
 * @module shared/rules/builder/sentence/operators
 * @description The sentence lens's operators: what each means, which operand types offer it,
 * how it is read off a tree node, and the EL it writes.
 *
 * @remarks
 * - Reading is tolerant; writing is canonical. A comparison reads with the subject on either
 *   side (`"x" == user.a`, `null == user.a`, `5 < user.n` reads `gt`), and the side is
 *   recorded so a rewrite keeps it.
 * - `!` around an equality reads as the other equality: `!(a == b)` is `isNot`, flagged
 *   `negatedVia: 'not'`, because `!=` is exactly the negation of `==`.
 * - `!` around an ordering (`!(a > b)`) is not read as its opposite: the two are not
 *   equivalent for every operand type, so it stays a `none` group of one.
 * - `!` around a positive test call reads as its negative operator.
 * - `L != true` is `isNot` with `true` on the right, never `isFalse`: a user with no value
 *   matches the first and not the second.
 * - The writers, keyed by dialect, are `sentence/operatorWriters`.
 */

import type { ComparisonOperator } from '../../clauseShape';
import type { CatalogName } from '../../dialect/catalog';
import type { CallNode, CompareNode, NodePath, TreeNode } from '../tree/types';
import type { OperandType, OperatorId } from './types';

/** What an operator takes on its right: nothing, one value, or a list of values. */
export type RightShape = 'none' | 'value' | 'list';

/** One operator's meaning. */
export interface OperatorSpec {
  readonly takesRight: RightShape;
  /** The operator meaning exactly its negation, when there is one. */
  readonly inverse?: OperatorId;
  /** The catalog function its classic writing calls, when it calls one. */
  readonly calls?: CatalogName;
}

/**
 * Every operator, by id. The Classic EL each writes:
 *
 * | Operator | Classic EL written |
 * | --- | --- |
 * | `is` / `isNot` / `gt` / `gte` / `lt` / `lte` | `L == R`, `!=`, `>`, `>=`, `<`, `<=` |
 * | `oneOf` | `Arrays.contains({"a", "b"}, L)` |
 * | `contains` / `startsWith` / `endsWith` | `String.stringContains(L, R)` / `String.startsWith` / `String.endsWith` |
 * | `includes` / `isEmpty` | `Arrays.contains(L, R)` / `Arrays.isEmpty(L)` |
 * | `isSet` / `isNotSet` | `L != null` / `L == null` |
 * | `isTrue` / `isFalse` | `L == true` / `L == false` |
 * | `notOneOf`, `notContains`, … `isNotEmpty` | `!` before the positive call |
 */
export const OPERATORS: Readonly<Record<OperatorId, OperatorSpec>> = {
  is: { takesRight: 'value', inverse: 'isNot' },
  isNot: { takesRight: 'value', inverse: 'is' },
  oneOf: { takesRight: 'list', inverse: 'notOneOf', calls: 'Arrays.contains' },
  notOneOf: { takesRight: 'list', inverse: 'oneOf', calls: 'Arrays.contains' },
  contains: { takesRight: 'value', inverse: 'notContains', calls: 'String.stringContains' },
  notContains: { takesRight: 'value', inverse: 'contains', calls: 'String.stringContains' },
  startsWith: { takesRight: 'value', inverse: 'notStartsWith', calls: 'String.startsWith' },
  notStartsWith: { takesRight: 'value', inverse: 'startsWith', calls: 'String.startsWith' },
  endsWith: { takesRight: 'value', inverse: 'notEndsWith', calls: 'String.endsWith' },
  notEndsWith: { takesRight: 'value', inverse: 'endsWith', calls: 'String.endsWith' },
  isSet: { takesRight: 'none', inverse: 'isNotSet' },
  isNotSet: { takesRight: 'none', inverse: 'isSet' },
  gt: { takesRight: 'value' },
  gte: { takesRight: 'value' },
  lt: { takesRight: 'value' },
  lte: { takesRight: 'value' },
  isTrue: { takesRight: 'none' },
  isFalse: { takesRight: 'none' },
  includes: { takesRight: 'value', inverse: 'notIncludes', calls: 'Arrays.contains' },
  notIncludes: { takesRight: 'value', inverse: 'includes', calls: 'Arrays.contains' },
  isEmpty: { takesRight: 'none', inverse: 'isNotEmpty', calls: 'Arrays.isEmpty' },
  isNotEmpty: { takesRight: 'none', inverse: 'isEmpty', calls: 'Arrays.isEmpty' },
};

/**
 * The operators each operand type offers, in display order. The first is the
 * one a condition resets to when its subject changes to that type.
 */
export const OPERATORS_BY_TYPE: Readonly<Record<OperandType, readonly OperatorId[]>> = {
  text: [
    'is',
    'isNot',
    'oneOf',
    'notOneOf',
    'contains',
    'notContains',
    'startsWith',
    'notStartsWith',
    'endsWith',
    'notEndsWith',
    'isSet',
    'isNotSet',
  ],
  number: ['is', 'isNot', 'gt', 'gte', 'lt', 'lte', 'isSet', 'isNotSet'],
  boolean: ['isTrue', 'isFalse', 'isSet', 'isNotSet'],
  list: ['includes', 'notIncludes', 'isEmpty', 'isNotEmpty', 'isSet', 'isNotSet'],
};

/** A node read off a row, with its path relative to the row. */
export interface ReadNode {
  readonly node: TreeNode;
  readonly path: NodePath;
}

/** A row read as a condition. Paths are relative to the row's node. */
export interface OperatorReading {
  readonly operator: OperatorId;
  /** The comparison or test call: `[]`, or `[0]` under a `!`. */
  readonly test: ReadNode;
  readonly subject: ReadNode;
  readonly right?: ReadNode | readonly ReadNode[];
  readonly subjectSide: 'left' | 'right';
  readonly negatedVia?: 'not';
}

/** The negative operator `!` makes of each positive test call. */
const NEGATIVE_OF: Partial<Record<OperatorId, OperatorId>> = {
  oneOf: 'notOneOf',
  contains: 'notContains',
  startsWith: 'notStartsWith',
  endsWith: 'notEndsWith',
  includes: 'notIncludes',
  isEmpty: 'isNotEmpty',
};

const ORDERING: Partial<Record<ComparisonOperator, OperatorId>> = {
  gt: 'gt',
  gte: 'gte',
  lt: 'lt',
  lte: 'lte',
};

/** An ordering read from the other side: `5 < x` is `x > 5`. */
export const MIRRORED: Partial<Record<ComparisonOperator, ComparisonOperator>> = {
  gt: 'lt',
  gte: 'lte',
  lt: 'gt',
  lte: 'gte',
};

const isConstant = (node: TreeNode): boolean => node.kind === 'literal' || node.kind === 'list';
const isNull = (node: TreeNode): boolean => node.kind === 'literal' && node.value === null;
const booleanOf = (node: TreeNode): boolean | undefined =>
  node.kind === 'literal' && typeof node.value === 'boolean' ? node.value : undefined;

/** A comparison read as a condition; `flipped` reads `==` as `!=` and back (a `!` around it). */
function readCompare(
  node: CompareNode,
  at: NodePath,
  flipped: boolean,
): OperatorReading | undefined {
  let operator = node.operator;
  if (flipped) {
    if (operator === 'eq') operator = 'ne';
    else if (operator === 'ne') operator = 'eq';
    else return undefined;
  }
  const rightIsSubject = isConstant(node.left) && !isConstant(node.right);
  const subjectSide = rightIsSubject ? 'right' : 'left';
  const subject: ReadNode = rightIsSubject
    ? { node: node.right, path: [...at, 1] }
    : { node: node.left, path: [...at, 0] };
  const other: ReadNode = rightIsSubject
    ? { node: node.left, path: [...at, 0] }
    : { node: node.right, path: [...at, 1] };
  const base = {
    test: { node, path: at },
    subject,
    subjectSide,
    ...(flipped ? { negatedVia: 'not' as const } : {}),
  } as const;
  if (operator === 'eq' || operator === 'ne') {
    if (isNull(other.node) && !isNull(subject.node)) {
      return { ...base, operator: operator === 'ne' ? 'isSet' : 'isNotSet' };
    }
    const truth = booleanOf(other.node);
    if (operator === 'eq' && truth !== undefined && booleanOf(subject.node) === undefined) {
      return { ...base, operator: truth ? 'isTrue' : 'isFalse' };
    }
    return { ...base, operator: operator === 'eq' ? 'is' : 'isNot', right: other };
  }
  const written = rightIsSubject ? MIRRORED[operator] : operator;
  const ordering = written ? ORDERING[written] : undefined;
  return ordering ? { ...base, operator: ordering, right: other } : undefined;
}

/** A positive test call read as a condition. */
function readCall(node: CallNode, at: NodePath): OperatorReading | undefined {
  const test = { node, path: at };
  const arg = (i: number): ReadNode => ({ node: node.args[i], path: [...at, i] });
  const two = node.args.length === 2;
  switch (node.name) {
    case 'String.stringContains':
    case 'String.startsWith':
    case 'String.endsWith': {
      if (!two) return undefined;
      const operator: OperatorId =
        node.name === 'String.stringContains'
          ? 'contains'
          : node.name === 'String.startsWith'
            ? 'startsWith'
            : 'endsWith';
      return { operator, test, subject: arg(0), right: arg(1), subjectSide: 'left' };
    }
    case 'Arrays.contains': {
      if (!two) return undefined;
      const list = node.args[0];
      // `{a, b}.contains(L)` is "L is one of a, b" only when L is one value: a
      // list L asks whether the list itself is an element, which no operator states.
      if (list.kind === 'list' && node.args[1].type === 'array') return undefined;
      if (list.kind === 'list') {
        const items = list.items.map((item, i) => ({ node: item, path: [...at, 0, i] }));
        return { operator: 'oneOf', test, subject: arg(1), right: items, subjectSide: 'left' };
      }
      return { operator: 'includes', test, subject: arg(0), right: arg(1), subjectSide: 'left' };
    }
    case 'Arrays.isEmpty':
      return node.args.length === 1
        ? { operator: 'isEmpty', test, subject: arg(0), subjectSide: 'left' }
        : undefined;
    default:
      return undefined;
  }
}

/**
 * A row read as a condition: a comparison, a test call, or a `!` around
 * either that has an exact negation (see the module remarks).
 *
 * @param node - The row's node.
 * @returns The reading, or `undefined` when the row is not a condition.
 */
export function readCondition(node: TreeNode): OperatorReading | undefined {
  if (node.kind === 'compare') return readCompare(node, [], false);
  if (node.kind === 'call') return readCall(node, []);
  if (node.kind !== 'not') return undefined;
  const { operand } = node;
  if (operand.kind === 'compare') return readCompare(operand, [0], true);
  if (operand.kind !== 'call') return undefined;
  const positive = readCall(operand, [0]);
  const negative = positive && NEGATIVE_OF[positive.operator];
  return positive && negative ? { ...positive, operator: negative } : undefined;
}
