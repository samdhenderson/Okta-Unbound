/**
 * @module shared/rules/builder/tree/draft
 * @description A node to be written: the shape the printer prints and the edits insert, with
 * no spans and no inferred types, and the test that a projected node is the draft it was
 * printed from.
 *
 * @remarks
 * - A draft mirrors the tree's kinds, plus `text`: existing text kept exactly as written (an
 *   island, or an argument an edit carries over).
 * - The match test compares structure, never spelling: `==` and `eq` are one operator, `'x'`
 *   and `"x"` one literal, and a `text` draft matches whatever its own text projects to.
 */

import type { ComparisonOperator } from '../../clauseShape';
import type { SourceId, Surface } from '../../dialect/catalog';
import { createDoc } from '../document';
import { childrenOf } from './navigate';
import { comparePrecedence, concatPrecedence, groupPrecedence, bindsOfText } from './precedence';
import { projectTree } from './project';
import type { CallCriterion, GroupKind, TreeNode } from './types';

/** An attribute to read: a profile path, or an internal property. */
type DraftAttribute =
  | {
      readonly kind: 'attribute';
      readonly source: SourceId;
      readonly path: string;
      readonly internal?: undefined;
    }
  | {
      readonly kind: 'attribute';
      readonly source: SourceId;
      readonly internal: string;
      readonly path?: undefined;
    };

/** A node to print. Discriminated on `kind`. */
export type DraftNode =
  | {
      readonly kind: 'group';
      readonly connective: GroupKind;
      /** Two or more: a group of fewer has no text of its own. */
      readonly children: readonly DraftNode[];
    }
  | { readonly kind: 'not'; readonly operand: DraftNode }
  | {
      readonly kind: 'compare';
      readonly operator: ComparisonOperator;
      readonly left: DraftNode;
      readonly right: DraftNode;
    }
  | {
      readonly kind: 'concat';
      /** Two or more: a concatenation of fewer has no text of its own. */
      readonly parts: readonly DraftNode[];
    }
  | {
      readonly kind: 'call';
      /** `name` or `Namespace.name`, as it is to be written. */
      readonly callee: string;
      readonly args: readonly DraftNode[];
      /** The criteria of an Identity Engine criteria call (`CallNode.criteria`). */
      readonly criteria?: readonly CallCriterion[];
    }
  | DraftAttribute
  | { readonly kind: 'literal'; readonly value: string | number | boolean | null }
  | { readonly kind: 'list'; readonly items: readonly DraftNode[] }
  | { readonly kind: 'elvis'; readonly value: DraftNode; readonly fallback: DraftNode }
  | {
      readonly kind: 'index';
      readonly target: DraftNode;
      /** A number literal (a `literal` draft); anything else does not read back as an index. */
      readonly position: DraftNode;
    }
  | {
      readonly kind: 'conditional';
      readonly test: DraftNode;
      readonly consequent: DraftNode;
      readonly alternate: DraftNode;
    }
  | {
      readonly kind: 'text';
      /** Expression text kept exactly as written. **Untrusted.** */
      readonly text: string;
    };

/**
 * How tightly a draft's printed text binds as an operand: the printer's own
 * output, before any parentheses its slot adds.
 *
 * @param draft - The draft.
 * @returns jsep precedence (higher binds tighter).
 */
export function bindsOfDraft(draft: DraftNode): number {
  switch (draft.kind) {
    case 'group':
      return groupPrecedence(draft.connective);
    case 'compare':
      return comparePrecedence(draft.operator);
    case 'concat':
      return concatPrecedence();
    case 'conditional':
    case 'elvis':
      return 0;
    case 'text':
      return bindsOfText(draft.text);
    default:
      return Infinity;
  }
}

/** The node a text projects to alone: its root, unwrapping an implicit group of one. */
export function projectAlone(text: string, surface: Surface): TreeNode {
  return unwrapImplicit(projectTree(createDoc(text), surface));
}

/** A root without its implicit wrapper, when it has exactly one child. */
export function unwrapImplicit(node: TreeNode): TreeNode {
  return node.kind === 'group' && node.implicit && node.children.length === 1
    ? node.children[0]
    : node;
}

/** A node's own text, re-projected and re-stringified for comparison. */
function textOf(node: TreeNode, source: string): string {
  return source.slice(node.inner[0], node.inner[1]);
}

/** Whether two calls carry the same criteria, as written (both absent counts as the same). */
function sameCriteria(
  a: readonly CallCriterion[] | undefined,
  b: readonly CallCriterion[] | undefined,
): boolean {
  if (!a || !b) return a === b;
  return (
    a.length === b.length &&
    a.every(
      (c, i) =>
        c.key === b[i].key &&
        c.operator === b[i].operator &&
        c.list === b[i].list &&
        c.count === b[i].count,
    )
  );
}

