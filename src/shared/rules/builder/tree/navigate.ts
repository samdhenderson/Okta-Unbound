/**
 * @module shared/rules/builder/tree/navigate
 * @description Addresses nodes in the expression tree: each node's children in a fixed order,
 * and lookup by {@link NodePath}, the child-index chain the UI keys blocks by and the edits
 * take.
 *
 * @see docs/rule-expression.md
 */

import type { NodePath, TreeNode } from './types';

/**
 * A node's children, in path order:
 *
 * - `group`: its children; `list`: its items; `call`: its arguments; `concat`: its parts;
 * - `not`: `[operand]`; `compare`: `[left, right]`;
 * - `conditional`: `[test, consequent, alternate]`; `index`: `[target, position]`;
 * - `elvis`: `[value, fallback]`;
 * - `attribute`, `literal`, `island`: none.
 *
 * @param node - Any tree node.
 * @returns Its children.
 */
export function childrenOf(node: TreeNode): readonly TreeNode[] {
  switch (node.kind) {
    case 'group':
      return node.children;
    case 'list':
      return node.items;
    case 'call':
      return node.args;
    case 'concat':
      return node.parts;
    case 'not':
      return [node.operand];
    case 'compare':
      return [node.left, node.right];
    case 'conditional':
      return [node.test, node.consequent, node.alternate];
    case 'index':
      return [node.target, node.position];
    case 'elvis':
      return [node.value, node.fallback];
    case 'attribute':
    case 'literal':
    case 'island':
      return [];
  }
}

/**
 * The node at a path.
 *
 * @param tree - A root from `projectTree`.
 * @param path - Child indexes from the root; `[]` is the root.
 * @returns The node, or `undefined` when the path leads nowhere.
 */
export function nodeAt(tree: TreeNode, path: NodePath): TreeNode | undefined {
  let node: TreeNode | undefined = tree;
  for (const index of path) {
    if (!node || !Number.isInteger(index)) return undefined;
    node = childrenOf(node)[index];
  }
  return node;
}

/** Where a node sits in its tree. */
export interface NodeLocation {
  /** The node. */
  readonly node: TreeNode;
  /** The node holding it, or `null` for the root. */
  readonly parent: TreeNode | null;
  /** Its index among `parent`'s children; `0` for the root. */
  readonly index: number;
}

/**
 * A node with its parent, by path.
 *
 * @param tree - A root from `projectTree`.
 * @param path - Child indexes from the root.
 * @returns The location, or `undefined` when the path leads nowhere.
 */
export function locateNode(tree: TreeNode, path: NodePath): NodeLocation | undefined {
  const node = nodeAt(tree, path);
  if (!node) return undefined;
  if (path.length === 0) return { node, parent: null, index: 0 };
  const parent = nodeAt(tree, path.slice(0, -1)) ?? null;
  return { node, parent, index: path[path.length - 1] };
}

/**
 * Every node of a tree with its path, depth first, parents before children.
 *
 * @param tree - A root from `projectTree`.
 * @returns The nodes and their paths.
 */
export function allNodes(tree: TreeNode): readonly { node: TreeNode; path: NodePath }[] {
  const found: { node: TreeNode; path: NodePath }[] = [];
  const walk = (node: TreeNode, path: NodePath): void => {
    found.push({ node, path });
    childrenOf(node).forEach((child, i) => walk(child, [...path, i]));
  };
  walk(tree, []);
  return found;
}
