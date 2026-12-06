/**
 * @module shared/rules/builder/lint/index
 * @description The rule builder's lint engine. {@link lint} runs every lint family over a
 * document and its context and returns the findings: codes, spans, typed data and text-patch
 * fixes, never a sentence.
 *
 * @remarks
 * - A source that does not parse gets its parse finding. Families that need the parse emit
 *   nothing, while the checks that read only the envelope and the org's rules still run.
 * - Other families read the parse, or the typed expression tree projected from it on the
 *   `groupRule` surface (`./tree`). That tree types every node from the catalog, the schema
 *   and the literals.
 * - Each family emits nothing when the context field it needs is absent. The data-backed
 *   family (`population`) is silent until the preview holds users for this text.
 * - Applying a fix is `editDoc(doc, fix.patches)`.
 *
 * @see docs/rule-builder.md
 */

import type { RuleDoc } from '../document';
import { lintLiteralTypes, lintListEquality, lintUnknownAttributes } from './attributes';
import { lintArgCounts, lintArgTypes } from './calls';
import { lintEnvelope } from './envelope';
import { lintRefusedFunctions, lintUnevaluable } from './functions';
import { lintGroupNameReferences } from './groupRefs';
import { lintCompareTypes, lintOutsideSources } from './operands';
import { lintCascadeDownstream, lintCascadeUpstream, lintDuplicateCondition } from './orgRules';
import { lintCaseVariants, lintZeroMatches } from './population';
import { lintNotBoolean, lintParse, lintSquareBrackets } from './syntax';
import type { Finding, LintContext } from './types';

export type {
  Finding,
  FindingData,
  FindingOf,
  FixCode,
  GroupNameMatch,
  HeldPopulation,
  LintCode,
  LintContext,
  LintFix,
  LintSeverity,
  NonBooleanShape,
  PopulationScope,
} from './types';

/**
 * Lint a rule draft.
 *
 * Findings with a span come first, in source order; findings about the whole
 * rule (`span: null`) follow, in family order.
 *
 * @param doc - The draft's document.
 * @param ctx - What the draft is checked against; see {@link LintContext}.
 * @returns Every finding.
 */
export function lint(doc: RuleDoc, ctx: LintContext): Finding[] {
  const findings: Finding[] = [
    ...lintParse(doc),
    ...lintSquareBrackets(doc),
    ...lintNotBoolean(doc, ctx),
    ...lintRefusedFunctions(doc, ctx),
    ...lintArgCounts(doc, ctx),
    ...lintArgTypes(doc, ctx),
    ...lintOutsideSources(doc, ctx),
    ...lintUnevaluable(doc, ctx),
    ...lintUnknownAttributes(doc, ctx),
    ...lintListEquality(doc, ctx),
    ...lintLiteralTypes(doc, ctx),
    ...lintCompareTypes(doc, ctx),
    ...lintGroupNameReferences(doc, ctx),
    ...lintCaseVariants(doc, ctx),
    ...lintZeroMatches(doc, ctx),
    ...lintCascadeUpstream(doc, ctx),
    ...lintDuplicateCondition(doc, ctx),
    ...lintCascadeDownstream(ctx),
    ...lintEnvelope(ctx),
  ];
  const spanned = findings
    .flatMap((finding, order) => (finding.span ? [{ finding, order, start: finding.span[0] }] : []))
    .sort((a, b) => a.start - b.start || a.order - b.order)
    .map(({ finding }) => finding);
  return [...spanned, ...findings.filter((finding) => finding.span === null)];
}