/**
 * Whether two projected nodes are the same expression: same kinds, operators,
 * callees, attributes and literal values all the way down, spellings and
 * offsets aside. Two islands match when they have one reason and their texts
 * are equal after trimming.
 *
 * @param a - One node.
 * @param aSource - The text `a` was projected from.
 * @param b - The other.
 * @param bSource - The text `b` was projected from.
 * @returns Whether they match.
 */
export function sameNode(a: TreeNode, aSource: string, b: TreeNode, bSource: string): boolean {
  const left = unwrapImplicit(a);
  const right = unwrapImplicit(b);
  if (left.kind !== right.kind) return false;
  const kidsMatch = (): boolean => {
    const x = childrenOf(left);
    const y = childrenOf(right);
    return x.length === y.length && x.every((child, i) => sameNode(child, aSource, y[i], bSource));
  };
  switch (left.kind) {
    case 'group':
      return right.kind === 'group' && left.connective === right.connective && kidsMatch();
    case 'compare':
      return right.kind === 'compare' && left.operator === right.operator && kidsMatch();
    case 'call':
      return (
        right.kind === 'call' &&
        left.callee === right.callee &&
        sameCriteria(left.criteria, right.criteria) &&
        kidsMatch()
      );
    case 'attribute':
      return (
        right.kind === 'attribute' &&
        left.source === right.source &&
        left.path === right.path &&
        left.internal === right.internal
      );
    case 'literal':
      return right.kind === 'literal' && Object.is(left.value, right.value);
    case 'island':
      return (
        right.kind === 'island' &&
        left.reason === right.reason &&
        textOf(left, aSource).trim() === textOf(right, bSource).trim()
      );
    case 'not':
    case 'list':
    case 'index':
    case 'elvis':
    case 'concat':
    case 'conditional':
      return kidsMatch();
  }
}

/** A draft's children, in `childrenOf` order. */
function draftChildren(draft: DraftNode): readonly DraftNode[] {
  switch (draft.kind) {
    case 'group':
      return draft.children;
    case 'list':
      return draft.items;
    case 'call':
      return draft.args;
    case 'concat':
      return draft.parts;
    case 'not':
      return [draft.operand];
    case 'compare':
      return [draft.left, draft.right];
    case 'conditional':
      return [draft.test, draft.consequent, draft.alternate];
    case 'index':
      return [draft.target, draft.position];
    case 'elvis':
      return [draft.value, draft.fallback];
    default:
      return [];
  }
}

/**
 * Whether a projected node is the draft: the printer's parse-back proof.
 *
 * @param node - A projected node.
 * @param source - The text it was projected from.
 * @param draft - The draft it should be.
 * @param surface - The surface both are read for.
 * @returns Whether the node is exactly the draft, spelling aside.
 */
export function matchesDraft(
  node: TreeNode,
  source: string,
  draft: DraftNode,
  surface: Surface,
): boolean {
  if (draft.kind === 'text') {
    return sameNode(node, source, projectAlone(draft.text, surface), draft.text);
  }
  const actual = unwrapImplicit(node);
  // No draft is an island, so this also refuses an island for any non-text draft.
  if (actual.kind !== draft.kind) return false;
  const kids = childrenOf(actual);
  const wanted = draftChildren(draft);
  const kidsMatch =
    kids.length === wanted.length &&
    kids.every((child, i) => matchesDraft(child, source, wanted[i], surface));
  switch (actual.kind) {
    case 'group':
      return draft.kind === 'group' && actual.connective === draft.connective && kidsMatch;
    case 'compare':
      return draft.kind === 'compare' && actual.operator === draft.operator && kidsMatch;
    case 'call':
      return (
        draft.kind === 'call' &&
        actual.callee === draft.callee &&
        sameCriteria(actual.criteria, draft.criteria) &&
        kidsMatch
      );
    case 'attribute':
      return (
        draft.kind === 'attribute' &&
        actual.source === draft.source &&
        actual.path === draft.path &&
        actual.internal === draft.internal
      );
    case 'literal':
      return draft.kind === 'literal' && Object.is(actual.value, draft.value);
    case 'not':
    case 'list':
    case 'index':
    case 'elvis':
    case 'concat':
    case 'conditional':
      return kidsMatch;
  }
}

/**
 * A projected node kept as written: a `text` draft over its full extent,
 * parentheses included.
 *
 * @param node - A projected node.
 * @param source - The text it was projected from.
 * @returns The draft.
 */
export function keep(node: TreeNode, source: string): DraftNode {
  return { kind: 'text', text: source.slice(node.span[0], node.span[1]) };
}
