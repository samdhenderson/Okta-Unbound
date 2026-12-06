/**
 * @module shared/rules/builder/sentence/valueIntents
 * @description The sentence editor's value intents: replace a value, change its kind (text, a
 * number, an attribute, joined text, a fallback). Each takes a {@link RuleDoc} and a node path
 * and returns text patches with a status message, or a coded refusal.
 *
 * @remarks
 * - The type-change rule: a value that is a condition's subject decides its operator list.
 *   When an edit leaves the subject a type its operator does not fit, the condition is
 *   rewritten with the type's first offered operator in the same patch. An operator with no
 *   right side drops it, `oneOf` makes it a list, and leaving `oneOf` keeps the first item.
 *   The status names the operator it reset to.
 * - The step intents (`sentence/stepIntents`) share the rule through {@link withTypeRule}.
 */

import type { RuleDoc } from '../document';
import { composeEdits, type EditStep } from '../tree/compose';
import { keep, type DraftNode } from '../tree/draft';
import { isRefused, type TreeEditResult } from '../tree/editKit';
import { replaceNode } from '../tree/edits';
import { isPathPrefix } from '../tree/relocateEdits';
import { nodeAt } from '../tree/navigate';
import type { NodePath, TreeNode } from '../tree/types';
import { operatorFits, resetOperator } from './availability';
import {
  allPlaced,
  findRow,
  readDoc,
  refuseSentence,
  withStatus,
  type SentenceContext,
  type SentenceEditResult,
  type StatusMessage,
} from './editKit';
import { conditionDraft } from './rowIntents';
import { emptyOf, sentenceTypeOf } from './steps';
import type { OperatorId, Sentence, SentenceCondition } from './types';

/** The condition whose subject holds a path, if any. */
function ownerOf(sentence: Sentence, path: NodePath): SentenceCondition | undefined {
  for (const { item } of allPlaced(sentence)) {
    if (item.kind === 'condition' && isPathPrefix(item.subject.path, path)) return item;
  }
  return undefined;
}

/**
 * Run an edit inside a value, then apply the type-change rule to the
 * condition whose subject it is (see the module remarks).
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The value the edit changes.
 * @param edit - The edit, planned against the document so far.
 * @param status - The status, given the operator the rule reset to, if any.
 * @returns One patch for both, with the status, or the first refusal.
 */
export function withTypeRule(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  edit: EditStep,
  status: (reset: OperatorId | undefined) => StatusMessage,
): SentenceEditResult {
  const before = readDoc(doc, ctx);
  if (isRefused(before)) return before;
  const owner = ownerOf(before.sentence, path);
  let reset: OperatorId | undefined;
  const steps: EditStep[] = [edit];
  if (owner) {
    steps.push((current): TreeEditResult => {
      const after = readDoc(current, ctx);
      if (isRefused(after)) return after;
      const row = findRow(after.sentence, owner.path)?.item;
      if (row?.kind !== 'condition' || row.type === 'unknown') return { ok: true, patches: [] };
      if (operatorFits(row.operator, row.type)) return { ok: true, patches: [] };
      const operator = resetOperator(row.type, ctx);
      if (!operator) return { ok: true, patches: [] };
      const draft = conditionDraft(ctx, after.tree, current.source, row, operator);
      if (!draft) return { ok: true, patches: [] };
      reset = operator;
      return replaceNode(current, ctx, row.path, draft);
    });
  }
  const result = composeEdits(doc, steps);
  return withStatus(result, status(reset));
}

/**
 * Replace a value with a draft, applying the type-change rule.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The value's node.
 * @param draft - Its new value.
 * @returns The patch and status, or a refusal.
 */
export function setValue(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  draft: DraftNode,
): SentenceEditResult {
  return withTypeRule(
    doc,
    ctx,
    path,
    (current) => replaceNode(current, ctx, path, draft),
    (reset) => ({ code: 'value-changed', ...(reset ? { reset } : {}) }),
  );
}

/** What a value can be changed into. */
export type ValueKindChoice =
  | { readonly kind: 'text'; readonly value?: string }
  | { readonly kind: 'number'; readonly value?: number }
  | { readonly kind: 'boolean'; readonly value?: boolean }
  | Extract<DraftNode, { kind: 'attribute' }>
  | { readonly kind: 'joined' }
  | { readonly kind: 'fallback' };

/** The draft a kind choice writes in place of a node. */
function kindDraft(choice: ValueKindChoice, node: TreeNode, source: string): DraftNode | undefined {
  switch (choice.kind) {
    case 'text':
      return { kind: 'literal', value: choice.value ?? '' };
    case 'number':
      return { kind: 'literal', value: choice.value ?? 0 };
    case 'boolean':
      return { kind: 'literal', value: choice.value ?? true };
    case 'attribute':
      return choice;
    case 'joined':
      if (node.kind === 'concat') return undefined;
      return { kind: 'concat', parts: [keep(node, source), { kind: 'literal', value: '' }] };
    case 'fallback':
      if (node.kind === 'elvis') return undefined;
      return {
        kind: 'elvis',
        value: keep(node, source),
        fallback: emptyOf(sentenceTypeOf(node.type)),
      };
  }
}

/**
 * Change what kind of value a slot holds: text, a number or true/false (an
 * empty one unless given), an attribute, joined text (the value as its first
 * part), or a fallback (the value, then an empty one of its type). Applies the
 * type-change rule.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The value's node.
 * @param choice - What it becomes.
 * @returns The patch and status (`unchanged` when it already is joined text or a fallback), or a refusal.
 */
export function setValueKind(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  choice: ValueKindChoice,
): SentenceEditResult {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const node = nodeAt(reading.tree, path);
  if (!node) return refuseSentence('no-such-value');
  const draft = kindDraft(choice, node, doc.source);
  if (!draft) return { ok: true, patches: [], status: { code: 'unchanged' } };
  return setValue(doc, ctx, path, draft);
}
