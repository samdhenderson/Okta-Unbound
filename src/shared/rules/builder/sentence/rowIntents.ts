/**
 * @module shared/rules/builder/sentence/rowIntents
 * @description The sentence editor's row intents: change a condition's operator, ignore case,
 * delete or duplicate a row. Each takes a {@link RuleDoc} and a row path and returns text
 * patches with a status message, or a coded refusal.
 *
 * @remarks
 * - Every intent compiles to the tree edits.
 * - A row's subject, its right side and a duplicated row are carried as written (`keep`), so
 *   their bytes never change. Only the text the intent rewrites is printed, through the proved
 *   printer.
 */

import { SURFACES } from '../../dialect/catalog';
import type { RuleDoc } from '../document';
import { setIgnoreCase as setTreeIgnoreCase } from '../tree/caseEdits';
import { keep, type DraftNode } from '../tree/draft';
import { isRefused } from '../tree/editKit';
import { replaceNode } from '../tree/edits';
import { insertChild } from '../tree/groupEdits';
import { deleteNode } from '../tree/moveEdits';
import { nodeAt } from '../tree/navigate';
import type { NodePath, TreeNode } from '../tree/types';
import { operatorFits, operatorOffered } from './availability';
import {
  findRow,
  readDoc,
  refuseSentence,
  withStatus,
  type Placed,
  type Reading,
  type SentenceContext,
  type SentenceEditResult,
} from './editKit';
import { OPERATORS } from './operators';
import { isItems, writeCondition, type RightDraft } from './operatorWriters';
import { emptyOf } from './steps';
import { summarizeRow, summarizeValue } from './summary';
import type {
  OperatorId,
  Sentence,
  SentenceCondition,
  SentenceGroup,
  SentenceValue,
} from './types';

/**
 * The node a sentence value or row was read from.
 *
 * @throws When the path leads to no node in the tree.
 */
export function nodeOf(tree: TreeNode, path: NodePath): TreeNode {
  const node = nodeAt(tree, path);
  if (!node) throw new Error('sentence: a read path leads nowhere');
  return node;
}

/**
 * A row's text as it moves or is copied: its full extent, parentheses
 * included, except the operand of a `!`, whose parentheses belong to the
 * `!(…)` around it and stay there.
 *
 * @param tree - The tree the row was read from.
 * @param path - The row.
 * @param source - The text.
 * @returns The text to carry.
 */
export function rowText(tree: TreeNode, path: NodePath, source: string): string {
  const node = nodeOf(tree, path);
  const parent = path.length > 0 ? nodeAt(tree, path.slice(0, -1)) : undefined;
  const [start, end] = parent?.kind === 'not' ? node.inner : node.span;
  return source.slice(start, end);
}

/** A condition's right side carried into an operator's shape (the handoff's type-change rules). */
function adaptRight(
  row: SentenceCondition,
  operator: OperatorId,
  tree: TreeNode,
  source: string,
): RightDraft {
  const shape = OPERATORS[operator].takesRight;
  if (shape === 'none') return undefined;
  const kept = (value: SentenceValue): DraftNode => keep(nodeOf(tree, value.path), source);
  const { right } = row;
  const empty = emptyOf(row.type === 'unknown' || row.type === 'list' ? 'text' : row.type);
  const items = right === undefined ? [] : isItems(right) ? right.map(kept) : [kept(right)];
  if (shape === 'list') return items.length > 0 ? items : [empty];
  return items[0] ?? empty;
}

/**
 * A condition rewritten with another operator, as a draft: the subject kept
 * as written on its side, the right side adapted to the operator's shape
 * (dropped for one that takes none, made a list for `oneOf`, its first item
 * kept on leaving it).
 *
 * @returns The draft, or `undefined` when the surface's dialect has no writers.
 */
export function conditionDraft(
  ctx: SentenceContext,
  tree: TreeNode,
  source: string,
  row: SentenceCondition,
  operator: OperatorId,
): DraftNode | undefined {
  const subject = keep(nodeOf(tree, row.subject.path), source);
  const right = adaptRight(row, operator, tree, source);
  return writeCondition(SURFACES[ctx.surface].dialect, operator, subject, right, row.subjectSide);
}

/** A condition rewritten with another operator ({@link conditionDraft}). */
function rewriteCondition(
  doc: RuleDoc,
  ctx: SentenceContext,
  tree: TreeNode,
  row: SentenceCondition,
  operator: OperatorId,
): SentenceEditResult {
  const draft = conditionDraft(ctx, tree, doc.source, row, operator);
  if (!draft) return refuseSentence('dialect-not-written');
  return withStatus(replaceNode(doc, ctx, row.path, draft), {
    code: 'operator-changed',
    row: summarizeRow(row),
    from: row.operator,
    to: operator,
  });
}

/** The condition row at a path, or why there is none. */
function conditionAt(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
): { tree: TreeNode; row: SentenceCondition } | SentenceEditResult {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const placed = findRow(reading.sentence, path);
  if (!placed) return refuseSentence('no-such-row');
  if (placed.item.kind !== 'condition') return refuseSentence('not-a-condition');
  return { tree: reading.tree, row: placed.item };
}

