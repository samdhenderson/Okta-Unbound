/**
 * @module shared/rules/explainExpression
 * @description Clause-level explanation of an Okta group-rule condition against a
 * user — "why isn't this person in that group?" answered per clause instead of
 * with a bare "no match".
 *
 * For `user.department == "Engineering" && user.title != "Intern"` this produces
 * one row per clause: department **pass** (resolved `"Engineering"`) and title
 * **fail** (resolved `"Intern"`), plus a summary the UI can render as
 * _"3 of 4 clauses evaluated, 1 needs group context"_.
 *
 * A clause is `fail` **only** when the evaluator resolved it to boolean `false`;
 * anything it could not resolve is `not-evaluated` with a
 * {@link RuleUnevaluableReason}. Nothing is short-circuited — `ruleEvaluator`'s
 * Kleene `evaluateAnd`/`evaluateOr` are eager, so `not-evaluated` always means
 * "could not resolve", never "did not need to". The whole-expression verdict in
 * {@link RuleExplanationSummary.result} stays authoritative: with `||`, a single
 * failing clause does not mean "no match".
 *
 * This module imports `jsep` **for types only** — it cannot parse. It reuses
 * `ruleEvaluator`'s memoised parse ({@link parseRuleExpression}) and its
 * allow-list walks ({@link checkRuleNodeSupport}, {@link evaluateRuleNode}), so
 * the explanation can never disagree with the evaluation the rest of the app
 * acts on.
 *
 * {@link RuleExplanation.tree} is the only shape this module hands out, and the
 * tree, the clause verdicts and the summary counts all come from one memoised
 * walk. The summary counts the condition's **top-level requirements** (conjuncts
 * of the root, a disjunction counted as one). A recognisable leaf also carries a
 * {@link LeafPredicate} — what the clause asks, as data — recognised syntactically
 * and exact or absent, never approximate. The syntactic recognisers themselves
 * (the predicate, the unparser, connective flattening, `user.*` reads) live in
 * `shared/rules/clauseShape`; this module adds evaluation against a user.
 *
 * `expressionText`, `resolvedValue` and every attribute value are untrusted
 * tenant data or PII: render through React's escaping, never log them (this
 * module logs nothing), and run every exported cell through `csvUtils.escapeCSV`.
 *
 * @see {@link explainRuleExpression}
 */

import type jsep from 'jsep';
import {
  RULE_CONJUNCTIVE_OPERATORS,
  checkRuleNodeSupport,
  evaluateParsedRule,
  evaluateRuleNode,
  parseRuleExpression,
  type RuleExprValue,
  type RuleGroupContext,
  type RuleGroupContextEntry,
  type RuleMatchResult,
  type RuleNodeEvaluation,
  type RuleUnevaluableReason,
} from '../ruleEvaluator';
import { compileSafeRegex, matchCompiled } from './safeRegex';
import {
  GROUP_MATCH_BY_FUNCTION,
  asBinaryExpression,
  asCallExpression,
  asIdentifier,
  asLiteral,
  asMemberExpression,
  asUnaryExpression,
  attributeNameOf,
  attributePathOf,
  childExpressions,
  collectConnectiveOperands,
  connectiveKindOf,
  leafPredicateOf,
  stringifyNode,
  type ClauseConnectiveKind,
  type ClauseGroupMatch,
  type LeafPredicate,
} from './clauseShape';
import type { OktaUser } from '../types';

/**
 * Default cap on the number of clause rows returned. Conditions are untrusted
 * input capped at 4096 characters, which leaves room for hundreds of `&&`-joined
 * clauses, so the walk is bounded.
 */
export const DEFAULT_MAX_CLAUSES = 64;

/** Outcome of a single clause. `fail` means "resolved to false", nothing else. */
export type ClauseStatus = 'pass' | 'fail' | 'not-evaluated';

/**
 * Which way round an `isMemberOf*` clause asks its question: `member` is the bare
 * call, `non-member` the negated form (`!isMemberOfAnyGroup(…)`).
 *
 * It inverts which references are the problem — a failing `member` clause is
 * blamed on the groups the user is missing, a failing `non-member` clause on the
 * one they have.
 */
export type ClauseGroupRequirement = 'member' | 'non-member';

/**
 * One group an `isMemberOf*` clause asks about, and whether the user is in it.
 * Read off the AST rather than re-parsed from `expressionText`, so a name
 * containing a bracket or a comma cannot be mis-recovered.
 */
