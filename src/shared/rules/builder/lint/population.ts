/**
 * @module shared/rules/builder/lint/population
 * @description The data-backed lints: findings computed from users the
 * builder's preview already holds ({@link LintContext.population}) — a string
 * `==` whose value is held in other cases, and a clause no held user
 * matches.
 *
 * **Nothing is read and nothing is guessed.** Without a population, or with one
 * read for other condition text, both lints are silent. Every count is exact over
 * the users held, and the finding names whose users those are
 * ({@link PopulationScope}). `zero-matches` is emitted only where the population
 * is complete for the clause's question; a partial one says nothing.
 *
 * Values are read by the evaluator itself (`evaluateRuleNode`), so an attribute
 * resolves here exactly as it does in the preview. Pure; logs nothing. Users and
 * their values are tenant PII.
 */

import type jsep from 'jsep';
import {
  evaluateParsedRule,
  evaluateRuleNode,
  RULE_NEGATION_OPERATORS,
} from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import { asBinaryExpression, asUnaryExpression, connectiveKindOf } from '../../clauseShape';
import type { SpannedExpression } from '../../ruleParser';
import type { RuleDoc } from '../document';
import { setIgnoreCase } from '../tree/caseEdits';
import { allNodes, nodeAt } from '../tree/navigate';
import type { NodePath, TreeNode } from '../tree/types';
import { LINT_SURFACE, lintTreeOf } from './tree';
import type {
  CaseVariant,
  Finding,
  FindingData,
  HeldPopulation,
  LintContext,
  LintFix,
  PopulationScope,
} from './types';
import { attributeComparisons, type AttributeComparison } from './walk';

/** The population, when it answers for this document's text. */
function populationFor(doc: RuleDoc, ctx: LintContext): HeldPopulation | null {
  const population = ctx.population;
  if (!population || !doc.parse.ok) return null;
  if (population.expression !== null && population.expression !== doc.source) return null;
  return population;
}

/** The held users with duplicates dropped, first occurrence kept (as `stepDown` counts). */
function distinctUsers(users: readonly OktaUser[]): OktaUser[] {
  const seen = new Set<string>();
  return users.filter((user) => {
    if (seen.has(user.id)) return false;
    seen.add(user.id);
    return true;
  });
}

/** Whose users a population's counts are over. */
function scopeOf(population: HeldPopulation, users: number): PopulationScope {
  if (population.source === 'candidates') return { kind: 'candidates', users };
  const { groupName } = population;
  return { kind: population.complete ? 'group' : 'group-partial', users, groupName };
}

/**
 * The deepest group a clause may sit in and still take the Aa fix; the root
 * group is depth 1.
 *
 * Carried over from the retired row model, which showed a clause only that
 * deep (a deeper and/or chain was an island with no fix); keeping the bound
 * keeps the fix offered on exactly the clauses it was offered on before.
 */
const MAX_FIX_GROUP_DEPTH = 2;

/**
 * Whether a node at a path is a clause the Aa fix rewrites: reached from the
 * root through groups alone, at most {@link MAX_FIX_GROUP_DEPTH} groups deep.
 */
function isFixableClause(root: TreeNode, path: NodePath): boolean {
  if (path.length === 0 || path.length > MAX_FIX_GROUP_DEPTH) return false;
  for (let depth = 0; depth < path.length; depth++) {
    if (nodeAt(root, path.slice(0, depth))?.kind !== 'group') return false;
  }
  return true;
}

/**
 * The Aa fix for a comparison — `String.toLowerCase(user.x) == "literal"`
 * written over the clause's extent — when the clause is one the fix rewrites
 * ({@link isFixableClause}). The patch is the tree's own "ignore case" edit
 * (`tree/caseEdits`), the one the visual editor's toggle makes: it prints only
 * through the proved printer, writes the attribute first, keeps a computed key
 * computed, and returns patches only when the patched text parses.
 */
function ignoreCaseFix(
  doc: RuleDoc,
  ctx: LintContext,
  node: AttributeComparison['node'],
): LintFix | undefined {
  const root = lintTreeOf(doc, ctx);
  const found = allNodes(root).find(
    ({ node: candidate }) =>
      candidate.kind === 'compare' &&
      candidate.inner[0] === node.span[0] &&
      candidate.inner[1] === node.span[1],
  );
  if (!found || !isFixableClause(root, found.path)) return undefined;
  const edit = setIgnoreCase(doc, { surface: LINT_SURFACE }, found.path, true);
  return edit.ok && edit.patches.length > 0
    ? { code: 'ignore-case', patches: edit.patches }
    : undefined;
}

