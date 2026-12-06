/**
 * @module shared/rules/builder/lint/syntax
 * @description Lints about whether the text is a condition at all: empty, unparseable (with the
 * caret jsep stopped at, and a `=` → `==` fix), past the panel's parse cap, and a root or clause
 * the typed tree infers is never a boolean.
 *
 * @remarks
 * - Pure. It reads no context beyond the schema (for a bare attribute's type).
 *
 * @see docs/rule-builder.md
 */

import { asBinaryExpression, asLiteral, asUnaryExpression } from '../../clauseShape';
import { isBraceList } from '../../ruleParser';
import { MAX_EXPRESSION_LENGTH, parseRuleSource, type SpannedExpression } from '../../ruleParser';
import type { RuleDoc } from '../document';
import { applyPatches, type TextPatch } from '../patch';
import type { TreeNode, TreeType } from '../tree/types';
import {
  lintSurfaceIsBoolean,
  lintTreeOf,
  parseNodesBySpan,
  spanKey,
  type LocatedNode,
} from './tree';
import type { Finding, LintContext, NonBooleanShape } from './types';
import { walkNodes } from './walk';

/** Operators whose result is a string or number, never a boolean. */
const ARITHMETIC_OPERATORS: ReadonlySet<string> = new Set(['+', '-', '*', '/', '%']);

/** Characters that, before a `=`, make it part of a comparison operator. */
const OPERATOR_PREFIXES: ReadonlySet<string> = new Set(['=', '!', '<', '>']);

/**
 * Every `=` outside a string literal that is not part of `==`, `!=`, `<=`,
 * `>=` or `===`. Strings follow Okta's grammar (`shared/rules/ruleParser`): a
 * string runs, literally, from its quote to the next quote of the same kind,
 * and an unclosed one runs to the end.
 *
 * @param source - The rule text.
 * @returns The offsets of each lone `=`.
 */
export function loneEqualsOffsets(source: string): number[] {
  const offsets: number[] = [];
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"' || char === "'") {
      const close = source.indexOf(char, i + 1);
      if (close === -1) break;
      i = close;
      continue;
    }
    if (char !== '=') continue;
    if (source[i + 1] === '=') {
      // `==` or `===`: skip the whole run.
      while (source[i + 1] === '=') i++;
      continue;
    }
    if (i > 0 && OPERATOR_PREFIXES.has(source[i - 1])) continue;
    offsets.push(i);
  }
  return offsets;
}

/** The `parse-error` finding, with the `==` fix when it makes the text parse. */
function parseErrorFinding(doc: RuleDoc, index: number | null): Finding {
  const span = index === null ? null : ([index, Math.min(index + 1, doc.source.length)] as const);
  const patches: TextPatch[] = loneEqualsOffsets(doc.source).map((offset) => ({
    start: offset,
    end: offset + 1,
    text: '==',
  }));
  const finding: Finding = { code: 'parse-error', severity: 'danger', span, data: { index } };
  if (patches.length === 0) return finding;
  const applied = applyPatches(doc.source, patches);
  // Offered only when it is the fix: the patched text must parse.
  if (!applied.ok || !parseRuleSource(applied.text).ok) return finding;
  return { ...finding, fix: { code: 'double-equals', patches } };
}

/**
 * The findings for a source that does not parse: `empty`, `too-long` or
 * `parse-error`.
 *
 * @param doc - The document.
 * @returns At most one finding; none when the source parses.
 */
export function lintParse(doc: RuleDoc): Finding[] {
  if (doc.parse.ok) return [];
  switch (doc.parse.reasonCode) {
    case 'empty':
      return [{ code: 'empty', severity: 'danger', span: null }];
    case 'too-long':
      return [
        {
          code: 'too-long',
          severity: 'danger',
          span: null,
          data: { length: doc.source.length, parseCap: MAX_EXPRESSION_LENGTH },
        },
      ];
    case 'parse-error':
      return [parseErrorFinding(doc, doc.parse.index)];
  }
}

/** Whether a tree type is a value type that is never a boolean. */
function isNonBooleanValue(type: TreeType): boolean {
  return type === 'string' || type === 'number' || type === 'array';
}

/**
 * The shape of an island's parse that is never a boolean: arithmetic with
 * `+ - * / %`, a minus over a non-number literal, or a literal of a type the
 * tree does not model. Any other island may be a boolean, so is `null`.
 */
function islandShapeOf(node: SpannedExpression | undefined): NonBooleanShape | null {
  if (!node) return null;
  if (asLiteral(node)) return 'literal';
  const unary = asUnaryExpression(node);
  if (unary?.operator === '-' && asLiteral(unary.argument)) return 'literal';
  const binary = asBinaryExpression(node);
  return binary && ARITHMETIC_OPERATORS.has(binary.operator) ? 'arithmetic' : null;
}

/**
 * Why a tree node can never evaluate to a boolean, or `null` when it can (or
 * its type is `unknown`). Types are the tree's inference; a refused call is
 * left to `refused-function`.
 */
