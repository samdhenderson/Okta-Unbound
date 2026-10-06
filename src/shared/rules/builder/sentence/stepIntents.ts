/**
 * @module shared/rules/builder/sentence/stepIntents
 * @description The sentence editor's step intents — add a step to a value,
 * remove one, apply one a place earlier, set one of a step's own arguments —
 * each from a {@link RuleDoc} and a node path to text patches with a status
 * message, or a coded refusal. Each applies the type-change rule
 * (`sentence/valueIntents`): a step that changes a subject's type resets its
 * condition's operator in the same patch.
 */

import { SURFACES } from '../../dialect/catalog';
import type { RuleDoc } from '../document';
import { keep, type DraftNode } from '../tree/draft';
import { isRefused, refuse } from '../tree/editKit';
import { replaceNode } from '../tree/edits';
import { nodeAt } from '../tree/navigate';
import type { NodePath, TreeNode } from '../tree/types';
import { functionOffered } from './availability';
import {
  readDoc,
  refuseSentence,
  withStatus,
  type SentenceContext,
  type SentenceEditResult,
} from './editKit';
import { readStep, sentenceTypeOf, STEPS, writeStep } from './steps';
import type { StepId } from './types';
import { withTypeRule } from './valueIntents';

/** A subject as a step writes it: an attribute re-printed canonically, anything else as written. */
function subjectDraft(node: TreeNode, source: string): DraftNode {
  if (node.kind === 'attribute' && node.path !== undefined && !node.computed) {
    return { kind: 'attribute', source: node.source, path: node.path };
  }
  return keep(node, source);
}

/** Whether a value of a type is what a step applies to. Every step fits `unknown`. */
function stepFits(id: StepId, type: TreeNode['type']): boolean {
  const own = sentenceTypeOf(type);
  return own === 'unknown' || own === STEPS[id].subject;
}

/**
 * Add a step to a value: the value wrapped in the step's function (or `[n]`
 * for `item`), its own arguments those given or empty.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The value's node.
 * @param step - The step.
 * @param args - The step's own arguments; missing ones are written empty.
 * @returns The patch and status, or a refusal (`step-not-offered`, `step-does-not-fit`).
 */
export function addStep(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  step: StepId,
  args: readonly DraftNode[] = [],
): SentenceEditResult {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const node = nodeAt(reading.tree, path);
  if (!node) return refuseSentence('no-such-value');
  const { fn } = STEPS[step];
  if (fn !== 'index' && !functionOffered(fn, ctx)) return refuseSentence('step-not-offered');
  if (!stepFits(step, node.type)) return refuseSentence('step-does-not-fit');
  const draft = writeStep(
    SURFACES[ctx.surface].dialect,
    step,
    subjectDraft(node, doc.source),
    args,
  );
  if (!draft) return refuseSentence('dialect-not-written');
  return withTypeRule(
    doc,
    ctx,
    path,
    (current) => replaceNode(current, ctx, path, draft),
    (reset) => ({ code: 'step-added', step, ...(reset ? { reset } : {}) }),
  );
}

/** The step at a path, or why there is none. */
function stepAt(doc: RuleDoc, ctx: SentenceContext, path: NodePath) {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const node = nodeAt(reading.tree, path);
  const step = node && readStep(node);
  return node && step ? { node, step } : refuseSentence('not-a-step');
}

/**
 * Remove a step: the value it applied to takes its place, as written.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The step's node.
 * @returns The patch and status, or a refusal.
 */
export function removeStep(doc: RuleDoc, ctx: SentenceContext, path: NodePath): SentenceEditResult {
  const found = stepAt(doc, ctx, path);
  if ('ok' in found) return found;
  const subject = keep(found.step.subject, doc.source);
  return withTypeRule(
    doc,
    ctx,
    path,
    (current) => replaceNode(current, ctx, path, subject),
    (reset) => ({ code: 'step-removed', step: found.step.id, ...(reset ? { reset } : {}) }),
  );
}

/** A step node rebuilt around another subject, its own arguments kept as written. */
function rebuilt(node: TreeNode, subject: DraftNode, source: string): DraftNode {
  if (node.kind === 'index')
    return { kind: 'index', target: subject, position: keep(node.position, source) };
  if (node.kind !== 'call') return keep(node, source);
  return {
    kind: 'call',
    callee: node.callee,
    args: [subject, ...node.args.slice(1).map((arg) => keep(arg, source))],
  };
}

/**
 * Apply a step one place earlier: swapped with the step it is applied to,
 * so `lower case ▸ part after "@"` becomes `part after "@" ▸ lower case`.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The step's node.
 * @returns The patch and status, or a refusal (`already-innermost`, `step-does-not-fit`).
 */
export function moveStepEarlier(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
): SentenceEditResult {
  const found = stepAt(doc, ctx, path);
  if ('ok' in found) return found;
  const { node, step } = found;
  const inner = readStep(step.subject);
  if (!inner) return refuseSentence('already-innermost');
  const base = inner.subject;
  const resultOfOuter = STEPS[step.id].result;
  if (!stepFits(step.id, base.type)) return refuseSentence('step-does-not-fit');
  if (resultOfOuter !== 'unknown' && resultOfOuter !== STEPS[inner.id].subject) {
    return refuseSentence('step-does-not-fit');
  }
  const swapped = rebuilt(
    step.subject,
    rebuilt(node, keep(base, doc.source), doc.source),
    doc.source,
  );
  return withTypeRule(
    doc,
    ctx,
    path,
    (current) => replaceNode(current, ctx, path, swapped),
    (reset) => ({ code: 'step-moved', step: step.id, ...(reset ? { reset } : {}) }),
  );
}

/**
 * Set one of a step's own arguments (`item`'s is its position, counting from 0).
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The step's node.
 * @param index - Which of its own arguments.
 * @param draft - The new argument.
 * @returns The patch and status, or a refusal.
 */
export function setStepArg(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
  index: number,
  draft: DraftNode,
): SentenceEditResult {
  const found = stepAt(doc, ctx, path);
  if ('ok' in found) return found;
  const arg = found.step.args[index];
  if (!arg) return refuse('index-out-of-range');
  return withStatus(replaceNode(doc, ctx, [...path, ...arg.path], draft), {
    code: 'step-arg-set',
    step: found.step.id,
  });
}
