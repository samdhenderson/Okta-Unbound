/**
 * @module shared/rules/builder/tree/edits
 * @description The expression tree's node edits: replace a node, set a call's argument,
 * change a call's function, toggle a negation, switch a group's connective. Each is a pure
 * function from a {@link RuleDoc} and a node path to a set of text patches, or a coded
 * refusal.
 *
 * @remarks
 * - Group-structure edits live in `tree/groupEdits`, reordering and deletion in
 *   `tree/moveEdits`; all three share `tree/editKit`.
 * - Each edit touches only the text it must: the node's own extent, the tokens it re-spells,
 *   and the parentheses precedence demands. Every other byte of the source comes through
 *   unchanged.
 * - New text is printed only through the proved printer (`tree/print`), and every result is
 *   checked to parse before it is returned.
 */

import {
  catalogNameOf,
  FUNCTION_CATALOG,
  SURFACES,
  type CatalogName,
  type CatalogParam,
  type CatalogValueType,
  type RefusalReason,
} from '../../dialect/catalog';
import type { RuleDoc } from '../document';
import type { TextPatch } from '../patch';
import { bindsOfDraft, keep, type DraftNode } from './draft';
import {
  finish,
  FLIPPED_TOKEN,
  isRefused,
  locate,
  parenthesise,
  refuse,
  splice,
  unprintable,
  type TreeEditContext,
  type TreeEditResult,
} from './editKit';
import { bindsOf, CONNECTIVE_TOKEN, fit, groupPrecedence, slotNeed } from './precedence';
import { printNode } from './print';
import type { NodePath, TreeNode, TreeType } from './types';

/**
 * Replace a node with a draft, printed canonically and parenthesised where its
 * slot needs it. The node's extent goes, its parentheses included.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The node to replace.
 * @param draft - What to write in its place.
 * @returns One patch, or a refusal.
 */
export function replaceNode(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  draft: DraftNode,
): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const printed = printNode(draft, ctx.surface, ctx.schema);
  if (!printed.ok) return unprintable(printed);
  const text = fit(printed.text, bindsOfDraft(draft), slotNeed(loc.parent, loc.index));
  return finish(doc, [splice(doc.source, loc.node.span[0], loc.node.span[1], text)]);
}

/**
 * Set a call's argument: replace the one at `index`, or append one when
 * `index` is the argument count.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The call.
 * @param index - The argument position, `0` to `args.length`.
 * @param value - The argument to write.
 * @returns The patch, or a refusal.
 */
export function setArg(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  index: number,
  value: DraftNode,
): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const call = loc.node;
  if (call.kind !== 'call') return refuse('not-a-call');
  if (!Number.isInteger(index) || index < 0 || index > call.args.length) {
    return refuse('index-out-of-range');
  }
  if (index < call.args.length) return replaceNode(doc, ctx, [...path, index], value);
  // An Identity Engine spelling has no `(…)` to append into — `x.m()`'s receiver
  // is its first argument, a membership's values sit in a criteria map — so
  // the whole call is re-printed with the new argument.
  if (call.form !== undefined) {
    const args = [...call.args.map((arg) => keep(arg, doc.source)), value];
    return replaceNode(doc, ctx, path, { kind: 'call', callee: call.callee, args });
  }
  const printed = printNode(value, ctx.surface, ctx.schema);
  if (!printed.ok) return unprintable(printed);
  const text = fit(printed.text, bindsOfDraft(value), slotNeed(call, index));
  const last = call.args[call.args.length - 1];
  const close = call.inner[1] - 1;
  if (doc.source[close] !== ')') return refuse('would-not-parse');
  const patch: TextPatch = last
    ? { start: last.span[1], end: last.span[1], text: `, ${text}` }
    : { start: close, end: close, text };
  return finish(doc, [patch]);
}

/** Whether a node of a type may stay in a parameter slot. An unknown type is kept. */
function fits(type: TreeType, param: CatalogValueType): boolean {
  if (type === 'unknown') return true;
  return param === 'any' ? type !== 'array' : type === param;
}

/** The placeholder an empty slot of a type is written as. */
function emptySlot(type: CatalogValueType): DraftNode {
  switch (type) {
    case 'number':
      return { kind: 'literal', value: 0 };
    case 'boolean':
      return { kind: 'literal', value: false };
    case 'array':
      return { kind: 'list', items: [] };
    default:
      return { kind: 'literal', value: '' };
  }
}

