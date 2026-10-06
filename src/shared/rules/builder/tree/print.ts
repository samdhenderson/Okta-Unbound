/**
 * @module shared/rules/builder/tree/print
 * @description Canonical printing for the expression tree: any
 * {@link DraftNode} back to expression text, proved by parse-back.
 *
 * Text is the editor's source of truth, so a print is only as good as its
 * parse-back. Every print is therefore **proved before it is returned**: the
 * text is parsed with the evaluator's own parser, projected onto the same
 * surface, and matched against the draft (`matchesDraft`); unless they match
 * the print is refused `no-round-trip`. Shapes known not to print are refused
 * earlier with a specific code.
 *
 * The canonical form: symbolic operators (`&&`, `||`, `==`, `!=`, `<`, `+`, …),
 * `!` for negation, `", "` between arguments, a list in braces (`{"a", "b"}`,
 * Okta's list literal), a string in double quotes (single
 * when it holds a double quote), `source.path` where the path is an
 * identifier and `source["path"]` where it is not. Parentheses go only where
 * precedence needs them (`tree/precedence`). A `text` draft is written exactly
 * as given.
 *
 * Inputs are untrusted tenant values; nothing here logs them.
 */

import { SURFACES, type Surface, type SurfaceSpec } from '../../dialect/catalog';
import { printScalarLiteral, quoteLiteral, type LiteralRefusal } from '../../literal';
import { parseRuleSource } from '../../ruleParser';
import { createDoc } from '../document';
import { bindsOfDraft, matchesDraft, type DraftNode } from './draft';
import { COMPARISON_SYMBOL, CONCAT_SYMBOL, CONNECTIVE_TOKEN, fit, slotNeed } from './precedence';
import { projectTree } from './project';

/**
 * Why a draft has no canonical text. A non-sensitive constant, safe to branch on.
 *
 * - `both-quotes` — a string holds both `"` and `'`; Okta documents no spelling for it.
 * - `non-finite` — `NaN` or an infinity.
 * - `negative-zero` — `-0`, which would print `0` and read back as `+0`.
 * - `group-too-small` — a group of fewer than two children, which has no text
 *   of its own.
 * - `concat-too-small` — a concatenation of fewer than two parts, which has no
 *   text of its own.
 * - `bad-callee` — a callee that is not `name` or `Namespace.name`.
 * - `source-not-offered` — an attribute of a source the surface does not offer.
 * - `unknown-internal-property` — an internal property the surface does not declare.
 * - `text-unparseable` — a `text` draft that does not parse.
 * - `no-round-trip` — the printed text did not parse back to the draft.
 */
export type TreePrintRefusal =
  | LiteralRefusal
  | 'negative-zero'
  | 'group-too-small'
  | 'concat-too-small'
  | 'bad-callee'
  | 'source-not-offered'
  | 'unknown-internal-property'
  | 'text-unparseable'
  | 'no-round-trip';

/** Outcome of a print. Discriminated on `ok`. */
export type TreePrintResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: TreePrintRefusal };

type Refused = Extract<TreePrintResult, { ok: false }>;

const ok = (text: string): TreePrintResult => ({ ok: true, text });
const refuse = (reason: TreePrintRefusal): Refused => ({ ok: false, reason });

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * Draft kinds whose text an index can follow unparenthesised: `x[0]` must parse
 * as an index of all of `x`. A negation (`!x[0]`), a number (`1[0]`) or text of
 * unknown shape would not, so they are parenthesised.
 */
const INDEXABLE: ReadonlySet<DraftNode['kind']> = new Set(['attribute', 'list', 'call', 'index']);
const CALLEE = /^[A-Za-z_$][A-Za-z0-9_$]*(\.[A-Za-z_$][A-Za-z0-9_$]*)?$/;

/** A string literal. */
function printString(value: string): TreePrintResult {
  const quoted = quoteLiteral(value);
  return quoted.ok ? ok(quoted.text) : refuse(quoted.reason);
}

/** A scalar literal. */
function printLiteral(value: string | number | boolean | null): TreePrintResult {
  if (typeof value === 'string') return printString(value);
  if (Object.is(value, -0)) return refuse('negative-zero');
  const printed = printScalarLiteral(value);
  return printed.ok ? ok(printed.text) : refuse(printed.reason);
}

