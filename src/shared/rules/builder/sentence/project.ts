/**
 * @module shared/rules/builder/sentence/project
 * @description Reads a projected expression tree as a {@link Sentence}: the rows of each group
 * (conditions, memberships, other tests, values, kept text), the groups' modes, and every
 * value. Each carries the path of the node it came from, so an intent can be handed back by
 * path.
 *
 * @remarks
 * - An `&&` / `||` group is `all` / `any`.
 * - A `!` is read, in order, as: the inverse operator of the condition under it
 *   (`sentence/operators`); a negated membership; `none` of an `||` group's children; or a
 *   `none` group of one, holding whatever the `!` wraps. So `!(a && b)` is none of
 *   [all of [a, b]] ("not both") and never none of [a, b], which would mean "neither".
 * - On a boolean surface, a root that is a lone `none` group is the root itself, so the root's
 *   mode can read `none`.
 * - A condition's type is its subject's when the tree knows it. Otherwise it is the type the
 *   condition is written for: its right side's literal, or the parameter type of the test it
 *   calls. It is `unknown` when neither pins it.
 */

import { acceptsArgCount, FUNCTION_CATALOG, SURFACES, type Surface } from '../../dialect/catalog';
import { ignoreCaseOf } from '../tree/caseEdits';
import type { CallNode, GroupNode, NodePath, TreeNode } from '../tree/types';
import { readCondition, type OperatorReading, type ReadNode } from './operators';
import { callOf, projectValue, type ValueContext } from './projectValue';
import { sentenceTypeOf } from './steps';
import type {
  MembershipBy,
  OperatorId,
  Sentence,
  SentenceGroup,
  SentenceItem,
  SentenceLookup,
  SentenceMembership,
  SentenceType,
  SentenceValue,
} from './types';

/** The membership kind each membership function is read as. */
const MEMBERSHIP_BY: Readonly<Partial<Record<CallNode['name'], MembershipBy>>> = {
  isMemberOfGroup: 'ids',
  isMemberOfAnyGroup: 'ids',
  isMemberOfGroupName: 'name',
  isMemberOfAnyGroupName: 'anyName',
  isMemberOfGroupNameStartsWith: 'nameStartsWith',
  isMemberOfGroupNameContains: 'nameContains',
  isMemberOfGroupNameRegex: 'nameRegex',
};

/** The type a test's own parameters pin for its subject. */
const TEST_TYPE: Partial<Record<OperatorId, SentenceType>> = {
  contains: 'text',
  notContains: 'text',
  startsWith: 'text',
  notStartsWith: 'text',
  endsWith: 'text',
  notEndsWith: 'text',
  includes: 'list',
  notIncludes: 'list',
  isEmpty: 'list',
  isNotEmpty: 'list',
};

/** The type of a literal node, as an operand type; `unknown` for anything else. */
function literalTypeOf(node: TreeNode | undefined): SentenceType {
  if (!node || node.kind !== 'literal' || node.value === null) return 'unknown';
  return sentenceTypeOf(node.type);
}

/** A condition's operand type (see the module remarks). */
function conditionType(reading: OperatorReading): SentenceType {
  const own = sentenceTypeOf(reading.subject.node.type);
  if (own !== 'unknown') return own;
  const { right } = reading;
  const first = Array.isArray(right) ? right[0] : (right as ReadNode | undefined);
  const written = literalTypeOf(first?.node);
  if (written !== 'unknown') return written;
  if (reading.operator === 'isTrue' || reading.operator === 'isFalse') return 'boolean';
  return TEST_TYPE[reading.operator] ?? 'unknown';
}

/** Reads rows and values over one source. */
class Reader {
  private readonly values: ValueContext;

  constructor(lookup: SentenceLookup | undefined) {
    this.values = { known: lookup?.known, group: (node, path) => this.groupOf(node, path) };
  }

  value(node: TreeNode, path: NodePath): SentenceValue {
    return projectValue(node, path, this.values);
  }

  /** A membership call, or `undefined` when the call is not one this lens reads. */
  membership(
    node: TreeNode,
    path: NodePath,
    row: NodePath,
    negated: boolean,
  ): SentenceMembership | undefined {
    if (node.kind !== 'call') return undefined;
    const by = MEMBERSHIP_BY[node.name];
    const entry = FUNCTION_CATALOG[node.name];
    if (!by || entry.kind !== 'function' || !acceptsArgCount(entry.params, node.args.length)) {
      return undefined;
    }
    if (by === 'ids') {
      const ids = node.args.map((arg) =>
        arg.kind === 'literal' && typeof arg.value === 'string' ? arg.value : undefined,
      );
      if (ids.some((id) => id === undefined)) return undefined;
      return { kind: 'membership', path: row, call: path, by, groupIds: ids as string[], negated };
    }
    const names = node.args.map((arg, i) => this.value(arg, [...path, i]));
    return { kind: 'membership', path: row, call: path, by, names, negated };
  }

