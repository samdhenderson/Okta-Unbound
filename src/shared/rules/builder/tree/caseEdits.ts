/**
 * @module shared/rules/builder/tree/caseEdits
 * @description "Ignore case" as a tree edit: whether a text test is in the case-folded shape,
 * and the edit that puts it there or takes it out.
 *
 * @remarks
 * - Two shapes fold: an equality of text with a string literal (`==`/`!=`, either side
 *   order), and a string test call whose first argument is the text and whose second is a
 *   string literal (`String.startsWith`, `String.stringContains`, `String.endsWith`).
 * - The folded shape wraps the text in `String.toLowerCase` and holds the literal in lower
 *   case: `String.toLowerCase(user.x) == "lowercase"`.
 * - Turning it on wraps the text and lowercases the literal. Turning it off unwraps the text
 *   and leaves it and the literal exactly as written. Either way a comparison is re-written
 *   text first.
 * - Turning it on re-prints an attribute read canonically, keeping a computed key
 *   (`user["x"]`) computed.
 * - The result is printed through the proved printer (`replaceNode`), so it reads back as the
 *   draft or is refused.
 */

import type { CatalogName } from '../../dialect/catalog';
import { quoteLiteral } from '../../literal';
import type { RuleDoc } from '../document';
import { keep, type DraftNode } from './draft';
import { isRefused, locate, refuse, type TreeEditContext, type TreeEditResult } from './editKit';
import { replaceNode } from './edits';
import type { LiteralNode, NodePath, TreeNode } from './types';

/** Whether a foldable text test ignores case now. */
export type IgnoreCaseState = 'on' | 'off';

/** A string literal. */
type StringLiteral = LiteralNode & { readonly value: string };

/** The string tests whose first argument is the text tested and second a search string. */
const FOLDABLE_TESTS = new Set<CatalogName>([
  'String.startsWith',
  'String.stringContains',
  'String.endsWith',
]);

/** A text test read as subject and string literal. */
interface CaseShape {
  /** The literal. **Untrusted.** */
  readonly literal: StringLiteral;
  /** The text tested: an attribute, a call, anything that yields text. */
  readonly subject: TreeNode;
  /** The subject's inner value when the subject is `String.toLowerCase(x)`. */
  readonly folded?: TreeNode;
  /** Rebuild the test from a subject and a literal. */
  readonly rebuild: (subject: DraftNode, literal: DraftNode) => DraftNode;
}

/** Subject kinds that can be case-folded: values, never a literal, list or island. */
const FOLDABLE_SUBJECT = new Set<TreeNode['kind']>(['attribute', 'call', 'concat', 'conditional']);

/** Whether a node can be the text a fold wraps. */
const foldableSubject = (node: TreeNode): boolean =>
  FOLDABLE_SUBJECT.has(node.kind) && (node.type === 'string' || node.type === 'unknown');

/** A string literal, or `undefined`. */
const stringLiteral = (node: TreeNode): StringLiteral | undefined =>
  node.kind === 'literal' && typeof node.value === 'string' ? (node as StringLiteral) : undefined;

/** `x` when a node is `String.toLowerCase(x)`. */
const foldedOf = (node: TreeNode): TreeNode | undefined =>
  node.kind === 'call' && node.name === 'String.toLowerCase' && node.args.length === 1
    ? node.args[0]
    : undefined;

/** A text test's subject and string literal, when it is one this edit folds. */
function caseShape(node: TreeNode): CaseShape | undefined {
  if (node.kind === 'compare') {
    const { operator } = node;
    if (operator !== 'eq' && operator !== 'ne') return undefined;
    for (const [subject, other] of [
      [node.left, node.right],
      [node.right, node.left],
    ] as const) {
      const literal = stringLiteral(other);
      if (!literal || !foldableSubject(subject)) continue;
      return {
        literal,
        subject,
        folded: foldedOf(subject),
        rebuild: (left, right) => ({ kind: 'compare', operator, left, right }),
      };
    }
    return undefined;
  }
  if (node.kind === 'call' && FOLDABLE_TESTS.has(node.name) && node.args.length === 2) {
    const [subject, search] = node.args;
    const literal = stringLiteral(search);
    if (!literal || !foldableSubject(subject)) return undefined;
    const { callee } = node;
    return {
      literal,
      subject,
      folded: foldedOf(subject),
      rebuild: (text, value) => ({ kind: 'call', callee, args: [text, value] }),
    };
  }
  return undefined;
}

/**
 * Whether a text test ignores case: `on` in the folded shape (the text
 * wrapped in `String.toLowerCase` and a literal already in lower case), `off`
 * for any other foldable test, and `undefined` when it cannot fold (a number,
 * a boolean, `<`, `null`, a test this edit does not know).
 *
 * @param node - A tree node.
 * @returns The state, or `undefined` when the toggle does not apply.
 */
export function ignoreCaseOf(node: TreeNode): IgnoreCaseState | undefined {
  const shape = caseShape(node);
  if (!shape) return undefined;
  const { folded, literal } = shape;
  return folded && literal.value === literal.value.toLowerCase() ? 'on' : 'off';
}

/**
 * The text a fold wraps, as a draft: an attribute read re-printed canonically
 * (a computed key kept computed and re-quoted), anything else as written.
 */
function subjectDraft(node: TreeNode, source: string): DraftNode {
  if (node.kind !== 'attribute') return keep(node, source);
  if (node.path === undefined) {
    return { kind: 'attribute', source: node.source, internal: node.internal };
  }
  if (!node.computed) return { kind: 'attribute', source: node.source, path: node.path };
  const key = quoteLiteral(node.path);
  return key.ok ? { kind: 'text', text: `${node.source}[${key.text}]` } : keep(node, source);
}

/**
 * Turn "ignore case" on or off for a text test. On wraps the text in
 * `String.toLowerCase` (text already wrapped is kept) and lowercases the
 * literal; off unwraps the text and keeps the literal as written. Asking for
 * the state the test is already in changes nothing.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The comparison or string test call.
 * @param on - Whether it should ignore case.
 * @returns One patch over the test, none, or a refusal.
 */
export function setIgnoreCase(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  on: boolean,
): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const shape = caseShape(loc.node);
  if (!shape) return refuse('not-case-foldable');
  if ((ignoreCaseOf(loc.node) === 'on') === on) return { ok: true, patches: [] };
  const { source } = doc;
  const { folded, literal, subject, rebuild } = shape;
  if (on) {
    const text: DraftNode = folded
      ? keep(subject, source)
      : { kind: 'call', callee: 'String.toLowerCase', args: [subjectDraft(subject, source)] };
    return replaceNode(
      doc,
      ctx,
      path,
      rebuild(text, { kind: 'literal', value: literal.value.toLowerCase() }),
    );
  }
  // Off is only reached from `on`, where the text is folded.
  if (!folded) return refuse('not-case-foldable');
  return replaceNode(doc, ctx, path, rebuild(keep(folded, source), keep(literal, source)));
}
