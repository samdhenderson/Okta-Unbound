/**
 * @module test/factories/sentenceCorpus
 * @description The sentence lens's corpus property harness: every parseable rule-corpus fixture
 * read as a sentence, and the checks every intent's result must pass.
 *
 * @remarks
 * - Every patch must sit inside the region the intent edits, and the result must parse.
 * - For a meaning-preserving intent, the evaluator must answer every fixture user as it did for
 *   the original.
 * - A test file using it mocks the logger itself: the evaluator logs a reason code per
 *   unevaluable answer.
 */

import { expect } from 'vitest';
import { createDoc, type RuleDoc } from '../../shared/rules/builder/document';
import { applyPatches } from '../../shared/rules/builder/patch';
import { allPlaced, type SentenceEditResult } from '../../shared/rules/builder/sentence/editKit';
import { projectSentence } from '../../shared/rules/builder/sentence/project';
import type { Sentence, SentenceGroup } from '../../shared/rules/builder/sentence/types';
import { nodeAt } from '../../shared/rules/builder/tree/navigate';
import { projectTree } from '../../shared/rules/builder/tree/project';
import type { NodePath, TreeNode } from '../../shared/rules/builder/tree/types';
import { corpusGroupsFor, ruleCorpusExpressions, ruleCorpusUsers } from './ruleCorpus';
import { outcomesOfText, type EvaluationSubject } from './treeIntent';

/** One fixture, read every way an intent needs it. */
export interface SentenceCase {
  readonly source: string;
  readonly doc: RuleDoc;
  readonly tree: TreeNode;
  readonly sentence: Sentence;
}

/** A text read as a sentence on the group-rule surface. */
export const sentenceOfText = (text: string): Sentence =>
  projectSentence(projectTree(createDoc(text), 'groupRule'), text, 'groupRule');

/**
 * Every parseable fixture of the rule corpus, as a case.
 *
 * @returns The cases, in corpus order.
 */
export function sentenceCases(): SentenceCase[] {
  return ruleCorpusExpressions()
    .filter((source) => createDoc(source).parse.ok)
    .map((source) => {
      const doc = createDoc(source);
      const tree = projectTree(doc, 'groupRule');
      return { source, doc, tree, sentence: projectSentence(tree, source, 'groupRule') };
    });
}

const subjects: EvaluationSubject[] = ruleCorpusUsers.slice(0, 12).map((user) => ({
  user,
  groups: corpusGroupsFor(user, ruleCorpusExpressions()),
}));

/** A boolean surface's root group, if the sentence has one. */
export const rootOf = (sentence: Sentence): SentenceGroup | undefined =>
  sentence.shape === 'condition' ? sentence.root : undefined;

/** The rows of a sentence that sit in a group, each with where it sits. */
export const rowsOf = (sentence: Sentence) =>
  allPlaced(sentence).filter((placed) => placed.parent !== undefined);

/**
 * The span of the node at a path: the region an edit there may touch.
 *
 * @param tree - The tree.
 * @param path - The node.
 * @returns Its span, parentheses included.
 */
export function region(tree: TreeNode, path: NodePath): readonly [number, number] {
  const node = nodeAt(tree, path);
  if (!node) throw new Error(`no node at ${path.join('.')}`);
  return node.span;
}

/** Accepted-intent counts per name, to prove each property ran. */
export type AcceptedCounts = Map<string, number>;

/**
 * Check an intent's result: every patch inside `within`, the result parses.
 * Counts it under `name` when it was accepted with a change.
 *
 * @returns The edited text and its sentence, or `undefined` for a refusal or no change.
 */
export function checkIntent(
  accepted: AcceptedCounts,
  name: string,
  c: SentenceCase,
  result: SentenceEditResult,
  within: readonly [number, number],
): { text: string; sentence: Sentence } | undefined {
  if (!result.ok || result.patches.length === 0) return undefined;
  const where = `${name}: ${c.source}`;
  for (const patch of result.patches) {
    expect(patch.start >= within[0] && patch.end <= within[1], where).toBe(true);
  }
  const applied = applyPatches(c.source, result.patches);
  expect(applied.ok, where).toBe(true);
  if (!applied.ok) return undefined;
  const doc = createDoc(applied.text);
  expect(doc.parse.ok || doc.parse.reasonCode === 'empty', `${where}\n -> ${applied.text}`).toBe(
    true,
  );
  accepted.set(name, (accepted.get(name) ?? 0) + 1);
  return { text: applied.text, sentence: sentenceOfText(applied.text) };
}

/**
 * Assert the evaluator answers a text exactly as it answers the case's source.
 *
 * @param c - The case.
 * @param text - The edited text.
 * @param name - The intent, for the failure message.
 */
export function expectSameVerdict(c: SentenceCase, text: string, name: string): void {
  expect(outcomesOfText(text, subjects), `${name}: ${c.source}\n -> ${text}`).toEqual(
    outcomesOfText(c.source, subjects),
  );
}
