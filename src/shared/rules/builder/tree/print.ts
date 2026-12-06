/**
 * @module shared/rules/builder/tree/print
 * @description Canonical printing for the expression tree: any {@link DraftNode} back to
 * expression text, proved by parse-back.
 *
 * @remarks
 * - Text is the editor's source of truth, so every print is proved before it is returned.
 *   The text is parsed with the evaluator's own parser, projected onto the same surface, and
 *   matched against the draft (`matchesDraft`). Unless they match, the print is refused
 *   `no-round-trip`. Shapes known not to print are refused earlier with a specific code.
 * - The canonical form uses symbolic operators (`&&`, `||`, `==`, `!=`, `<`, `+`, ...) and
 *   `!` for negation, with `", "` between arguments.
 * - A list prints in braces (`{"a", "b"}`, Okta's list literal). A string prints in double
 *   quotes (single when it holds a double quote). An attribute prints as `source.path`
 *   where the path is an identifier and `source["path"]` where it is not.
 * - Parentheses go only where precedence needs them (`tree/precedence`). A `text` draft is
 *   written exactly as given.
 * - Inputs are untrusted tenant values; nothing here logs them.
 *
 * @see docs/rule-expression.md
 */

import {
  catalogNameOf,
  SURFACES,
  type CatalogName,
  type Surface,
  type SurfaceSpec,
} from '../../dialect/catalog';
import { isOieContextSource, oieMethodOf, OIE_PROFILE_SEGMENT } from '../../dialect/oie';
import { printScalarLiteral, quoteLiteral, type LiteralRefusal } from '../../literal';
import { parseRuleSource } from '../../ruleParser';
import { createDoc } from '../document';
import { bindsOfDraft, matchesDraft, type DraftNode } from './draft';
import { COMPARISON_SYMBOL, CONCAT_SYMBOL, CONNECTIVE_TOKEN, fit, slotNeed } from './precedence';
import { projectTree } from './project';
import type { AttributeTypeLookup, CallCriterion } from './types';

/**
 * Why a draft has no canonical text. A non-sensitive constant, safe to branch on.
 *
 * - `both-quotes`: a string holds both `"` and `'`; Okta documents no spelling for it.
 * - `non-finite`: `NaN` or an infinity.
 * - `negative-zero`: `-0`, which would print `0` and read back as `+0`.
 * - `group-too-small`: a group of fewer than two children, which has no text of its own.
 * - `concat-too-small`: a concatenation of fewer than two parts, which has no text of its
 *   own.
 * - `bad-callee`: a callee that is not `name` or `Namespace.name`.
 * - `source-not-offered`: an attribute of a source the surface does not offer.
 * - `unknown-internal-property`: an internal property the surface does not declare.
 * - `text-unparseable`: a `text` draft that does not parse.
 * - `no-dialect-spelling`: the draft has no spelling in the surface's dialect.
 * - `no-round-trip`: the printed text did not parse back to the draft.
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
  | 'no-dialect-spelling'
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
    if (property.form === 'member') return ok(`${draft.source}.${property.name}`);
    const name = printString(property.name);
    return name.ok ? ok(`${draft.source}.${property.accessor}(${name.text})`) : name;
  }
  if (spec.dialect === 'oie') {
    // A context attribute is its dotted path; a user attribute is read through `profile`.
    if (isOieContextSource(draft.source)) return ok(`${draft.source}.${draft.path}`);
    const head = `${draft.source}.${OIE_PROFILE_SEGMENT}`;
    if (IDENTIFIER.test(draft.path)) return ok(`${head}.${draft.path}`);
    const profileKey = printString(draft.path);
    return profileKey.ok ? ok(`${head}[${profileKey.text}]`) : profileKey;
  }
  if (IDENTIFIER.test(draft.path)) return ok(`${draft.source}.${draft.path}`);
  const key = printString(draft.path);
  return key.ok ? ok(`${draft.source}[${key.text}]`) : key;
}

/** The `isMemberOf` criteria map for each membership meaning, given its printed values. */
const CRITERIA: Readonly<Partial<Record<CatalogName, (values: readonly string[]) => string>>> = {
  isMemberOfGroup: ([id]) => `{'group.id': ${id}}`,
  isMemberOfAnyGroup: (ids) => `{'group.id': {${ids.join(', ')}}}`,
  isMemberOfGroupName: ([name]) => `{'group.profile.name': ${name}, 'operator': 'EXACT'}`,
  isMemberOfAnyGroupName: (names) =>
    `{'group.profile.name': {${names.join(', ')}}, 'operator': 'EXACT'}`,
  isMemberOfGroupNameStartsWith: ([prefix]) => `{'group.profile.name': ${prefix}}`,
};

