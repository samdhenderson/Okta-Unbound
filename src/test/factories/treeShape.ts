/**
 * @module test/factories/treeShape
 * @description Test helpers for the expression tree: a node with its spans
 * stripped, so two projections of the same text at different offsets compare
 * equal, and the root a sliced clause re-projects to.
 */

import { createDoc } from '../../shared/rules/builder/document';
import { projectTree } from '../../shared/rules/builder/tree/project';
import type { AttributeTypeLookup, TreeNode } from '../../shared/rules/builder/tree/types';
import type { Surface } from '../../shared/rules/dialect/catalog';

/** Keys that hold source offsets rather than meaning. */
const SPAN_KEYS = new Set(['span', 'inner', 'token', 'tokens']);

/**
 * A node as plain data with every offset removed.
 *
 * @param node - A tree node.
 * @returns A structurally comparable copy.
 */
export function shapeOf(node: TreeNode): unknown {
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SPAN_KEYS.has(key))
        .map(([key, inner]) => [key, strip(inner)]),
    );
  };
  return strip(node);
}

/**
 * The node a text projects to on its own: the root, or — when the root is an
 * implicit group of one — its one child.
 *
 * @param text - Expression text.
 * @param surface - The surface to project for.
 * @param schema - Optional attribute types.
 * @returns The node.
 */
export function projectAlone(
  text: string,
  surface: Surface = 'groupRule',
  schema?: AttributeTypeLookup,
): TreeNode {
  const root = projectTree(createDoc(text), surface, schema);
  return root.kind === 'group' && root.implicit && root.children.length === 1
    ? root.children[0]
    : root;
}