export interface ClauseGroupReference {
  /** Which field of the user's groups this argument is matched against. */
  readonly match: ClauseGroupMatch;
  /** The rule's literal — a group id, a full name, or a prefix/substring. **Untrusted.** */
  readonly value: string;
  /** Whether any of the user's groups satisfies this argument. */
  readonly satisfied: boolean;
  /**
   * The name of the user's group that satisfied it, when one did. Absent for an
   * unsatisfied reference — there is no group to name — and for a clause
   * explained without a group list. **Untrusted.**
   */
  readonly matchedGroupName?: string;
}

/**
 * One profile attribute a clause read, with what it held for this user. Collected
 * off the AST, so the path is exactly what the rule dereferenced — a quoted
 * `"user.department"` naming a group is not a read.
 */
export interface AttributeRead {
  /**
   * The display path, normalised: `user.department` for the dotted form,
   * `user["cost center"]` (always double-quoted) for a string-literal computed
   * key. Deduplicated on this, so `user['x']` and `user["x"]` are one read.
   * **Untrusted:** an attribute name is tenant-authored — render escaped.
   */
  readonly path: string;
  /**
   * What the attribute held. `null` when this user's profile does not carry it —
   * absence is how Okta reports "no value" (ADR-0004), and the evidence line
   * renders it `not set`. **PII:** render escaped, never log, escape for CSV.
   */
  readonly value: RuleExprValue;
}

/**
 * A leaf of {@link RuleExplanation.tree}: one indivisible clause of a rule
 * condition, explained against one user. A disjunction is a
 * {@link ConnectiveNode}, so the parts of an `||` are reached by descending into
 * `children`.
 */
export interface LeafClauseNode {
  /** Discriminant of {@link ClauseTreeNode}. */
  readonly node: 'leaf';
  /**
   * The clause, reconstructed from the AST — equivalent to, not byte-identical
   * with, the tenant's text. **Untrusted:** render escaped, never log.
   */
  readonly expressionText: string;
  /**
   * The value that drove the outcome: the clause's left-most non-literal operand,
   * resolved against the user's profile. `undefined` when no operand resolved;
   * `null` when the attribute resolved to Okta's null — the two are distinct.
   * **PII:** render escaped, never log, escape for CSV.
   */
  readonly resolvedValue: RuleExprValue | undefined;
  /** Whether the clause passed, failed, or could not be resolved. */
  readonly status: ClauseStatus;
  /** Present exactly when `status` is `not-evaluated`: why the evaluator gave up. */
  readonly reasonCode?: RuleUnevaluableReason;
  /**
   * Present only for an `isMemberOf*` clause explained **with** a group list: the
   * groups it asks about, and whether the user is in each. Absent without a list,
   * since `satisfied` would then read as a definite `false`.
   *
   * Read {@link groupRequirement} before acting on these: under `non-member` it is
   * the **satisfied** entries that explain a failure.
   */
  readonly groupReferences?: readonly ClauseGroupReference[];
  /**
   * Which way round the clause asks — present exactly when
   * {@link groupReferences} is. Carried on the clause because every argument of
   * one call shares it.
   */
  readonly groupRequirement?: ClauseGroupRequirement;
  /**
   * Every `user.*` attribute read anywhere under this leaf, in source order and
   * deduplicated by {@link AttributeRead.path}. A read that could not be resolved
   * for a reason other than absence is omitted rather than recorded as absent.
   */
  readonly reads: readonly AttributeRead[];
  /**
   * What this clause asks, structurally — present only for the shapes
   * {@link LeafPredicate} recognises. Absent means "describe this clause by its
   * text", never "this clause is simple"; a group-membership clause never carries
   * one, and is described from {@link groupRequirement} and
   * {@link groupReferences}.
   */
  readonly predicate?: LeafPredicate;
}

/**
 * **Which** bound dropped something under a {@link ConnectiveNode}.
 *
 * - `depth` — a child group nested past {@link MAX_TREE_DEPTH} was folded into a
 *   single leaf, which keeps the sub-expression's text and verdict; only the
 *   structure below it is gone.
 * - `clause-cap` — sibling clauses past the `maxClauses` budget were dropped
 *   outright and are not on screen at all.
 *
 * A node that suffered both reports `clause-cap`, the larger loss.
 */
export type ClauseTruncation = 'depth' | 'clause-cap';

/**
 * An interior node of {@link RuleExplanation.tree}: an `&&` or `||` group.
 *
 * Adjacent connectives of the same kind flatten into one n-ary node, so
 * `a && b && c` is a single AND over three children rather than a chain.
 */
