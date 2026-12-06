/**
 * @module shared/rules/builder/document
 * @description The rule builder's document: the source text is the truth, and the parse is
 * derived from it.
 *
 * @remarks
 * - A {@link RuleDoc} pairs a rule expression's exact text with its spanned parse
 *   (`parseRuleSource`).
 * - Every edit is a set of text patches followed by a re-parse ({@link editDoc}), so text no
 *   edit touched is carried through byte-for-byte and the visual and text views can never
 *   drift apart.
 * - An unparseable source is still a document: its parse says why, and where.
 * - The source is untrusted rule text. Nothing here logs it.
 *
 * @see docs/rule-builder.md
 */

import type jsep from 'jsep';
import {
  parseRuleSource,
  type RuleSourceParse,
  type Span,
  type SpannedExpression,
} from '../ruleParser';
import { applyPatches, type PatchRefusal, type TextPatch } from './patch';

/** A rule expression as the builder holds it: the exact text, and its parse. */
export type RuleDoc = {
  /** The expression text, exactly as written. */
  readonly source: string;
  /** The spanned parse of {@link RuleDoc.source}, or why it has none. */
  readonly parse: RuleSourceParse;
};

/** Outcome of {@link editDoc}. Discriminated on `ok`. */
export type DocEdit =
  | { readonly ok: true; readonly doc: RuleDoc }
  | {
      readonly ok: false;
      readonly reason: PatchRefusal;
      /** Indexes into the patch array of the patch(es) refused. */
      readonly patches: readonly number[];
    };

/**
 * Build a document from source text.
 *
 * @param source - Rule expression text (untrusted; never logged).
 * @returns The text and its fresh parse.
 */
export function createDoc(source: string): RuleDoc {
  return { source, parse: parseRuleSource(source) };
}

/**
 * Apply one edit, a set of patches against the document's current offsets,
 * and re-parse. The original document is not changed.
 *
 * @param doc - The document being edited.
 * @param patches - Disjoint replacements against `doc.source`.
 * @returns The new document, or why the patch set was refused.
 */
export function editDoc(doc: RuleDoc, patches: readonly TextPatch[]): DocEdit {
  const result = applyPatches(doc.source, patches);
  if (!result.ok) return { ok: false, reason: result.reason, patches: result.patches };
  return { ok: true, doc: createDoc(result.text) };
}

/**
 * The text a span covers.
 *
 * @param doc - The document the span was taken from.
 * @param span - A `[start, end)` range into `doc.source`.
 * @returns The covered text.
 */
export function sliceOf(doc: RuleDoc, span: Span): string {
  return doc.source.slice(span[0], span[1]);
}

/** A spanned node's range including any enclosing parentheses. */
function extentOf(node: SpannedExpression): Span {
  return node.outer ?? node.span;
}

/** Whether a property value is a child node (an object with a string `type`). */
function isNode(value: unknown): value is SpannedExpression {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof (value as { type: unknown }).type === 'string'
  );
}

/** A node's direct children, in source order. */
function childrenOf(node: jsep.Expression): SpannedExpression[] {
  const children: SpannedExpression[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'span' || key === 'outer') continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (isNode(child)) children.push(child);
    }
  }
  return children.sort((a, b) => extentOf(a)[0] - extentOf(b)[0]);
}

/** Whether an offset lies in `[start, end]`: both ends inclusive, as a caret. */
function holds(span: Span, offset: number): boolean {
  return span[0] <= offset && offset <= span[1];
}

/**
 * The innermost node whose text holds an offset: the caret's context.
 *
 * An offset holds in a node when it lies anywhere from the node's first
 * character to just past its last, parentheses included, so a caret at either
 * edge of a token reads that token. Where two siblings both hold it, the
 * earlier one in the source wins.
 *
 * @param doc - The document.
 * @param offset - A caret offset into `doc.source`.
 * @returns The node, or `null` when the source does not parse or the offset
 *   sits outside the expression (in leading or trailing whitespace).
 */
export function nodeAt(doc: RuleDoc, offset: number): SpannedExpression | null {
  if (!doc.parse.ok || !holds(extentOf(doc.parse.ast), offset)) return null;
  let node: SpannedExpression = doc.parse.ast;
  for (;;) {
    const inner = childrenOf(node).find((child) => holds(extentOf(child), offset));
    if (!inner) return node;
    node = inner;
  }
}

/** A 1-based line and column, for showing a location to a reader. */
export type LineCol = {
  /** 1-based line number. */
  readonly line: number;
  /** 1-based column, counted in UTF-16 code units from the line's start. */
  readonly column: number;
};

/**
 * Where an offset sits as a line and column. `\n`, `\r\n` and a lone `\r`
 * each end one line.
 *
 * @param source - The text.
 * @param offset - An integer offset in `[0, source.length]`.
 * @returns The 1-based line and column.
 * @throws RangeError when the offset is not an integer inside the text.
 */
export function lineColOf(source: string, offset: number): LineCol {
  if (!Number.isInteger(offset) || offset < 0 || offset > source.length) {
    throw new RangeError('lineColOf: offset outside the source');
  }
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset; i++) {
    const char = source[i];
    if (char === '\n' || (char === '\r' && source[i + 1] !== '\n')) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: offset - lineStart + 1 };
}
