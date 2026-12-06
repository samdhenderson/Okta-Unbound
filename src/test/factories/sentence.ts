/**
 * @module test/factories/sentence
 * @description Test helpers for the sentence lens: a text read as a sentence,
 * a row found by path, and an intent's result as the edited text or its
 * refusal code.
 */

import { createDoc, type RuleDoc } from '../../shared/rules/builder/document';
import { applyPatches } from '../../shared/rules/builder/patch';
import {
  allPlaced,
  findRow,
  type SentenceEditResult,
} from '../../shared/rules/builder/sentence/editKit';
import { projectSentence } from '../../shared/rules/builder/sentence/project';
import type {
  Sentence,
  SentenceGroup,
  SentenceItem,
  SentenceLookup,
} from '../../shared/rules/builder/sentence/types';
import { projectTree } from '../../shared/rules/builder/tree/project';
import type { AttributeTypeLookup, NodePath } from '../../shared/rules/builder/tree/types';
import type { Surface } from '../../shared/rules/dialect/catalog';

/**
 * A text read as a sentence.
 *
 * @param text - Expression text.
 * @param surface - Defaults to `groupRule`.
 * @param schema - Attribute types for the tree.
 * @param lookup - Whether the schema knows each attribute.
 * @returns The sentence.
 */
export function sentenceOf(
  text: string,
  surface: Surface = 'groupRule',
  schema?: AttributeTypeLookup,
  lookup?: SentenceLookup,
): Sentence {
  return projectSentence(projectTree(createDoc(text), surface, schema), text, surface, lookup);
}

/** A boolean surface's root group. */
export function rootOf(
  text: string,
  schema?: AttributeTypeLookup,
  lookup?: SentenceLookup,
): SentenceGroup {
  const sentence = sentenceOf(text, 'groupRule', schema, lookup);
  if (sentence.shape !== 'condition') throw new Error(`not a condition: ${sentence.shape}`);
  return sentence.root;
}

/** The row at a path of a text's sentence. */
export function rowOf(text: string, path: NodePath, schema?: AttributeTypeLookup): SentenceItem {
  const placed = findRow(sentenceOf(text, 'groupRule', schema), path);
  if (!placed) throw new Error(`no row at ${path.join('.')}`);
  return placed.item;
}

/**
 * The text an intent leaves, throwing when it is refused.
 *
 * @param text - The starting text.
 * @param intent - The intent, given the document.
 * @returns The edited text.
 */
export function afterIntent(text: string, intent: (doc: RuleDoc) => SentenceEditResult): string {
  const result = intent(createDoc(text));
  if (!result.ok) throw new Error(`intent refused: ${result.reason}`);
  const applied = applyPatches(text, result.patches);
  if (!applied.ok) throw new Error('patches refused');
  return applied.text;
}

/**
 * Why an intent was refused, or `accepted`.
 *
 * @param text - The starting text.
 * @param intent - The intent, given the document.
 * @returns The refusal code.
 */
export function refusalOf(text: string, intent: (doc: RuleDoc) => SentenceEditResult): string {
  const result = intent(createDoc(text));
  return result.ok ? 'accepted' : result.reason;
}

/**
 * The path of every row a sentence holds in a group, wrappers read around a
 * lone condition left out (their one row is counted instead).
 *
 * @param sentence - The sentence.
 * @returns The paths, in reading order.
 */
export function rowPaths(sentence: Sentence): NodePath[] {
  return allPlaced(sentence)
    .filter(
      ({ item, parent }) =>
        parent && !(item.kind === 'group' && item.implicit && item.container === undefined),
    )
    .map(({ item }) => item.path);
}

/**
 * How many rows that are not groups a sentence or a row holds, at any depth.
 * A condition standing in a value is counted too.
 *
 * @param of - A sentence, or one row.
 * @returns The count.
 */
export function leafCount(of: Sentence | SentenceItem): number {
  const sentence: Sentence =
    'shape' in of
      ? of
      : {
          shape: 'condition',
          root: { kind: 'group', path: [], mode: 'all', children: [of], implicit: true },
        };
  return allPlaced(sentence).filter(({ item, parent }) => parent && item.kind !== 'group').length;
}