export interface ConnectiveNode {
  /** Discriminant of {@link ClauseTreeNode}. */
  readonly node: 'connective';
  /** Which connective joins the children. */
  readonly kind: ClauseConnectiveKind;
  /** The operands, in source order. Never empty. */
  readonly children: readonly ClauseTreeNode[];
  /**
   * This group's own outcome, from the same two gates every other verdict here
   * passes: `ruleEvaluator`'s grammar allow-list over the whole sub-expression,
   * then its eager three-valued walk.
   *
   * Taken from the evaluator rather than derived from {@link children}, so it
   * cannot disagree with {@link RuleExplanationSummary.result} — the grammar gate
   * rejects a whole sub-expression for one unsupported fragment, and a child that
   * resolved to a non-boolean is `not-evaluated` here while the evaluator still
   * reads its truthiness.
   */
  readonly verdict: ClauseStatus;
  /**
   * Which children carry a `pass`/`fail` verdict — indices into {@link children}:
   * the passing children of a passing OR, the failing children of a failing AND.
   * Empty for a failing OR and a passing AND (every child carries those), for a
   * `not-evaluated` verdict, and for a pass/fail verdict the evaluator reached
   * without any child resolving to a boolean — never assume it is non-empty.
   */
  readonly decidedByChildIndices: readonly number[];
  /** How many children are themselves `not-evaluated`. */
  readonly undecidedChildCount: number;
  /** Nesting depth, `0` at the root. Bounded by {@link MAX_TREE_DEPTH}. */
  readonly depth: number;
  /**
   * Present exactly when something under this node was dropped — see
   * {@link ClauseTruncation}. Set on the nearest surviving ancestor, and always
   * accompanied by {@link RuleExplanationSummary.truncated}.
   */
  readonly truncation?: ClauseTruncation;
}

/** One node of {@link RuleExplanation.tree}: a connective group, or a clause. */
export type ClauseTreeNode = ConnectiveNode | LeafClauseNode;

/**
 * Every leaf clause under `node`, in source order (depth-first, left to right).
 * A leaf passed as the root is itself the one result.
 *
 * The one walker for {@link ClauseTreeNode}: callers keep their own leaf filter
 * and pass `descend` only when a whole subtree should be skipped.
 *
 * @param node - The subtree to walk.
 * @param descend - Gates whether a connective's children are visited **at all**:
 *   when it returns `false` the connective contributes nothing, and no leaf
 *   beneath it is visited. Not a filter applied after the walk. Omitted, every
 *   connective is descended into.
 * @returns The leaves reached, in source order.
 */
export function leavesOf(
  node: ClauseTreeNode,
  descend?: (connective: ConnectiveNode) => boolean,
): readonly LeafClauseNode[] {
  if (node.node === 'leaf') return [node];
  if (descend !== undefined && !descend(node)) return [];
  return node.children.flatMap((child) => leavesOf(child, descend));
}

/**
 * How deeply {@link RuleExplanation.tree} nests connectives before it stops. Past
 * this depth the whole sub-expression becomes one leaf whose status is that
 * sub-expression evaluated whole — structure is lost, never a verdict — and the
 * nearest surviving ancestor carries `truncation`.
 */
export const MAX_TREE_DEPTH = 8;

/**
 * Per-rule counts the UI renders above the ledger, over the condition's
 * **top-level requirements**: the conjuncts of the root, with a disjunction
 * counted as one requirement whatever its width. Counting an `||` group's
 * alternatives individually would state that every one of them has to hold.
 */
export interface RuleExplanationSummary {
  /** Top-level requirements counted. `0` when the expression never parsed. */
  readonly totalClauses: number;
  /** Rows with a real verdict (`pass` + `fail`) — the "3 of 4 clauses evaluated". */
  readonly evaluatedClauses: number;
  /** Rows that resolved to `true`. */
  readonly passedClauses: number;
  /** Rows that resolved to `false`. */
  readonly failedClauses: number;
  /** Rows the evaluator could not resolve. Never counted as failures. */
  readonly notEvaluatedClauses: number;
  /**
   * Rows blocked specifically on `isMemberOf*` for want of a group list. Always
   * `0` once {@link ExplainRuleOptions.groups} is supplied. Does **not** count a
   * clause the safe regex engine declined (`regex-unsupported-syntax`,
   * `regex-too-complex`), which no group list would fix.
   */
  readonly needsGroupContext: number;
  /**
   * The whole-expression verdict, from the same engine every other consumer uses.
   * Three-valued, and not derivable by counting the rows above — an `||` can match
   * with most of its clauses failing.
   */
  readonly result: RuleMatchResult;
  /**
   * Whether anything was dropped: clause rows past the `maxClauses` cap, or a
   * sub-expression collapsed by {@link MAX_TREE_DEPTH}. {@link result} is always
   * computed over the whole expression.
   */
  readonly truncated: boolean;
}

