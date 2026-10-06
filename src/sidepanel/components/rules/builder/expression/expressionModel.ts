/**
 * @module sidepanel/components/rules/builder/expression/expressionModel
 * @description The sentence editor's shared pure model, kept from the block
 * editor it replaced: how many group levels indent, the parameter a call's
 * argument fills, which calls are memberships, a node's accessible-name text,
 * and the unset note a boolean comparison carries.
 *
 * Every answer is read off the tree's node kinds and types and the catalog's
 * signatures — never off copy.
 */
import { FUNCTION_CATALOG, type CatalogParam } from '../../../../../shared/rules/dialect/catalog';
import type { CallNode, TreeNode } from '../../../../../shared/rules/builder/tree/types';
import { BLOCK_NAME_MAX_CHARS, type UnsetNoteCode } from './expressionCopy';

/**
 * How many group levels the editor indents. A group nested deeper renders
 * collapsed and opens as the focused view, so a 360px panel never scrolls
 * sideways.
 */
export const MAX_INDENT_DEPTH = 3;

/** The parameter a call's argument at `index` fills, variadic runs repeating. */
export function paramAt(params: readonly CatalogParam[], index: number): CatalogParam | undefined {
  const fixed = params.filter((param) => !param.variadic);
  if (index < fixed.length) return fixed[index];
  const run = params.filter((param) => param.variadic);
  return run.length > 0 ? run[(index - fixed.length) % run.length] : undefined;
}

/** A call's pinned parameters, or `undefined` when its catalog entry has none. */
export function paramsOf(call: Pick<CallNode, 'name'>): readonly CatalogParam[] | undefined {
  const entry = FUNCTION_CATALOG[call.name];
  return entry.kind === 'function' ? entry.params : undefined;
}

/** Whether a call is a group-membership test. */
export function isMembershipCall(call: CallNode): boolean {
  return FUNCTION_CATALOG[call.name].category === 'membership';
}

/**
 * The unset-attribute note a block carries: a comparison of an attribute with a
 * boolean literal (`!=` either way matches an unset attribute; `== false`
 * misses it), or a negated bare attribute, whose result on an unset value Okta
 * has not been observed to give.
 *
 * @param node - A block's node.
 * @returns The note's code, or `undefined` when its reading needs none.
 */
export function unsetNoteOf(node: TreeNode): UnsetNoteCode | undefined {
  if (node.kind === 'not')
    return node.operand.kind === 'attribute' ? 'unset-unverified' : undefined;
  if (node.kind !== 'compare') return undefined;
  const pair =
    node.left.kind === 'attribute' && node.right.kind === 'literal'
      ? node.right
      : node.right.kind === 'attribute' && node.left.kind === 'literal'
        ? node.left
        : undefined;
  if (!pair || typeof pair.value !== 'boolean') return undefined;
  if (node.operator === 'ne') return 'matches-unset';
  return node.operator === 'eq' && pair.value === false ? 'misses-unset' : undefined;
}

/** A node's own text, cut to {@link BLOCK_NAME_MAX_CHARS} for an accessible name. */
export function nameText(node: TreeNode, source: string): string {
  const chars = Array.from(source.slice(node.inner[0], node.inner[1]).trim());
  return chars.length > BLOCK_NAME_MAX_CHARS
    ? `${chars.slice(0, BLOCK_NAME_MAX_CHARS).join('')}…`
    : chars.join('');
}
