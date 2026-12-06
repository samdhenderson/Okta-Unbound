/**
 * @module sidepanel/components/policies/customExpressionLines
 * @description Reads an app sign-in rule's custom expression as indented lines for the
 * Policies tab's read view: the sentence lens's structure (all of / any of / none of,
 * conditions, memberships) in the sentence editor's own words, with every value shown as its
 * exact source text.
 *
 * @remarks
 * - Values are never paraphrased: `user.profile.department` reads as written, so the line
 *   states what the expression says and nothing the panel inferred.
 * - Text the lens keeps as written carries its reason code.
 */

import { createDoc, sliceOf } from '../../../shared/rules/builder/document';
import { projectSentence } from '../../../shared/rules/builder/sentence/project';
import type {
  SentenceGroup,
  SentenceItem,
  SentenceValue,
} from '../../../shared/rules/builder/sentence/types';
import { nodeAt } from '../../../shared/rules/builder/tree/navigate';
import { projectTree } from '../../../shared/rules/builder/tree/project';
import type {
  AttributeTypeLookup,
  CallNode,
  CriterionKey,
  IslandReason,
  NodePath,
  TreeNode,
} from '../../../shared/rules/builder/tree/types';
import { MODE_WORDS, OPERATOR_WORDS } from '../rules/builder/sentence/sentenceCopy';
import {
  MEMBERSHIP_KIND_LABEL,
  SURFACE_PRESENTATION,
} from '../rules/builder/sentence/sentenceLabels';

/** The surfaces a policy rule's custom expression is read on. */
export type CustomExpressionSurface = 'appSignIn' | 'accountManagement';

/** One line of the read view. */
export interface ExpressionLine {
  /** Nesting depth: 0 for the root line. */
  readonly depth: number;
  /** The line's words. Values inside are tenant text. **Untrusted.** */
  readonly text: string;
  /** Present when the line is text kept as written, with why. */
  readonly kept?: IslandReason;
}

/** The exact source text of a node, by path. */
function textAt(tree: TreeNode, source: string, path: NodePath): string {
  const node = nodeAt(tree, path);
  return node ? sliceOf(createDoc(source), node.span) : '';
}

/** A value's exact source text. */
function valueText(tree: TreeNode, source: string, value: SentenceValue): string {
  if (value.kind === 'empty') return '';
  return textAt(tree, source, value.path);
}

/** How each criterion reads after "a group", for one value and for any of several. */
const CRITERION_WORDS: Readonly<Record<CriterionKey, { one: string; any: string }>> = {
  'group.id': { one: 'whose id is', any: 'whose id is one of' },
  'group.source.id': { one: 'whose source id is', any: 'whose source id is one of' },
  'group.type': { one: 'whose type is', any: 'whose type is one of' },
  'group.profile.name': { one: 'whose name starts with', any: 'whose name starts with one of' },
};

/** An exact name criterion's words. */
const EXACT_NAME_WORDS = { one: 'whose name is', any: 'whose name is one of' } as const;

/**
 * The criteria of an `isMemberOfCriteria` call, in words: Okta matches one group
 * meeting every criterion, any of a criterion's several values.
 */
function criteriaWords(call: CallNode, source: string): string {
  const doc = createDoc(source);
  let at = 0;
  return (call.criteria ?? [])
    .map((criterion) => {
      const values = call.args.slice(at, at + criterion.count).map((arg) => sliceOf(doc, arg.span));
      at += criterion.count;
      const words =
        criterion.key === 'group.profile.name' && criterion.operator === 'EXACT'
          ? EXACT_NAME_WORDS
          : CRITERION_WORDS[criterion.key];
      return `${values.length > 1 ? words.any : words.one} ${values.join(', ')}`;
    })
    .join(', and ');
}