/** A rule condition explained against one user: the clause tree plus its summary. */
export interface RuleExplanation {
  /**
   * The explanation itself — connective groups nested as written, one
   * {@link LeafClauseNode} per indivisible clause. The root of a rule with no
   * top-level connective is a leaf; so is `!(a && b)`, whose parts would invert if
   * reported separately. An expression that never parsed roots at a leaf with
   * empty text carrying the reason code — there is always a root to render.
   */
  readonly tree: ClauseTreeNode;
  /** Per-rule counts and the authoritative whole-expression verdict. */
  readonly summary: RuleExplanationSummary;
}

/** Options for {@link explainRuleExpression}. */
export interface ExplainRuleOptions {
  /** Cap on clause rows. Defaults to {@link DEFAULT_MAX_CLAUSES}; values below 1 are ignored. */
  readonly maxClauses?: number;
  /**
   * The user's **complete** group list, which turns every `isMemberOf*` clause
   * from `not-evaluated` / `group-membership-fn` into a real `pass` or `fail`.
   * Omit it rather than passing a partial list: a subset would report groups the
   * user *is* in as clauses they failed.
   *
   * `isMemberOfGroupNameRegex` is answered from the same list, via the
   * linear-time matcher (ADR-0002). It stays unevaluated only when that engine
   * declines the pattern (`regex-unsupported-syntax`, `regex-too-complex`).
   */
  readonly groups?: RuleGroupContext;
}

/**
 * A clause's own facts, without the {@link AttributeRead}s a leaf also carries —
 * the memoised unit, so a summary count and a tree node can never be two
 * different evaluations of the same clause.
 */
type ClauseCore = Omit<LeafClauseNode, 'node' | 'reads'>;

/**
 * Everything one call to {@link explainRuleExpression} carries, including the
 * memos that make the tree and the summary one walk.
 *
 * The caches are per call, never module-level: `parseRuleExpression` memoises the
 * AST, so the same node objects come back for a later call against a different
 * user, and a cache outliving the call would answer about that user.
 */
interface ExplainContext {
  readonly user: OktaUser;
  readonly groups: RuleGroupContext | undefined;
  /** Node → its explained facts. Keyed by node identity, so every reader shares it. */
  readonly clauseCache: WeakMap<jsep.Expression, ClauseCore>;
  /** Node → its value against the user alone, shared by `resolvedValue` and by the reads. */
  readonly valueCache: WeakMap<jsep.Expression, RuleNodeEvaluation>;
}

/**
 * One node's value against the user's profile, evaluated at most once per call.
 * Without the group context: this feeds {@link LeafClauseNode.resolvedValue} and
 * {@link AttributeRead.value}, both profile reads. The clause verdict is a
 * separate, group-aware evaluation.
 */
function evaluateNodeValue(node: jsep.Expression, ctx: ExplainContext): RuleNodeEvaluation {
  const cached = ctx.valueCache.get(node);
  if (cached) return cached;
  const evaluation = evaluateRuleNode(node, { user: ctx.user });
  ctx.valueCache.set(node, evaluation);
  return evaluation;
}

/** Mutable accumulator for {@link collectClauseNodes}. */
interface ClauseCollection {
  readonly nodes: jsep.Expression[];
  truncated: boolean;
}

/**
 * Split a condition into its **top-level requirements** by descending through
 * **conjunctions only** — the unit {@link RuleExplanationSummary} counts in.
 *
 * `a && (b || c)` yields two clauses, `a` and `b || c`; `!(a && b)` yields one,
 * because the negation applies to the combination. Descending through `||` would
 * list alternatives as siblings of a conjunct, which states that all of them must
 * hold and inflates every count by the width of each OR group — so the counts stop
 * here even though the tree nests those alternatives underneath.
 */
function collectClauseNodes(
  node: jsep.Expression,
  collection: ClauseCollection,
  limit: number,
): void {
  const binary = asBinaryExpression(node);
  if (binary && RULE_CONJUNCTIVE_OPERATORS.has(binary.operator)) {
    collectClauseNodes(binary.left, collection, limit);
    collectClauseNodes(binary.right, collection, limit);
    return;
  }
  if (collection.nodes.length >= limit) {
    collection.truncated = true;
    return;
  }
  collection.nodes.push(node);
}

/**
 * The sub-expressions a clause compares, in source order — the candidates for
 * {@link LeafClauseNode.resolvedValue}. A bare `user.active` is its own candidate;
 * a negation looks through itself, so `!(user.department == "Sales")` still offers
 * the department.
 */
