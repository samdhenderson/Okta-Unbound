/**
 * @module shared/rules/builder/lint/tree
 * @description What the tree-driven lints share: the surface the lint checks against, the typed
 * expression tree for a document (projected once per document and schema), an iterative walk
 * over it, and the way back from a tree node to the parse node it was read from.
 *
 * @remarks
 * - Types come from the tree's own inference (`builder/tree/project`): the catalog's
 *   signatures, the schema and the literals, `unknown` when nothing pins one. A lint reading a
 *   type treats `unknown` as silence, never as a mismatch.
 *
 * @see docs/rule-builder.md
 */

import type { OktaUserProfileSchema } from '../../../schemas/okta';
import { SURFACES, type Surface } from '../../dialect/catalog';
import type { Span, SpannedExpression } from '../../ruleParser';
import type { RuleDoc } from '../document';
import { childrenOf } from '../tree/navigate';
import { projectTree } from '../tree/project';
import { userProfileTypes } from '../tree/schema';
import type { TreeNode } from '../tree/types';
import type { LintContext } from './types';
import { walkNodes } from './walk';

/** The surface every lint checks a draft against: a group rule's condition. */
export const LINT_SURFACE: Surface = 'groupRule';

/** The last tree projected for a document, and the schema it was typed with. */
interface ProjectedTree {
  readonly schema: OktaUserProfileSchema | null;
  readonly root: TreeNode;
}

const projected = new WeakMap<RuleDoc, ProjectedTree>();

/**
 * The document's typed tree on {@link LINT_SURFACE}, typed by the context's
 * schema when one is loaded (every attribute `unknown` otherwise). Memoised per
 * document and schema, so the families of one `lint` call share one projection.
 *
 * @param doc - The document.
 * @param ctx - The lint context; only `schema` is read.
 * @returns The tree's root.
 */
export function lintTreeOf(doc: RuleDoc, ctx: Pick<LintContext, 'schema'>): TreeNode {
  const schema = ctx.schema ?? null;
  const cached = projected.get(doc);
  if (cached && cached.schema === schema) return cached.root;
  const root = projectTree(doc, LINT_SURFACE, schema ? userProfileTypes(schema) : undefined);
  projected.set(doc, { schema, root });
  return root;
}

/** Whether {@link LINT_SURFACE}'s expression must produce a boolean. */
export function lintSurfaceIsBoolean(): boolean {
  return SURFACES[LINT_SURFACE].result === 'boolean';
}

/**
 * Visit every node of a tree, parents before children, in source order.
 * Iterative, so a deep tree cannot exhaust the stack.
 *
 * @param root - A root from {@link lintTreeOf}.
 * @param visit - Called once per node.
 */
export function walkTree(root: TreeNode, visit: (node: TreeNode) => void): void {
  const stack: TreeNode[] = [root];
  for (let node = stack.pop(); node; node = stack.pop()) {
    visit(node);
    const children = childrenOf(node);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  }
}

/** A span as a map key. */
export function spanKey(span: Span): string {
  return `${span[0]}:${span[1]}`;
}

/** A parse node and its ancestors, outermost first. */
export interface LocatedNode {
  readonly node: SpannedExpression;
  readonly ancestors: readonly SpannedExpression[];
}

/**
 * Every parse node keyed by its own span (parentheses excluded), the span a
 * tree node carries as `inner`. Where two nodes share a span, the outer one is
 * kept.
 *
 * @param root - A tree from `parseRuleSource`.
 * @returns Span key → the node and its ancestors.
 */
export function parseNodesBySpan(root: SpannedExpression): Map<string, LocatedNode> {
  const nodes = new Map<string, LocatedNode>();
  walkNodes(root, (node, ancestors) => {
    const key = spanKey(node.span);
    if (!nodes.has(key)) nodes.set(key, { node, ancestors });
  });
  return nodes;
}
