/**
 * @module shared/rules/builder/lint/operands
 * @description Lints about what a condition's operands are, read off the typed
 * tree: a comparison whose two sides have known, different types
 * (`compare-type-mismatch`), and a read from something that is not one of the
 * surface's sources (`source-outside-surface`).
 *
 * Types are the tree's inference; a side it leaves `unknown` (an untyped
 * attribute, `null`, a function whose result is `any`, an island) is never
 * reported.
 */

import { asIdentifier, asMemberExpression } from '../../clauseShape';
import type { ValueType } from '../../dialect/catalog';
import type { RuleDoc } from '../document';
import type { CompareNode } from '../tree/types';
import { lintListEquality, lintLiteralTypes } from './attributes';
import { lintTreeOf, parseNodesBySpan, spanKey, walkTree } from './tree';
import type { Finding, LintContext } from './types';
import { attributeComparisons } from './walk';

/**
 * The comparisons the attribute-versus-literal type lints already report
 * (`boolean-string-mismatch`, `number-string-mismatch`,
 * `list-attribute-equality`), by the span of the comparison. Those carry the
 * attribute's schema type and a fix, so they supersede the general finding on
 * the same comparison.
 */
function comparisonsReportedBySchemaLints(doc: RuleDoc, ctx: LintContext): Set<string> {
  const compareByLiteral = new Map<string, string>();
  for (const { literal, node } of attributeComparisons(doc)) {
    compareByLiteral.set(spanKey(literal.node.span), spanKey(node.span));
  }
  const reported = new Set<string>();
  for (const finding of [...lintLiteralTypes(doc, ctx), ...lintListEquality(doc, ctx)]) {
    if (!finding.span) continue;
    const key = spanKey(finding.span);
    reported.add(
      finding.code === 'list-attribute-equality' ? key : (compareByLiteral.get(key) ?? key),
    );
  }
  return reported;
}

/**
 * `compare-type-mismatch`: a comparison whose two sides — any value nodes, not
 * only an attribute and a literal — have known, different types: a string
 * against a number, a boolean against a string, a list against a number. A
 * comparison one of the schema lints already reports is left to it.
 *
 * @param doc - The document.
 * @param ctx - The lint context; `schema` types attribute sides.
 * @returns One finding per mismatched comparison, spanning the comparison.
 */
export function lintCompareTypes(doc: RuleDoc, ctx: LintContext = {}): Finding[] {
  if (!doc.parse.ok) return [];
  const compares: CompareNode[] = [];
  walkTree(lintTreeOf(doc, ctx), (node) => {
    if (node.kind === 'compare') compares.push(node);
  });
  if (compares.length === 0) return [];
  const reported = comparisonsReportedBySchemaLints(doc, ctx);
  const findings: Finding[] = [];
  for (const compare of compares) {
    const { left, right } = compare;
    if (left.type === 'unknown' || right.type === 'unknown' || left.type === right.type) continue;
    if (reported.has(spanKey(compare.inner))) continue;
    const types: { left: ValueType; right: ValueType } = { left: left.type, right: right.type };
    findings.push({
      code: 'compare-type-mismatch',
      severity: 'warning',
      span: compare.inner,
      data: { operator: compare.operator, ...types },
    });
  }
  return findings;
}

/**
 * `source-outside-surface`: a member read on an identifier that is not one of
 * the surface's sources — the tree's `outside-sources` island. A group-rule
 * condition reads `user` only: Okta does not resolve `app.*` or `session.*`
 * there (okta-api skill, `groups-and-rules.md`; `SURFACES.groupRule`).
 *
 * @param doc - The document.
 * @param ctx - The lint context; only `schema` is read, to share the projection.
 * @returns One finding per such read, naming the identifier read from.
 */
export function lintOutsideSources(doc: RuleDoc, ctx: LintContext = {}): Finding[] {
  if (!doc.parse.ok) return [];
  const parsed = parseNodesBySpan(doc.parse.ast);
  const findings: Finding[] = [];
  walkTree(lintTreeOf(doc, ctx), (node) => {
    if (node.kind !== 'island' || node.reason !== 'outside-sources') return;
    const located = parsed.get(spanKey(node.inner));
    const member = located ? asMemberExpression(located.node) : undefined;
    const source = member ? asIdentifier(member.object)?.name : undefined;
    if (source === undefined) return;
    findings.push({
      code: 'source-outside-surface',
      severity: 'danger',
      span: node.inner,
      data: { source },
    });
  });
  return findings;
}