function operandsOf(node: jsep.Expression): readonly jsep.Expression[] {
  const binary = asBinaryExpression(node);
  if (binary) return [binary.left, binary.right];

  const unary = asUnaryExpression(node);
  if (unary) return operandsOf(unary.argument);

  const call = asCallExpression(node);
  if (call) return call.arguments;

  return [node];
}

/**
 * Resolve the value that drove a clause: its left-most non-literal operand.
 * Literals are skipped — the useful half of `user.department == "Engineering"` is
 * what the profile held. Computed even for clauses the grammar gate rejects.
 */
function resolveClauseValue(node: jsep.Expression, ctx: ExplainContext): RuleExprValue | undefined {
  for (const operand of operandsOf(node)) {
    if (asLiteral(operand)) continue;
    const evaluation = evaluateNodeValue(operand, ctx);
    if (evaluation.resolved) return evaluation.value;
  }
  return undefined;
}

/**
 * Which of the user's groups satisfies one reference — or the fact that the
 * question could not be answered. Only the regex form can decline, and a declined
 * pattern is not a "no group matched".
 */
type ReferenceResolution =
  | { readonly kind: 'resolved'; readonly matched?: RuleGroupContextEntry }
  | { readonly kind: 'declined' };

/** Which of the user's groups satisfies one reference, if any. */
function findMatchingGroup(
  match: ClauseGroupMatch,
  value: string,
  groups: RuleGroupContext,
): ReferenceResolution {
  if (match === 'nameRegex') return findMatchingGroupByRegex(value, groups);
  const matched = groups.find((group) => {
    switch (match) {
      case 'id':
        return group.id === value;
      case 'name':
        return group.name === value;
      case 'nameStartsWith':
        return group.name.startsWith(value);
      case 'nameContains':
        return group.name.includes(value);
    }
  });
  return { kind: 'resolved', ...(matched ? { matched } : {}) };
}

/**
 * The regex form, compiled once and matched against each name in full. A name that
 * matches answers the question whatever the rest of the list did, but an unmatched
 * pass in which some name could not be read is a decline, not a `false`.
 */
function findMatchingGroupByRegex(pattern: string, groups: RuleGroupContext): ReferenceResolution {
  const program = compileSafeRegex(pattern);
  if (program.kind === 'declined') return { kind: 'declined' };
  let declined = false;
  for (const group of groups) {
    const result = matchCompiled(program, group.name);
    if (result.kind === 'declined') {
      declined = true;
      continue;
    }
    if (result.matched) return { kind: 'resolved', matched: group };
  }
  return declined ? { kind: 'declined' } : { kind: 'resolved' };
}

/** What one group-membership clause asks about, and which way round. */
interface GroupClauseFacts {
  readonly requirement: ClauseGroupRequirement;
  readonly references: readonly ClauseGroupReference[];
}

/**
 * The groups an `isMemberOf*` clause asks about and its polarity, read off the
 * AST — or `undefined` when the clause is not one of those calls.
 *
 * A negation is looked through: `!isMemberOfAnyGroup(a, b)` names the same groups
 * as the bare call, and only the meaning of a match flips. Only `!` is unwrapped,
 * and only one level, so `!!isMemberOfGroup(x)` is declined.
 *
 * Returns `undefined` rather than a partial list for any argument that is not a
 * string literal: naming the wrong group is worse than naming none.
 */
function groupClauseFactsOf(
  node: jsep.Expression,
  groups: RuleGroupContext | undefined,
): GroupClauseFacts | undefined {
  // Without a group list there is no `satisfied` to report — only "not known to
  // be satisfied", which reads identically and is not the same fact.
  if (!groups) return undefined;

  const unary = asUnaryExpression(node);
  const negated = unary?.operator === '!';
  const call = asCallExpression(negated && unary ? unary.argument : node);
  if (!call) return undefined;
  const match = GROUP_MATCH_BY_FUNCTION.get(asIdentifier(call.callee)?.name ?? '');
  if (!match) return undefined;

  const references: ClauseGroupReference[] = [];
  for (const argument of call.arguments) {
    const value = asLiteral(argument)?.value;
    if (typeof value !== 'string') return undefined;
    const resolution = findMatchingGroup(match, value, groups);
    // A reference whose `satisfied` is not known is dropped along with the whole
    // clause: `false` there would read as a definite "they are not in one of these".
    if (resolution.kind === 'declined') return undefined;
    const { matched } = resolution;
    references.push({
      match,
      value,
      satisfied: matched !== undefined,
      ...(matched ? { matchedGroupName: matched.name } : {}),
    });
  }
  if (references.length === 0) return undefined;
  return { requirement: negated ? 'non-member' : 'member', references };
}

