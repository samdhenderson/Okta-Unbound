/**
 * @module shared/rules/builder/lint/functions
 * @description Lints about what a condition calls: a function the surface refuses outright (with
 * a fix that removes its clause), and a clause the panel's evaluator cannot answer.
 *
 * @remarks
 * - Refusal is read from the typed tree (`CallNode.refused`, which the tree takes from the
 *   surface's refusal table) and evaluability from the evaluator's own grammar gate, so neither
 *   can drift from its owner.
 * - A call inside text the tree keeps as an island is still a call Okta sees, so the parse
 *   beneath an island is checked against the same refusal table.
 * - The remove-clause fix uses a local operand removal over spans ({@link removeClausePatch})
 *   rather than a tree edit. It deletes the operand and the connective beside it.
 *
 * @see docs/rule-builder.md
 */

import { asCallExpression, calleeNameOf } from '../../clauseShape';
import { catalogNameOf, SURFACES, type CatalogName } from '../../dialect/catalog';
import type { RefusalReason } from '../../dialect/groupRule';
import { checkRuleNodeSupport } from '../../../ruleEvaluator';
import type { Span, SpannedExpression } from '../../ruleParser';
import type { RuleDoc } from '../document';
import type { TreeNode } from '../tree/types';
import { wrongArgCountCalls } from './calls';
import { LINT_SURFACE, lintTreeOf, parseNodesBySpan, spanKey, walkTree } from './tree';
import type { Finding, LintContext } from './types';
import { clausesOf, extentOf, removeClausePatch } from './walk';

/** One call to a refused function, with where it sits and why it is refused. */
interface RefusedCall {
  readonly node: SpannedExpression;
  readonly ancestors: readonly SpannedExpression[];
  readonly name: string;
  readonly reason: RefusalReason;
}

/** Why the lint surface refuses a callee, if it does. */
function surfaceRefusalOf(callee: string): RefusalReason | undefined {
  const name = catalogNameOf(callee);
  const refused: Readonly<Partial<Record<CatalogName, RefusalReason>>> =
    SURFACES[LINT_SURFACE].refused;
  return name === undefined ? undefined : refused[name];
}

/** Whether `inner` lies within `outer`. */
function within(inner: Span, outer: Span): boolean {
  return inner[0] >= outer[0] && inner[1] <= outer[1];
}

/**
 * Every call to a refused function: each call node the tree marks `refused`,
 * and each refused call in the parse beneath an island. In source order, an
 * outer call before the calls it holds.
 */
function refusedCalls(root: TreeNode, ast: SpannedExpression): RefusedCall[] {
  const parsed = parseNodesBySpan(ast);
  const found = new Map<string, RefusedCall>();
  const islands: Span[] = [];
  walkTree(root, (node) => {
    if (node.kind === 'island') islands.push(node.span);
    if (node.kind !== 'call' || node.refused === undefined) return;
    const key = spanKey(node.inner);
    const located = parsed.get(key);
    if (located) found.set(key, { ...located, name: node.callee, reason: node.refused });
  });
  if (islands.length > 0) {
    for (const [key, located] of parsed) {
      if (found.has(key)) continue;
      const call = asCallExpression(located.node);
      const name = call ? calleeNameOf(call) : undefined;
      const reason = name === undefined ? undefined : surfaceRefusalOf(name);
      if (name === undefined || reason === undefined) continue;
      if (islands.some((island) => within(located.node.span, island))) {
        found.set(key, { ...located, name, reason });
      }
    }
  }
  return [...found.values()].sort(
    (a, b) => a.node.span[0] - b.node.span[0] || b.node.span[1] - a.node.span[1],
  );
}

/**
 * `refused-function`: a call to a function the surface refuses (`Time.*`,
 * `Convert.*`, `Instant`, `DateTime`, `String.replaceFirst`, `Arrays.add`,
 * `Arrays.flatten`), with its refusal reason. This is the tree's
 * `CallNode.refused` (a call the surface does not allow), reported under its
 * established code rather than a second one. The fix removes the clause
 * holding the call; it is omitted when that clause is the whole condition, or
 * sits beneath a negation (see {@link removeClausePatch}). The finding stays
 * either way.
 *
 * @param doc - The document.
 * @param ctx - The lint context; only `schema` is read, to share the projection.
 * @returns One finding per refused call.
 */
export function lintRefusedFunctions(doc: RuleDoc, ctx: LintContext = {}): Finding[] {
  if (!doc.parse.ok) return [];
  return refusedCalls(lintTreeOf(doc, ctx), doc.parse.ast).map(
    ({ node, ancestors, name, reason }) => {
      const patch = removeClausePatch(node, ancestors);
      const finding: Finding = {
        code: 'refused-function',
        severity: 'danger',
        span: node.span,
        data: { function: name, reason },
      };
      return patch ? { ...finding, fix: { code: 'remove-clause', patches: [patch] } } : finding;
    },
  );
}

/**
 * `unevaluable-here`: a clause the panel's evaluator cannot answer, with the
 * evaluator's first reason code. Checked as if the user's complete group list
 * were supplied (the preview supplies it for membership calls), so an
 * `isMemberOf*` clause is reported only for a reason of its own. A clause that
 * holds a refused call is left to `refused-function`, and a clause whose first
 * reason is `fn-arity` and that holds an `arg-count` call is left to `arg-count`,
 * which names the call and the counts its signature accepts.
 *
 * @param doc - The document.
 * @param ctx - The lint context; only `schema` is read, to share the projection.
 * @returns One finding per unanswerable clause.
 */
export function lintUnevaluable(doc: RuleDoc, ctx: LintContext = {}): Finding[] {
  if (!doc.parse.ok) return [];
  const root = lintTreeOf(doc, ctx);
  const refused = refusedCalls(root, doc.parse.ast).map(({ node }) => extentOf(node));
  const miscounted = wrongArgCountCalls(root).map((call) => call.span);
  const findings: Finding[] = [];
  for (const clause of clausesOf(doc.parse.ast)) {
    const extent = extentOf(clause);
    if (refused.some((span) => within(span, extent))) continue;
    const support = checkRuleNodeSupport(clause, { hasGroupContext: true });
    if (support.supported) continue;
    if (support.reasonCode === 'fn-arity' && miscounted.some((span) => within(span, extent))) {
      continue;
    }
    findings.push({
      code: 'unevaluable-here',
      severity: 'info',
      span: clause.span,
      data: { reasonCode: support.reasonCode },
    });
  }
  return findings;
}