/** The reason of the first value kept as written anywhere inside a row, if any. */
function keptWithin(value: unknown): IslandReason | undefined {
  if (Array.isArray(value)) {
    for (const child of value) {
      const found = keptWithin(child);
      if (found) return found;
    }
    return undefined;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  const node = value as { kind?: unknown; reason?: unknown };
  if (node.kind === 'kept' && typeof node.reason === 'string') return node.reason as IslandReason;
  for (const child of Object.values(value)) {
    const found = keptWithin(child);
    if (found) return found;
  }
  return undefined;
}

/** The words for one row, or the lines of a nested group. */
function itemLines(
  item: SentenceItem,
  depth: number,
  tree: TreeNode,
  source: string,
): ExpressionLine[] {
  // A row with any part kept as written is shown as written, with that reason:
  // never words around a part the panel did not read.
  if (item.kind !== 'group' && item.kind !== 'kept') {
    const kept = keptWithin(item);
    if (kept) return [{ depth, text: textAt(tree, source, item.path), kept }];
  }
  switch (item.kind) {
    case 'group':
      return groupLines(item, depth, tree, source, `${capitalise(MODE_WORDS[item.mode])}:`);
    case 'condition': {
      const subject = valueText(tree, source, item.subject);
      const right =
        item.right === undefined
          ? ''
          : Array.isArray(item.right)
            ? ` ${item.right.map((value) => valueText(tree, source, value)).join(', ')}`
            : ` ${valueText(tree, source, item.right as SentenceValue)}`;
      return [{ depth, text: `${subject} ${OPERATOR_WORDS[item.operator]}${right}` }];
    }
    case 'membership': {
      const values =
        item.by === 'ids'
          ? (item.groupIds ?? [])
          : (item.names ?? []).map((value) => valueText(tree, source, value));
      const words = `${item.negated ? 'Not a member' : 'Member'} of ${MEMBERSHIP_KIND_LABEL[item.by]}`;
      return [{ depth, text: `${words} ${values.join(', ')}` }];
    }
    case 'function': {
      const call = nodeAt(tree, item.call.path);
      if (call?.kind === 'call' && call.name === 'isMemberOfCriteria' && call.criteria) {
        return [{ depth, text: `Member of a group ${criteriaWords(call, source)}` }];
      }
      return [{ depth, text: textAt(tree, source, item.path) }];
    }
    case 'value':
      return [{ depth, text: textAt(tree, source, item.path) }];
    case 'kept':
      return [{ depth, text: sliceOf(createDoc(source), item.span), kept: item.reason }];
  }
}

/** A group's opening line and its rows, one level deeper. */
function groupLines(
  group: SentenceGroup,
  depth: number,
  tree: TreeNode,
  source: string,
  opening: string,
): ExpressionLine[] {
  if (group.implicit && group.children.length === 1) {
    return itemLines(group.children[0], depth, tree, source);
  }
  return [
    { depth, text: opening },
    ...group.children.flatMap((child) => itemLines(child, depth + 1, tree, source)),
  ];
}

/** Upper-case a phrase's first letter. */
function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The read view's lines for a custom expression.
 *
 * @param source - The expression. **Untrusted.**
 * @param schema - The user profile's types, when loaded: `contains` on a profile attribute
 *   reads by its type, and stays kept as written without it.
 * @param surface - The policy's surface: app sign-in, or account management.
 * @param phrase - The root line's words; the surface's own by default.
 * @returns The lines, root first.
 */
export function customExpressionLines(
  source: string,
  schema?: AttributeTypeLookup,
  surface: CustomExpressionSurface = 'appSignIn',
  phrase: string = SURFACE_PRESENTATION[surface].rootPhrase,
): ExpressionLine[] {
  const tree = projectTree(createDoc(source), surface, schema);
  const sentence = projectSentence(tree, source, surface);
  if (sentence.shape === 'unparseable') {
    return [{ depth: 0, text: source, kept: sentence.kept.reason }];
  }
  if (sentence.shape !== 'condition') return [{ depth: 0, text: source }];
  const { root } = sentence;
  if (root.implicit && root.children.length === 1) {
    const only = root.children[0];
    return only.kind === 'group'
      ? groupLines(only, 0, tree, source, `${phrase} ${MODE_WORDS[only.mode]}:`)
      : [{ depth: 0, text: `${phrase}:` }, ...itemLines(only, 1, tree, source)];
  }
  return groupLines(root, 0, tree, source, `${phrase} ${MODE_WORDS[root.mode]}:`);
}
