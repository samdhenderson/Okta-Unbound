/**
 * @module sidepanel/components/rules/builder/sentence/treePaths
 * @description Node-path arithmetic for the expression editor: a path as a key,
 * comparisons between paths, a sibling's path, and the first of several
 * candidate paths that still leads somewhere after an edit.
 */
import { nodeAt } from '../../../../../shared/rules/builder/tree/navigate';
import type { NodePath, TreeNode } from '../../../../../shared/rules/builder/tree/types';

/** A path as a DOM attribute value and a React key: `root`, `0`, `0.2.1`. */
export function pathKey(path: NodePath): string {
  return path.length === 0 ? 'root' : path.join('.');
}

/** Whether two paths are the same address. */
export function samePath(a: NodePath | null | undefined, b: NodePath | null | undefined): boolean {
  return !!a && !!b && a.length === b.length && a.every((step, i) => step === b[i]);
}

/** Whether `path` is `prefix` or lies inside it. */
export function isWithin(prefix: NodePath, path: NodePath): boolean {
  return prefix.length <= path.length && prefix.every((step, i) => step === path[i]);
}

/** The path of a node's parent. */
export const parentOf = (path: NodePath): NodePath => path.slice(0, -1);

/** The path of the node's sibling at `index`. */
export const siblingAt = (path: NodePath, index: number): NodePath => [...parentOf(path), index];

/**
 * The first of `paths` that leads somewhere in `tree`, else the nearest
 * ancestor of the first that does.
 *
 * @param tree - A root from `projectTree`.
 * @param paths - Candidates, best first.
 * @returns The path, or `null` when only the root is left.
 */
export function firstPresent(tree: TreeNode, paths: readonly NodePath[]): NodePath | null {
  for (const path of paths) if (nodeAt(tree, path)) return path;
  const fallback = paths[0];
  for (let len = fallback ? fallback.length - 1 : 0; len > 0; len--) {
    if (nodeAt(tree, fallback.slice(0, len))) return fallback.slice(0, len);
  }
  return null;
}