  /** A row read as a condition. */
  condition(node: TreeNode, path: NodePath): SentenceItem | undefined {
    const reading = readCondition(node);
    if (!reading) return undefined;
    const at = (read: ReadNode): NodePath => [...path, ...read.path];
    const { right } = reading;
    return {
      kind: 'condition',
      path,
      test: at(reading.test),
      operator: reading.operator,
      subject: this.value(reading.subject.node, at(reading.subject)),
      ...(right === undefined
        ? {}
        : {
            right: Array.isArray(right)
              ? (right as readonly ReadNode[]).map((item) => this.value(item.node, at(item)))
              : this.value((right as ReadNode).node, at(right as ReadNode)),
          }),
      subjectSide: reading.subjectSide,
      ...(reading.negatedVia ? { negatedVia: reading.negatedVia } : {}),
      type: conditionType(reading),
      ...(ignoreCaseOf(reading.test.node) ? { ignoreCase: ignoreCaseOf(reading.test.node) } : {}),
    };
  }

  /** An explicit `&&` / `||` group. */
  group(node: GroupNode, path: NodePath, base: NodePath = path): SentenceGroup {
    return {
      kind: 'group',
      path,
      mode: node.connective,
      children: node.children.map((child, i) => this.item(child, [...base, i])),
      container: base,
      implicit: node.implicit,
    };
  }

  /** A `!` (see the module remarks). */
  negation(node: Extract<TreeNode, { kind: 'not' }>, path: NodePath): SentenceItem {
    const condition = this.condition(node, path);
    if (condition) return condition;
    const operandPath = [...path, 0];
    const membership = this.membership(node.operand, operandPath, path, true);
    if (membership) return membership;
    const { operand } = node;
    if (operand.kind === 'group' && operand.connective === 'any' && !operand.implicit) {
      return { ...this.group(operand, path, operandPath), mode: 'none', implicit: false };
    }
    return {
      kind: 'group',
      path,
      mode: 'none',
      children: [this.item(operand, operandPath)],
      implicit: false,
    };
  }

  /** Any node standing where a condition goes. */
  item(node: TreeNode, path: NodePath): SentenceItem {
    switch (node.kind) {
      case 'group':
        return this.group(node, path);
      case 'not':
        return this.negation(node, path);
      case 'island':
        return { kind: 'kept', path, span: node.span, reason: node.reason };
      case 'compare':
      case 'call': {
        const condition = this.condition(node, path);
        if (condition) return condition;
        const membership = this.membership(node, path, path, false);
        if (membership) return membership;
        if (node.kind === 'call' && node.role === 'test') {
          return { kind: 'function', path, call: callOf(node, path, this.values) };
        }
        return { kind: 'value', path, value: this.value(node, path) };
      }
      default:
        return { kind: 'value', path, value: this.value(node, path) };
    }
  }

  /** A condition read as a group: itself when it is one, else a group of one around it. */
  groupOf(node: TreeNode, path: NodePath): SentenceGroup {
    const item = this.item(node, path);
    if (item.kind === 'group') return item;
    return { kind: 'group', path, mode: 'all', children: [item], implicit: true };
  }
}

/**
 * Read a projected tree as a sentence.
 *
 * @param tree - A root from `projectTree` for the same surface.
 * @param source - The text it was projected from.
 * @param surface - The surface: a boolean one reads a root group, a value one a
 *   value (or a condition with its two values, for a root ternary).
 * @param lookup - Whether the schema knows each attribute; without it every
 *   attribute is `unchecked`.
 * @returns The sentence.
 */
export function projectSentence(
  tree: TreeNode,
  source: string,
  surface: Surface,
  lookup?: SentenceLookup,
): Sentence {
  void source;
  if (tree.kind === 'island' && tree.reason === 'unparseable') {
    return {
      shape: 'unparseable',
      kept: { kind: 'kept', path: [], span: tree.span, reason: tree.reason },
    };
  }
  const reader = new Reader(lookup);
  if (SURFACES[surface].result === 'boolean' && tree.kind === 'group') {
    const root = reader.group(tree, []);
    const only = root.children[0];
    const promoted = tree.implicit && root.children.length === 1 && only.kind === 'group';
    return { shape: 'condition', root: promoted ? only : root };
  }
  if (tree.kind === 'island' && tree.reason === 'empty') {
    return { shape: 'value', value: { kind: 'empty', path: [] } };
  }
  if (tree.kind === 'conditional') {
    return {
      shape: 'conditional-value',
      path: [],
      condition: reader.groupOf(tree.test, [0]),
      use: reader.value(tree.consequent, [1]),
      otherwise: reader.value(tree.alternate, [2]),
    };
  }
  return { shape: 'value', value: reader.value(tree, []) };
}