/** The arity each criteria meaning prints: exactly one value, or one or more. */
const SINGLE_VALUE: ReadonlySet<CatalogName> = new Set([
  'isMemberOfGroup',
  'isMemberOfGroupName',
  'isMemberOfGroupNameStartsWith',
]);

/**
 * `user.isMemberOf({…}, …)` or `user.getGroups({…}, …)` from its criteria as
 * written, each criterion's values its share of the printed arguments.
 */
function printCriteriaCall(
  name: 'isMemberOfCriteria' | 'getGroupsCriteria',
  criteria: readonly CallCriterion[] | undefined,
  printed: readonly string[],
  spec: SurfaceSpec,
): TreePrintResult {
  if (!spec.sources.includes('user')) return refuse('source-not-offered');
  if (!criteria || criteria.length === 0) return refuse('no-dialect-spelling');
  const total = criteria.reduce((sum, criterion) => sum + criterion.count, 0);
  if (total !== printed.length) return refuse('no-dialect-spelling');
  const maps: string[] = [];
  let at = 0;
  for (const criterion of criteria) {
    const values = printed.slice(at, at + criterion.count);
    at += criterion.count;
    if (values.length === 0 || (!criterion.list && values.length !== 1)) {
      return refuse('no-dialect-spelling');
    }
    const value = criterion.list ? `{${values.join(', ')}}` : values[0];
    const operator = criterion.operator ? `, 'operator': '${criterion.operator}'` : '';
    maps.push(`{'${criterion.key}': ${value}${operator}}`);
  }
  const method = name === 'isMemberOfCriteria' ? 'isMemberOf' : 'getGroups';
  return ok(`user.${method}(${maps.join(', ')})`);
}

/**
 * A call in Identity Engine EL's spelling: a membership as `user.isMemberOf({…})`,
 * anything else as a method on its first argument (`x.toLowerCase()`).
 */
function printOieCall(
  draft: Extract<DraftNode, { kind: 'call' }>,
  spec: SurfaceSpec,
): TreePrintResult {
  const name = catalogNameOf(draft.callee);
  if (name === undefined || name !== draft.callee) return refuse('bad-callee');
  const printed: string[] = [];
  for (const arg of draft.args) {
    const text = draftText(arg, spec);
    if (!text.ok) return text;
    printed.push(text.text);
  }
  if (name === 'isMemberOfCriteria' || name === 'getGroupsCriteria') {
    return printCriteriaCall(name, draft.criteria, printed, spec);
  }
  const criteria = CRITERIA[name];
  if (criteria) {
    if (!spec.sources.includes('user')) return refuse('source-not-offered');
    if (printed.length === 0 || (SINGLE_VALUE.has(name) && printed.length !== 1)) {
      return refuse('no-dialect-spelling');
    }
    return ok(`user.isMemberOf(${criteria(printed)})`);
  }
  const method = oieMethodOf(name);
  const [receiver] = draft.args;
  if (method === undefined || receiver === undefined) return refuse('no-dialect-spelling');
  // The receiver must be an atom: `(a + b).toLowerCase()`.
  const head = fit(printed[0], bindsOfDraft(receiver), Infinity);
  return ok(`${head}.${method}(${printed.slice(1).join(', ')})`);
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
      if (!Array.isArray(texts)) return texts;
      // Identity Engine: Okta documents no precedence, so every mix of `&&`
      // and `||` is parenthesised, even where SpEL's precedence would not need it.
      const parts =
        spec.dialect === 'oie'
          ? texts.map((text, i) =>
              draft.children[i].kind === 'group' && !text.startsWith('(') ? `(${text})` : text,
            )
          : texts;
      return ok(parts.join(` ${CONNECTIVE_TOKEN[draft.connective]} `));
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
      if (spec.dialect === 'oie') return printOieCall(draft, spec);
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
 *   and internal properties can be written, and the dialect's spelling.
 * @param schema - Attribute types, for the parse-back: an Identity Engine
 *   `contains` re-reads by its receiver's type.
 * @returns The text, which parses and projects back to a node matching
 *   `draft`, or why there is none.
 */
export function printNode(
  draft: DraftNode,
  surface: Surface,
  schema?: AttributeTypeLookup,
): TreePrintResult {
  const printed = draftText(draft, SURFACES[surface]);
  if (!printed.ok) return printed;
  const tree = projectTree(createDoc(printed.text), surface, schema);
  return matchesDraft(tree, printed.text, draft, surface) ? printed : refuse('no-round-trip');
}