/**
 * Explain one clause: grammar gate first, then evaluation, then the
 * "is it actually a condition?" gate. The gates stay independent — a clause can be
 * entirely allow-listed and still not be a condition (`user.department`), and
 * collapsing them would turn those into `fail`.
 */
function clauseCore(node: jsep.Expression, ctx: ExplainContext): ClauseCore {
  const cached = ctx.clauseCache.get(node);
  if (cached) return cached;
  const core = computeClauseCore(node, ctx);
  ctx.clauseCache.set(node, core);
  return core;
}

/** {@link clauseCore} on a cache miss. Never called twice for the same node. */
function computeClauseCore(node: jsep.Expression, ctx: ExplainContext): ClauseCore {
  const { groups } = ctx;
  // Attached to every outcome, including unevaluated ones: naming the groups a
  // clause asks about is useful even when we could not answer it.
  const groupFacts = groupClauseFactsOf(node, groups);
  // Syntactic, and independent of both gates below: the description says only
  // what the rule asks, never what the answer was.
  const predicate = leafPredicateOf(node);
  const base = {
    expressionText: stringifyNode(node),
    resolvedValue: resolveClauseValue(node, ctx),
    ...(predicate ? { predicate } : {}),
    ...(groupFacts
      ? { groupReferences: groupFacts.references, groupRequirement: groupFacts.requirement }
      : {}),
  };

  const support = checkRuleNodeSupport(node, { hasGroupContext: groups !== undefined });
  if (!support.supported) {
    return { ...base, status: 'not-evaluated', reasonCode: support.reasonCode };
  }

  const evaluation = evaluateRuleNode(node, { user: ctx.user, groups });
  if (!evaluation.resolved) {
    return { ...base, status: 'not-evaluated', reasonCode: evaluation.reasonCode };
  }
  if (typeof evaluation.value !== 'boolean') {
    return { ...base, status: 'not-evaluated', reasonCode: 'not-a-boolean' };
  }

  return { ...base, status: evaluation.value ? 'pass' : 'fail' };
}

/**
 * Every `user.*` attribute name an expression reads, derived from its AST.
 *
 * Exact and load-bearing, which is why it walks the parsed tree rather than
 * reusing the regex scans behind `ruleUtils.extractUserAttributes` or
 * `RuleEffect.touchedAttributes` — those are display aids allowed to miss.
 *
 * A computed key that is not a string literal (`user[x]`) names no attribute this
 * module can enumerate, so it reports `undefined` rather than an incomplete set.
 *
 * @param expression - The rule condition. **Untrusted** tenant text.
 * @returns The names read, or `undefined` when the expression could not be parsed
 *   or contains a read whose name is not statically knowable.
 */
export function userAttributeNamesRead(expression: string): ReadonlySet<string> | undefined {
  const parsed = parseRuleExpression(expression);
  if (!parsed.ok) return undefined;

  const names = new Set<string>();
  let enumerable = true;

  const visit = (node: jsep.Expression): void => {
    const member = asMemberExpression(node);
    if (member && asIdentifier(member.object)?.name === 'user') {
      const name = attributeNameOf(node);
      if (name === undefined) {
        // `user[someExpression]` — a read whose target depends on a value. Its
        // operands are still walked, but the set is no longer complete.
        enumerable = false;
      } else {
        names.add(name);
        return;
      }
    }
    for (const child of childExpressions(node)) visit(child);
  };

  visit(parsed.ast);
  return enumerable ? names : undefined;
}

/**
 * Every `user.*` attribute read under one node, in source order, deduplicated by
 * path. An attribute the profile does not carry records `null`, which is what Okta
 * means by absence (ADR-0004). A read that failed to resolve for any other reason
 * is omitted rather than recorded as absent.
 */
function collectAttributeReads(
  node: jsep.Expression,
  ctx: ExplainContext,
): readonly AttributeRead[] {
  const reads: AttributeRead[] = [];
  const seen = new Set<string>();

  const visit = (current: jsep.Expression): void => {
    const path = attributePathOf(current);
    if (path !== undefined) {
      // The object and the key are parts of the path, not reads of their own.
      if (seen.has(path)) return;
      const evaluation = evaluateNodeValue(current, ctx);
      // An absent attribute resolves to `null` rather than declining; only a
      // genuinely unreadable read records nothing.
      if (evaluation.resolved) {
        seen.add(path);
        reads.push({ path, value: evaluation.value });
      }
      return;
    }
    for (const child of childExpressions(current)) visit(child);
  };

  visit(node);
  return reads;
}