/**
 * Change a condition's operator. Crosses freely between comparisons, test
 * calls and their `!` forms; the subject is kept as written, the right side
 * adapted (see {@link rewriteCondition}).
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param rowPath - The condition row.
 * @param operator - The new operator.
 * @returns The patch and status, or a refusal (`operator-not-offered` for one
 *   that does not fit the condition's type or that the surface does not offer).
 */
export function setOperator(
  doc: RuleDoc,
  ctx: SentenceContext,
  rowPath: NodePath,
  operator: OperatorId,
): SentenceEditResult {
  const found = conditionAt(doc, ctx, rowPath);
  if ('ok' in found) return found;
  const { tree, row } = found;
  if (row.operator === operator) return { ok: true, patches: [], status: { code: 'unchanged' } };
  if (!operatorFits(operator, row.type) || !operatorOffered(operator, ctx)) {
    return refuseSentence('operator-not-offered');
  }
  return rewriteCondition(doc, ctx, tree, row, operator);
}

/**
 * Turn "ignore case" on or off for a condition (`tree/caseEdits`).
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param rowPath - The condition row.
 * @param on - Whether it should ignore case.
 * @returns The patch and status, or a refusal (`not-case-foldable`).
 */
export function setIgnoreCase(
  doc: RuleDoc,
  ctx: SentenceContext,
  rowPath: NodePath,
  on: boolean,
): SentenceEditResult {
  const found = conditionAt(doc, ctx, rowPath);
  if ('ok' in found) return found;
  const { row } = found;
  return withStatus(setTreeIgnoreCase(doc, ctx, row.test, on), {
    code: on ? 'ignore-case-on' : 'ignore-case-off',
    subject: summarizeValue(row.subject),
  });
}

/** The row at a path, placed in its group, with the tree it was read from. */
export function rowAt(
  doc: RuleDoc,
  ctx: SentenceContext,
  path: NodePath,
): (Reading & { placed: Placed & { parent: SentenceGroup } }) | SentenceEditResult {
  const reading = readDoc(doc, ctx);
  if (isRefused(reading)) return reading;
  const placed = findRow(reading.sentence, path);
  if (!placed?.parent) return refuseSentence('no-such-row');
  return { ...reading, placed: placed as Placed & { parent: SentenceGroup } };
}

/**
 * The path a row's removal deletes: the row, or, when it is the lone child
 * of a group with no text of its own (a `!` around one thing), that group,
 * and so on up, so no group is ever left empty.
 */
export function removalPath(sentence: Sentence, path: NodePath): NodePath {
  let current = path;
  for (;;) {
    const parent = findRow(sentence, current)?.parent;
    if (!parent || parent.container !== undefined || parent.mode !== 'none') return current;
    current = parent.path;
  }
}

/**
 * Delete a row, with the connective that joined it. A group left with one
 * row collapses; a `none` group left with none goes too.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The row (any item of a group, a group included).
 * @returns The patches and status, or a refusal.
 */
export function deleteRow(doc: RuleDoc, ctx: SentenceContext, path: NodePath): SentenceEditResult {
  const found = rowAt(doc, ctx, path);
  if ('ok' in found) return found;
  return withStatus(deleteNode(doc, ctx, removalPath(found.sentence, path)), {
    code: 'deleted',
    row: summarizeRow(found.placed.item),
  });
}

/**
 * Put a draft into a group at a position: joined with the group's own
 * connective, or, for a group of one lone child, written as a new `||`
 * (for `none`) or `&&` group of the child and the draft.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param group - The group.
 * @param index - Position among its rows.
 * @param draft - What to insert.
 * @returns The tree edit's result.
 */
export function insertInto(
  doc: RuleDoc,
  ctx: SentenceContext,
  tree: TreeNode,
  group: SentenceGroup,
  index: number,
  draft: DraftNode,
): ReturnType<typeof insertChild> {
  if (group.container !== undefined) return insertChild(doc, ctx, group.container, index, draft);
  const lone = group.children[0];
  const kept: DraftNode = { kind: 'text', text: rowText(tree, lone.path, doc.source) };
  return replaceNode(doc, ctx, lone.path, {
    kind: 'group',
    connective: group.mode === 'none' ? 'any' : 'all',
    children: index === 0 ? [draft, kept] : [kept, draft],
  });
}

/**
 * Duplicate a row: a byte-for-byte copy inserted right after it.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @param path - The row.
 * @returns The patches and status, or a refusal.
 */
export function duplicate(doc: RuleDoc, ctx: SentenceContext, path: NodePath): SentenceEditResult {
  const found = rowAt(doc, ctx, path);
  if ('ok' in found) return found;
  const { tree, placed } = found;
  const text = rowText(tree, placed.item.path, doc.source);
  return withStatus(
    insertInto(doc, ctx, tree, placed.parent, placed.index + 1, { kind: 'text', text }),
    { code: 'duplicated', row: summarizeRow(placed.item) },
  );
}
