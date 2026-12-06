/**
 * @module sidepanel/components/rules/builder/sentence/blockName
 * @description The accessible name of each sentence row: what kind of row it is, then the
 * row's own text, cut to a readable length. For example, `Condition: user.department ==
 * "Sales"`, or a group as `Group: any of, 3 rows`.
 *
 * @remarks
 * - Keyed off the node's kind and the catalog's category, never off copy.
 */
import type { SentenceItem } from '../../../../../shared/rules/builder/sentence/types';
import { nodeAt } from '../../../../../shared/rules/builder/tree/navigate';
import type { TreeNode } from '../../../../../shared/rules/builder/tree/types';
import { pluralize } from '../../../../../shared/utils/plural';
import { BLOCK_KIND_NAME, GROUP_NAME } from '../expression/expressionCopy';
import { isMembershipCall, nameText } from '../expression/expressionModel';
import { MODE_WORDS } from './sentenceCopy';

/**
 * A block's accessible name: `Condition: user.department == "Sales"`,
 * `Group: Any of these conditions, 3 blocks`, `NOT Test: String.startsWith(…)`.
 *
 * @param node - The block's node.
 * @param source - The text it was projected from. **Untrusted**, quoted escaped.
 * @returns The name.
 */
export function blockName(node: TreeNode, source: string): string {
  switch (node.kind) {
    case 'not':
      return `${BLOCK_KIND_NAME.not} ${blockName(node.operand, source)}`;
    case 'group':
      return `${BLOCK_KIND_NAME.group}: ${GROUP_NAME[node.connective]}, ${pluralize(node.children.length, 'block')}`;
    case 'compare':
      return `${BLOCK_KIND_NAME.compare}: ${nameText(node, source)}`;
    case 'call': {
      const kind = isMembershipCall(node) ? 'membership' : node.role === 'test' ? 'test' : 'value';
      return `${BLOCK_KIND_NAME[kind]}: ${nameText(node, source)}`;
    }
    case 'island':
      return `${BLOCK_KIND_NAME.island}: ${nameText(node, source)}`;
    case 'conditional':
      return `${BLOCK_KIND_NAME.conditional}: ${nameText(node, source)}`;
    case 'index':
      return `${BLOCK_KIND_NAME.index}: ${nameText(node, source)}`;
    case 'elvis':
      return `${BLOCK_KIND_NAME.elvis}: ${nameText(node, source)}`;
    case 'concat':
      return `${BLOCK_KIND_NAME.concat}: ${nameText(node, source)}`;
    case 'attribute':
    case 'literal':
    case 'list':
      return `${BLOCK_KIND_NAME.value}: ${nameText(node, source)}`;
  }
}

/**
 * A sentence row's accessible name.
 *
 * @param item - The row.
 * @param tree - The tree it was read from.
 * @param source - The text. **Untrusted**, quoted escaped.
 * @returns The name.
 */
export function rowName(item: SentenceItem, tree: TreeNode, source: string): string {
  if (item.kind === 'group') {
    return `${BLOCK_KIND_NAME.group}: ${MODE_WORDS[item.mode]}, ${pluralize(item.children.length, 'row')}`;
  }
  const node = nodeAt(tree, item.path);
  return node ? blockName(node, source) : BLOCK_KIND_NAME.value;
}