/** A node's own outcome, whichever kind of node it is. */
function treeNodeStatus(node: ClauseTreeNode): ClauseStatus {
  return node.node === 'leaf' ? node.status : node.verdict;
}

/**
 * The children that carry a decided verdict — see
 * {@link ConnectiveNode.decidedByChildIndices}. A passing OR is carried by its
 * passing children and a failing AND by its failing ones; the other two
 * combinations are carried by every child and report an empty list.
 */
function decidedByChildIndices(
  kind: ClauseConnectiveKind,
  verdict: ClauseStatus,
  children: readonly ClauseTreeNode[],
): readonly number[] {
  let decisive: ClauseStatus | undefined;
  if (kind === 'or' && verdict === 'pass') decisive = 'pass';
  else if (kind === 'and' && verdict === 'fail') decisive = 'fail';
  if (decisive === undefined) return [];

  const indices: number[] = [];
  children.forEach((child, index) => {
    if (treeNodeStatus(child) === decisive) indices.push(index);
  });
  return indices;
}

/** Mutable accumulator for {@link buildTreeNode}: the leaf budget and what it dropped. */
interface TreeBuildState {
  /** Leaves still affordable. Bounds the tree the same way `maxClauses` bounds the rows. */
  leafBudget: number;
  /** Whether anything — a collapsed subtree or a dropped sibling — was lost. */
  truncated: boolean;
}

/** A built node, and whether it is a connective subtree collapsed by the depth cap. */
interface BuiltTreeNode {
  readonly node: ClauseTreeNode;
  readonly collapsed: boolean;
}

/** One leaf: the memoised clause facts, plus the attribute reads under it. */
function buildLeafNode(node: jsep.Expression, ctx: ExplainContext): LeafClauseNode {
  return { node: 'leaf', ...clauseCore(node, ctx), reads: collectAttributeReads(node, ctx) };
}

/**
 * Build one node of the tree, or `undefined` when the leaf budget is spent.
 * Connectives nest until {@link MAX_TREE_DEPTH}, below which the whole
 * sub-expression becomes one leaf. Statuses come from {@link clauseCore}, the same
 * memo the summary counts.
 */
function buildTreeNode(
  node: jsep.Expression,
  depth: number,
  ctx: ExplainContext,
  state: TreeBuildState,
): BuiltTreeNode | undefined {
  const kind = connectiveKindOf(node);

  if (kind !== undefined && depth < MAX_TREE_DEPTH) {
    const operands: jsep.Expression[] = [];
    collectConnectiveOperands(node, kind, operands);

    const children: ClauseTreeNode[] = [];
    // `clause-cap` outranks `depth`: see {@link ClauseTruncation}.
    let truncation: ClauseTruncation | undefined;
    for (const operand of operands) {
      const built = buildTreeNode(operand, depth + 1, ctx, state);
      if (!built) {
        truncation = 'clause-cap';
        state.truncated = true;
        continue;
      }
      if (built.collapsed) {
        truncation ??= 'depth';
        state.truncated = true;
      }
      children.push(built.node);
    }
    // Every operand was dropped; the parent records the loss instead.
    if (children.length === 0) return undefined;

    const verdict = clauseCore(node, ctx).status;
    return {
      node: {
        node: 'connective',
        kind,
        children,
        verdict,
        decidedByChildIndices: decidedByChildIndices(kind, verdict, children),
        undecidedChildCount: children.filter((child) => treeNodeStatus(child) === 'not-evaluated')
          .length,
        depth,
        ...(truncation ? { truncation } : {}),
      },
      collapsed: false,
    };
  }

  if (state.leafBudget <= 0) {
    state.truncated = true;
    return undefined;
  }
  state.leafBudget -= 1;
  // `collapsed` when this leaf is a connective the depth cap folded up, so the
  // parent can say the structure below it is not on screen.
  return { node: buildLeafNode(node, ctx), collapsed: kind !== undefined };
}

/**
 * The root of {@link RuleExplanation.tree}. Never dropped: the budget is at least
 * one leaf, and the first leaf built is always affordable.
 */
function buildTree(
  ast: jsep.Expression,
  ctx: ExplainContext,
  state: TreeBuildState,
): ClauseTreeNode {
  return buildTreeNode(ast, 0, ctx, state)?.node ?? buildLeafNode(ast, ctx);
}

/**
 * Tally the top-level requirements into the summary the UI renders above the
 * ledger. Takes the memoised {@link ClauseCore} facts, not the tree, whose leaves
 * go one level further into every disjunction.
 */