/** An attribute read on a surface. */
function printAttribute(
  draft: Extract<DraftNode, { kind: 'attribute' }>,
  spec: SurfaceSpec,
): TreePrintResult {
  if (!spec.sources.includes(draft.source)) return refuse('source-not-offered');
  if (draft.internal !== undefined) {
    const property = spec.internalProperties.find(
      (candidate) => candidate.source === draft.source && candidate.name === draft.internal,
    );
    if (!property) return refuse('unknown-internal-property');
    const name = printString(property.name);
    return name.ok ? ok(`${draft.source}.${property.accessor}(${name.text})`) : name;
  }
  if (IDENTIFIER.test(draft.path)) return ok(`${draft.source}.${draft.path}`);
  const key = printString(draft.path);
  return key.ok ? ok(`${draft.source}[${key.text}]`) : key;
}

/** The unproved text of a draft. */
function draftText(draft: DraftNode, spec: SurfaceSpec): TreePrintResult {
  /** Print the children, each fitted to its slot under this draft. */
  const children = (kids: readonly DraftNode[]): string[] | Refused => {
    const texts: string[] = [];
    for (let i = 0; i < kids.length; i++) {
      const printed = draftText(kids[i], spec);
      if (!printed.ok) return printed;
      texts.push(fit(printed.text, bindsOfDraft(kids[i]), slotNeed(draft, i)));
    }
    return texts;
  };
  switch (draft.kind) {
    case 'group': {
      if (draft.children.length < 2) return refuse('group-too-small');
      const texts = children(draft.children);
      return Array.isArray(texts)
        ? ok(texts.join(` ${CONNECTIVE_TOKEN[draft.connective]} `))
        : texts;
    }
    case 'not': {
      const texts = children([draft.operand]);
      return Array.isArray(texts) ? ok(`!${texts[0]}`) : texts;
    }
    case 'compare': {
      const texts = children([draft.left, draft.right]);
      if (!Array.isArray(texts)) return texts;
      return ok(`${texts[0]} ${COMPARISON_SYMBOL[draft.operator]} ${texts[1]}`);
    }
    case 'concat': {
      if (draft.parts.length < 2) return refuse('concat-too-small');
      const texts = children(draft.parts);
      return Array.isArray(texts) ? ok(texts.join(` ${CONCAT_SYMBOL} `)) : texts;
    }
    case 'call': {
      if (!CALLEE.test(draft.callee)) return refuse('bad-callee');
      const texts = children(draft.args);
      return Array.isArray(texts) ? ok(`${draft.callee}(${texts.join(', ')})`) : texts;
    }
    case 'list': {
      const texts = children(draft.items);
      // Braces: Okta's list literal (`{10, 20}`). Square brackets are not Okta list syntax.
      return Array.isArray(texts) ? ok(`{${texts.join(', ')}}`) : texts;
    }
    case 'index': {
      const target = draftText(draft.target, spec);
      if (!target.ok) return target;
      const position = draftText(draft.position, spec);
      if (!position.ok) return position;
      const head = INDEXABLE.has(draft.target.kind) ? target.text : `(${target.text})`;
      return ok(`${head}[${position.text}]`);
    }
    case 'elvis': {
      const texts = children([draft.value, draft.fallback]);
      return Array.isArray(texts) ? ok(`${texts[0]} ?: ${texts[1]}`) : texts;
    }
    case 'conditional': {
      const texts = children([draft.test, draft.consequent, draft.alternate]);
      return Array.isArray(texts) ? ok(`${texts[0]} ? ${texts[1]} : ${texts[2]}`) : texts;
    }
    case 'attribute':
      return printAttribute(draft, spec);
    case 'literal':
      return printLiteral(draft.value);
    case 'text':
      return parseRuleSource(draft.text).ok ? ok(draft.text.trim()) : refuse('text-unparseable');
  }
}

/**
 * Print a draft as canonical expression text, proved by parse-back.
 *
 * The text stands alone: a caller placing it in a slot fits it with
 * `fit(text, bindsOfDraft(draft), slotNeed(parent, index))`.
 *
 * @param draft - The node to print.
 * @param surface - The surface it is written for; it decides which sources
 *   and internal properties can be written.
 * @returns The text, which parses and projects back to a node matching
 *   `draft` — or why there is none.
 */
export function printNode(draft: DraftNode, surface: Surface): TreePrintResult {
  const printed = draftText(draft, SURFACES[surface]);
  if (!printed.ok) return printed;
  const tree = projectTree(createDoc(printed.text), surface);
  return matchesDraft(tree, printed.text, draft, surface) ? printed : refuse('no-round-trip');
}
