/**
 * @module shared/rules/builder/lint/calls
 * @description Lints about how a catalog function is called, read off the typed tree: the
 * wrong number of arguments for its signature (`arg-count`), and an argument whose inferred
 * type differs from its parameter's (`arg-type-mismatch`).
 *
 * @remarks
 * - Signatures are the catalog's (`dialect/catalog`), so variadic runs and optional slots
 *   follow {@link acceptsArgCount}.
 * - A namespace entry, or a function whose parameters nothing pins, has no signature and is
 *   never reported here.
 * - An `any` parameter accepts every type. An argument the tree types `unknown` is never
 *   reported.
 *
 * @see docs/rule-builder.md
 */

import {
  acceptsArgCount,
  arityOf,
  FUNCTION_CATALOG,
  type CatalogParam,
  type ValueType,
} from '../../dialect/catalog';
import type { RuleDoc } from '../document';
import type { CallNode, TreeNode } from '../tree/types';
import { lintTreeOf, walkTree } from './tree';
import type { Finding, LintContext } from './types';

/** The pinned parameter list of a call's catalog entry, or `undefined` when none is pinned. */
function paramsOf(call: CallNode): readonly CatalogParam[] | undefined {
  const entry = FUNCTION_CATALOG[call.name];
  return entry.kind === 'function' ? entry.params : undefined;
}

/** Every call in the tree, parents first. */
function callsOf(root: TreeNode): CallNode[] {
  const calls: CallNode[] = [];
  walkTree(root, (node) => {
    if (node.kind === 'call') calls.push(node);
  });
  return calls;
}

/**
 * Every call to a pinned catalog function whose argument count its signature
 * does not accept. A refused call is left to `refused-function`.
 *
 * @param root - A tree from {@link lintTreeOf}.
 * @returns The calls, parents first.
 */
export function wrongArgCountCalls(root: TreeNode): CallNode[] {
  return callsOf(root).filter((call) => {
    if (call.refused !== undefined) return false;
    const params = paramsOf(call);
    return params !== undefined && !acceptsArgCount(params, call.args.length);
  });
}

/**
 * `arg-count`: a catalog function called with an argument count its signature does not
 * accept. That means fewer than its required parameters, more than its fixed ones, or a
 * variadic tail that is not whole runs (`String.stringSwitch`'s key/value pairs).
 *
 * @param ctx - The lint context; only `schema` is read, to share the projection.
 * @returns One finding per such call.
 * @remarks
 * - Supersedes the evaluator's `fn-arity` reason. `unevaluable-here` does not report a clause
 *   whose first reason is `fn-arity` when the clause holds an `arg-count` call
 *   (`lintUnevaluable`).
 * - The catalog's arity is pinned against the evaluator's for every evaluable function, so the
 *   two name the same call.
 */
export function lintArgCounts(doc: RuleDoc, ctx: LintContext = {}): Finding[] {
  if (!doc.parse.ok) return [];
  return wrongArgCountCalls(lintTreeOf(doc, ctx)).map((call): Finding => {
    const params = paramsOf(call) ?? [];
    return {
      code: 'arg-count',
      severity: 'danger',
      span: call.inner,
      data: { function: call.callee, argCount: call.args.length, arity: arityOf(params) },
    };
  });
}

/**
 * The parameter an argument at `index` fills: a fixed slot by position, then
 * the variadic run repeating as a unit; `undefined` past the last fixed slot of
 * a signature with no run.
 */
function paramAt(params: readonly CatalogParam[], index: number): CatalogParam | undefined {
  const { max, repeat } = arityOf(params);
  if (index < max) return params[index];
  if (repeat === 0) return undefined;
  return params[max + ((index - max) % repeat)];
}

/**
 * `arg-type-mismatch`: a call argument whose type the tree infers (a literal,
 * a schema-typed attribute, a typed function result) and that differs from the
 * parameter it fills. An `any` parameter, an `unknown` argument, and an
 * argument past every slot (left to `arg-count`) are never reported. A refused
 * call is left to `refused-function`.
 *
 * @param ctx - The lint context; `schema` types attribute arguments.
 * @returns One finding per mismatched argument.
 */
export function lintArgTypes(doc: RuleDoc, ctx: LintContext = {}): Finding[] {
  if (!doc.parse.ok) return [];
  const findings: Finding[] = [];
  for (const call of callsOf(lintTreeOf(doc, ctx))) {
    const params = paramsOf(call);
    if (call.refused !== undefined || params === undefined) continue;
    call.args.forEach((argument, index) => {
      const expected = paramAt(params, index)?.type;
      const actual = argument.type;
      if (expected === undefined || expected === 'any' || actual === 'unknown') return;
      if (expected === actual) return;
      const data: { function: string; index: number; expected: ValueType; actual: ValueType } = {
        function: call.callee,
        index,
        expected,
        actual,
      };
      findings.push({ code: 'arg-type-mismatch', severity: 'warning', span: argument.inner, data });
    });
  }
  return findings;
}