function summarise(
  clauses: readonly ClauseCore[],
  result: RuleMatchResult,
  truncated: boolean,
): RuleExplanationSummary {
  let passedClauses = 0;
  let failedClauses = 0;
  let notEvaluatedClauses = 0;
  let needsGroupContext = 0;

  for (const clause of clauses) {
    if (clause.status === 'pass') passedClauses += 1;
    else if (clause.status === 'fail') failedClauses += 1;
    else {
      notEvaluatedClauses += 1;
      if (clause.reasonCode === 'group-membership-fn') needsGroupContext += 1;
    }
  }

  return {
    totalClauses: clauses.length,
    evaluatedClauses: passedClauses + failedClauses,
    passedClauses,
    failedClauses,
    notEvaluatedClauses,
    needsGroupContext,
    result,
    truncated,
  };
}

/**
 * An explanation with no clauses to count — the expression never became an AST. The
 * tree still has a root: a leaf with empty text carrying the reason code. The
 * expression's own text is not echoed into it.
 */
function unparsedExplanation(reasonCode: RuleUnevaluableReason): RuleExplanation {
  return {
    tree: {
      node: 'leaf',
      expressionText: '',
      resolvedValue: undefined,
      status: 'not-evaluated',
      reasonCode,
      reads: [],
    },
    summary: summarise([], { outcome: 'unevaluable', reasonCode }, false),
  };
}

/** Clamp the caller's cap; anything not a positive number falls back to the default. */
function clauseLimit(maxClauses: number | undefined): number {
  if (maxClauses === undefined || !Number.isFinite(maxClauses) || maxClauses < 1) {
    return DEFAULT_MAX_CLAUSES;
  }
  return Math.floor(maxClauses);
}

/**
 * Explain a group-rule condition against a user, clause by clause.
 *
 * Pure and offline: no API calls, no code execution, no logging. The expression
 * is parsed once through `ruleEvaluator`'s memo and every clause is judged by the
 * same allow-list the rest of the app evaluates with, so an explanation can never
 * contradict the membership answer shown beside it.
 *
 * A clause is `fail` **only** when it resolved to boolean `false`; everything the
 * evaluator could not resolve is `not-evaluated` with a
 * {@link RuleUnevaluableReason}. Clauses are not short-circuited — each is
 * reported on its own merits — while
 * {@link RuleExplanationSummary.result} carries the authoritative three-valued
 * verdict for the expression as a whole.
 *
 * @param expression - The rule's condition expression (untrusted Okta data).
 * @param user - The user to explain the condition against.
 * @param options - See {@link ExplainRuleOptions}.
 * @returns The clause {@link RuleExplanation.tree} plus a
 *   {@link RuleExplanationSummary}. Both `expressionText` and `resolvedValue` are
 *   untrusted/PII: render them escaped, never log them, and run them through
 *   `csvUtils.escapeCSV` before export.
 *
 * @example
 * const { tree, summary } = explainRuleExpression(
 *   'user.department == "Engineering" && user.title != "Intern"',
 *   user,
 * );
 * // tree    → { node: 'connective', kind: 'and', verdict: 'fail', children: [
 * //              { node: 'leaf', expressionText: 'user.department == "Engineering"',
 * //                resolvedValue: 'Engineering', status: 'pass', reads: […] }, … ] }
 * // summary → { evaluatedClauses: 2, failedClauses: 1, … }
 */
export function explainRuleExpression(
  expression: string,
  user: OktaUser,
  options?: ExplainRuleOptions,
): RuleExplanation {
  const parsed = parseRuleExpression(expression);
  if (!parsed.ok) return unparsedExplanation(parsed.reasonCode);

  try {
    const limit = clauseLimit(options?.maxClauses);
    const collection: ClauseCollection = { nodes: [], truncated: false };
    collectClauseNodes(parsed.ast, collection, limit);

    const ctx: ExplainContext = {
      user,
      groups: options?.groups,
      clauseCache: new WeakMap(),
      valueCache: new WeakMap(),
    };
    const clauses = collection.nodes.map((node) => clauseCore(node, ctx));

    // Built second, off the same memos as the counts above.
    const treeState: TreeBuildState = { leafBudget: limit, truncated: false };
    const tree = buildTree(parsed.ast, ctx, treeState);

    return {
      tree,
      summary: summarise(
        clauses,
        evaluateParsedRule(parsed.ast, { user, groups: ctx.groups }),
        collection.truncated || treeState.truncated,
      ),
    };
  } catch {
    // A pathologically nested expression can exhaust the stack. Degrade to
    // "cannot tell", never to a verdict.
    return unparsedExplanation('walk-failed');
  }
}