function nonBooleanShapeOf(
  node: TreeNode,
  parsed: ReadonlyMap<string, LocatedNode>,
): NonBooleanShape | null {
  switch (node.kind) {
    case 'literal':
      return typeof node.value === 'boolean' ? null : 'literal';
    case 'call':
      return node.refused === undefined && isNonBooleanValue(node.type) ? 'value-function' : null;
    case 'attribute':
      return isNonBooleanValue(node.type) ? 'attribute' : null;
    case 'list':
      return 'list';
    case 'conditional':
      return isNonBooleanValue(node.type) ? 'conditional' : null;
    case 'index':
      return isNonBooleanValue(node.type) ? 'index' : null;
    case 'elvis':
      return isNonBooleanValue(node.type) ? 'elvis' : null;
    case 'concat':
      return 'concat';
    case 'island':
      return node.reason === 'arithmetic' || node.reason === 'other-syntax'
        ? islandShapeOf(parsed.get(spanKey(node.inner))?.node)
        : null;
    case 'group':
    case 'not':
    case 'compare':
      return null;
  }
}

/**
 * The condition's clauses in the tree: the children of every and/or group,
 * descending through nested groups and through a negation wrapped around a
 * group. A root that is not a chain is its implicit group's one clause.
 */
function treeClausesOf(node: TreeNode, into: TreeNode[]): TreeNode[] {
  if (node.kind === 'group') node.children.forEach((child) => treeClausesOf(child, into));
  else if (node.kind === 'not' && node.operand.kind === 'group') treeClausesOf(node.operand, into);
  else into.push(node);
  return into;
}

/**
 * `not-a-boolean`: on a surface whose result is a boolean (`groupRule`), the
 * condition's root, or one of its clauses (under any negation), infers to a
 * type that is never a boolean: a string or number literal, a call whose
 * catalog result is a string, number or list, arithmetic, text joined with
 * `+`, an array literal, a ternary whose branches share a non-boolean type, or
 * (with a schema) a bare attribute whose schema type is string, number or
 * array. Types are the typed tree's inference, so a type it leaves `unknown`
 * is never reported.
 *
 * @param doc - The document.
 * @param ctx - The lint context; only `schema` is read (for attribute types).
 * @returns One finding per offending clause.
 */
export function lintNotBoolean(doc: RuleDoc, ctx: LintContext): Finding[] {
  if (!doc.parse.ok || !lintSurfaceIsBoolean()) return [];
  const parsed = parseNodesBySpan(doc.parse.ast);
  const findings: Finding[] = [];
  for (const clause of treeClausesOf(lintTreeOf(doc, ctx), [])) {
    let target = clause;
    while (target.kind === 'not') target = target.operand;
    const shape = nonBooleanShapeOf(target, parsed);
    if (shape) {
      findings.push({
        code: 'not-a-boolean',
        severity: 'danger',
        span: target.inner,
        data: { shape },
      });
    }
  }
  return findings;
}

/** How many square-bracket lists one lint pass proves a braces fix for. */
const MAX_BRACE_FIX_PROOFS = 16;

/**
 * `list-square-brackets`: a list literal written `[a, b]`. It parses here, so a
 * stored rule written that way stays readable, but Okta's expression language
 * is a SpEL subset whose list literal is braced (`{a, b}`), and `[ ]` there only
 * reads an item by position. `danger`, with a fix that rewrites the two
 * brackets as braces, offered when the list has no hole (a hole has no braced
 * spelling), the rewrite parses, and the list is among the first
 * {@link MAX_BRACE_FIX_PROOFS} in the text.
 *
 * @param doc - The document.
 * @returns One finding per square-bracket list.
 */
export function lintSquareBrackets(doc: RuleDoc): Finding[] {
  if (!doc.parse.ok) return [];
  const findings: Finding[] = [];
  // Each fix is proved by a re-parse of the whole text; past this many lists the
  // finding still shows, but without a fix, so hostile text cannot make one lint
  // pass quadratic.
  let proofs = MAX_BRACE_FIX_PROOFS;
  walkNodes(doc.parse.ast, (node) => {
    if (node.type !== 'ArrayExpression' || isBraceList(node)) return;
    const [start, end] = node.span;
    const finding: Finding = { code: 'list-square-brackets', severity: 'danger', span: node.span };
    const holes = (node as SpannedExpression & { elements: readonly unknown[] }).elements.some(
      (element) => !element,
    );
    const patches: TextPatch[] = [
      { start, end: start + 1, text: '{' },
      { start: end - 1, end, text: '}' },
    ];
    const applied = holes || proofs-- <= 0 ? null : applyPatches(doc.source, patches);
    findings.push(
      applied?.ok && parseRuleSource(applied.text).ok
        ? { ...finding, fix: { code: 'use-braces', patches } }
        : finding,
    );
  });
  return findings;
}