/**
 * `case-variants`: a bare `user.x == "Literal"` (no case fold — a transformed
 * subject is not an attribute comparison) where held users hold a value equal to
 * the literal ignoring case but spelled differently. The finding carries the
 * exact count for the literal and for each other spelling. The fix is the Aa
 * edit: `String.toLowerCase(user.x) == "literal"`.
 *
 * @param doc - The document.
 * @param ctx - The lint context; needs `population`.
 * @returns One finding per such comparison.
 */
export function lintCaseVariants(doc: RuleDoc, ctx: LintContext): Finding[] {
  const population = populationFor(doc, ctx);
  if (!population) return [];
  const users = distinctUsers(population.users);
  const scope = scopeOf(population, users.length);
  const findings: Finding[] = [];
  for (const { attribute, operator, literal, subject, node } of attributeComparisons(doc)) {
    if (operator !== 'eq' || literal.kind !== 'string') continue;
    const folded = literal.value.toLowerCase();
    let exact = 0;
    const counts = new Map<string, number>();
    for (const user of users) {
      const read = evaluateRuleNode(subject as jsep.Expression, { user });
      if (!read.resolved || typeof read.value !== 'string') continue;
      if (read.value === literal.value) exact += 1;
      else if (read.value.toLowerCase() === folded) {
        counts.set(read.value, (counts.get(read.value) ?? 0) + 1);
      }
    }
    if (counts.size === 0) continue;
    const variants: CaseVariant[] = [...counts]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
    const finding: Finding = {
      code: 'case-variants',
      severity: 'warning',
      span: node.span,
      data: { attribute, literal: literal.value, exact, variants, scope },
    };
    const fix = ignoreCaseFix(doc, ctx, node);
    findings.push(fix ? { ...finding, fix } : finding);
  }
  return findings;
}

/** A clause, and whether every match of it is a match of the whole condition. */
interface PlacedClause {
  readonly clause: SpannedExpression;
  /** Reached from the root through `or` connectives alone, with no negation. */
  readonly impliesRoot: boolean;
}

/** The condition's clauses, as `clausesOf` finds them, each with its placement. */
function placedClauses(node: SpannedExpression, impliesRoot = true): PlacedClause[] {
  const binary = asBinaryExpression(node);
  const kind = connectiveKindOf(node);
  if (binary && kind) {
    const inner = impliesRoot && kind === 'or';
    return [
      ...placedClauses(binary.left as SpannedExpression, inner),
      ...placedClauses(binary.right as SpannedExpression, inner),
    ];
  }
  const unary = asUnaryExpression(node);
  if (unary && RULE_NEGATION_OPERATORS.has(unary.operator) && connectiveKindOf(unary.argument)) {
    return placedClauses(unary.argument as SpannedExpression, false);
  }
  return [{ clause: node, impliesRoot }];
}

/** Whether the evaluator decides `no-match` for every user — never `match`, never unevaluable. */
function matchesNobody(clause: SpannedExpression, users: readonly OktaUser[]): boolean {
  for (const user of users) {
    if (evaluateParsedRule(clause as jsep.Expression, { user }).outcome !== 'no-match')
      return false;
  }
  return true;
}

/**
 * `zero-matches`: a clause no held user matches.
 *
 * Emitted only from a population complete for the question:
 *
 * - a finished group walk holds every member of the group, so a clause it
 *   decides `no-match` for every one of them matches no member of that group;
 * - complete candidates are a superset of every user the whole condition can
 *   match, so they answer only for a clause each of whose matches is a match of
 *   the whole condition — one reached from the root through `or` alone.
 *
 * A capped, cancelled or partial population, a clause under an `and` on the
 * candidate path, and any clause the evaluator cannot decide for some user emit
 * nothing.
 *
 * @param doc - The document.
 * @param ctx - The lint context; needs `population`.
 * @returns One finding per clause that matches nobody.
 */
export function lintZeroMatches(doc: RuleDoc, ctx: LintContext): Finding[] {
  const population = populationFor(doc, ctx);
  if (!population || !population.complete || !doc.parse.ok) return [];
  const users = distinctUsers(population.users);
  const scope: FindingData['zero-matches']['scope'] =
    population.source === 'group-scope'
      ? { kind: 'group', users: users.length, groupName: population.groupName }
      : { kind: 'candidates', users: users.length };
  const findings: Finding[] = [];
  for (const { clause, impliesRoot } of placedClauses(doc.parse.ast)) {
    if (scope.kind === 'candidates' && !impliesRoot) continue;
    if (!matchesNobody(clause, users)) continue;
    findings.push({
      code: 'zero-matches',
      severity: 'warning',
      span: clause.span,
      data: { scope },
    });
  }
  return findings;
}