/** The new call's arguments: compatible ones kept by position, the rest empty slots. */
function argumentsFor(
  params: readonly CatalogParam[],
  args: readonly TreeNode[],
  source: string,
): DraftNode[] {
  const fixed = params.filter((param) => !param.variadic);
  const run = params.filter((param) => param.variadic);
  const next: DraftNode[] = [];
  for (let i = 0; i < fixed.length; i++) {
    const param = fixed[i];
    const existing = args[i];
    if (existing && fits(existing.type, param.type)) next.push(keep(existing, source));
    else if (param.optional) break;
    else next.push(emptySlot(param.type));
  }
  if (next.length < fixed.length || run.length === 0) return next;
  for (let at = fixed.length; at + run.length <= args.length; at += run.length) {
    const slice = args.slice(at, at + run.length);
    if (!slice.every((arg, k) => fits(arg.type, run[k].type))) break;
    next.push(...slice.map((arg) => keep(arg, source)));
  }
  return next;
}

/**
 * Change a call's function, keeping each argument whose position and type
 * fit the new signature (an argument of unknown type is kept), writing an empty
 * slot of the right type for each other required parameter, and keeping
 * trailing variadic arguments in whole runs while they fit.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The call.
 * @param name - The catalog function to call instead.
 * @returns One patch over the call, or a refusal.
 */
export function changeFunction(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  name: string,
): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  if (loc.node.kind !== 'call') return refuse('not-a-call');
  if (catalogNameOf(name) !== name) return refuse('unknown-function');
  const entry = FUNCTION_CATALOG[name as CatalogName];
  if (entry.kind !== 'function') return refuse('unpinned-function');
  const refused: Readonly<Partial<Record<CatalogName, RefusalReason>>> =
    SURFACES[ctx.surface].refused;
  if (refused[name as CatalogName]) return refuse('refused-on-surface');
  const draft: DraftNode = {
    kind: 'call',
    callee: name,
    args: argumentsFor(entry.params, loc.node.args, doc.source),
  };
  return replaceNode(doc, ctx, path, draft);
}

/**
 * Toggle a negation: remove a `not` node's token, or negate any other node
 * with `!`, parenthesising it unless it already binds as an atom.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The node.
 * @returns The patches, or a refusal.
 */
export function toggleNot(doc: RuleDoc, ctx: TreeEditContext, path: NodePath): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const { node } = loc;
  const { source } = doc;
  if (node.kind === 'group' && node.implicit) return refuse('not-negatable');
  if (node.kind === 'not') {
    return finish(doc, [splice(source, node.inner[0], node.operand.span[0], '')]);
  }
  const [start, end] = node.span;
  if (bindsOf(node, source) === Infinity) return finish(doc, [splice(source, start, start, '!')]);
  return finish(doc, [splice(source, start, start, '!('), { start: end, end, text: ')' }]);
}

/**
 * Switch a group between ALL and ANY by re-spelling only its connective tokens
 * (`&&`↔`||`, `and`↔`or`, `AND`↔`OR`). Parentheses are added where the new
 * connective would otherwise regroup: around a child that binds no tighter
 * than it, and around the group itself when its slot needs them, so the group
 * stays one group holding the same children.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The group.
 * @param kind - The connective it should have.
 * @returns The patches (none when it already has `kind`), or a refusal.
 */
export function setConnective(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
  kind: 'all' | 'any',
): TreeEditResult {
  const loc = locate(doc, ctx, path);
  if (isRefused(loc)) return loc;
  const group = loc.node;
  if (group.kind !== 'group') return refuse('not-a-group');
  if (group.connective === kind) return { ok: true, patches: [] };
  if (group.children.length < 2) return refuse('nothing-to-join');
  const { source } = doc;
  const patches: TextPatch[] = group.tokens.map(([start, end]) => ({
    start,
    end,
    text: FLIPPED_TOKEN[source.slice(start, end)] ?? CONNECTIVE_TOKEN[kind],
  }));
  const precedence = groupPrecedence(kind);
  const wrap = group.children
    .filter((child) => bindsOf(child, source) <= precedence)
    .map((child) => child.span);
  const parenthesised = group.span[0] !== group.inner[0];
  if (!parenthesised && precedence < slotNeed(loc.parent, loc.index)) wrap.push(group.span);
  patches.push(...parenthesise(wrap));
  return finish(doc, patches);
}
