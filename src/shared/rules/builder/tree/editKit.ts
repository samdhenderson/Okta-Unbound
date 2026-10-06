/**
 * @module shared/rules/builder/tree/editKit
 * @description What every expression-tree edit shares: the result and refusal
 * types, locating a node by path in a fresh projection, the final parse check,
 * word-safe splicing, and the two text operations most edits are built from —
 * removing a child with its separator (collapsing a group left with one), and
 * inserting text into a group with its connective.
 *
 * Every patch an edit returns is against the document's current offsets, and
 * bytes outside the patches never change (`builder/patch`).
 */

import type { Surface } from '../../dialect/catalog';
import type { Span } from '../../ruleParser';
import { editDoc, type RuleDoc } from '../document';
import type { TextPatch } from '../patch';
import { childrenOf, locateNode, type NodeLocation } from './navigate';
import { bindsOf, CONNECTIVE_TOKEN, fit, groupPrecedence, slotNeed } from './precedence';
import type { TreePrintRefusal, TreePrintResult } from './print';
import { projectTree } from './project';
import type { AttributeTypeLookup, GroupNode, NodePath, TreeNode } from './types';

/** What an edit projects the document for. */
export interface TreeEditContext {
  /** The surface the expression is written for. */
  readonly surface: Surface;
  /** Attribute types, when the org's schema is loaded. */
  readonly schema?: AttributeTypeLookup;
}

/**
 * Why an edit was refused. A non-sensitive constant, safe to branch on.
 *
 * - `unparseable` — the document does not parse; it has no tree to edit.
 * - `no-such-node` — the path leads nowhere in this document.
 * - `not-a-group` / `not-a-call` / `not-a-concat` — the edit needs a group (a
 *   call, a concatenation) there.
 * - `index-out-of-range` — a position outside the node's children.
 * - `unprintable` — the new node has no canonical text (see `print`).
 * - `nothing-to-join` — a connective change on a group with fewer than two children.
 * - `not-negatable` — `toggleNot` on the implicit root wrapper.
 * - `not-siblings` — `wrapInGroup` paths that are not contiguous children of one group.
 * - `too-few-to-wrap` — fewer than two children to wrap; a group of one has no text.
 * - `no-parent-group` — unwrapping or moving out of a group whose parent is not a group.
 * - `not-a-sibling-group` — `moveInto` a target that is not a group beside the node.
 * - `not-removable` — the node's slot cannot be empty (a comparison's side, a
 *   negation's operand, a ternary's branch).
 * - `cannot-move` — no sibling in that direction, or a parent whose children
 *   do not reorder (only groups, calls, lists and concatenations do).
 * - `unknown-function` — a name the catalog does not know.
 * - `unpinned-function` — a catalog entry with no pinned parameters.
 * - `refused-on-surface` — the surface refuses the function.
 * - `no-group-ids` — a membership with no group ids.
 * - `not-case-foldable` — `setIgnoreCase` on a node that is neither an equality of
 *   text with a string nor a string test against one (`tree/caseEdits`).
 * - `not-joinable` — `joinWith` on a node in a value slot (an argument, a
 *   comparison side, a ternary part), where no condition can be joined.
 * - `into-itself` — `relocate` to a group inside the node being moved.
 * - `would-not-parse` — the patched text failed to parse. A safety net.
 */
export type TreeEditRefusal =
  | 'unparseable'
  | 'no-such-node'
  | 'not-a-group'
  | 'not-a-call'
  | 'not-a-concat'
  | 'index-out-of-range'
  | 'unprintable'
  | 'nothing-to-join'
  | 'not-negatable'
  | 'not-siblings'
  | 'too-few-to-wrap'
  | 'no-parent-group'
  | 'not-a-sibling-group'
  | 'not-removable'
  | 'cannot-move'
  | 'unknown-function'
  | 'unpinned-function'
  | 'refused-on-surface'
  | 'no-group-ids'
  | 'not-case-foldable'
  | 'not-joinable'
  | 'into-itself'
  | 'would-not-parse';

/** Outcome of an edit. Discriminated on `ok`; an `unprintable` refusal says why. */
export type TreeEditResult =
  | { readonly ok: true; readonly patches: readonly TextPatch[] }
  | { readonly ok: false; readonly reason: 'unprintable'; readonly print: TreePrintRefusal }
  | { readonly ok: false; readonly reason: Exclude<TreeEditRefusal, 'unprintable'> };

/** A refused edit. */
export type TreeEditRefused = Extract<TreeEditResult, { ok: false }>;

/** A refusal with a plain reason. */
export const refuse = (reason: Exclude<TreeEditRefusal, 'unprintable'>): TreeEditRefused => ({
  ok: false,
  reason,
});

/** A failed print as an edit refusal. */
export function unprintable(result: Extract<TreePrintResult, { ok: false }>): TreeEditRefused {
  return { ok: false, reason: 'unprintable', print: result.reason };
}

/** A located node, with the tree it was found in. */
export interface Located extends NodeLocation {
  readonly tree: TreeNode;
}

/** Whether a value is a refusal. */
export function isRefused(value: object): value is TreeEditRefused {
  return 'ok' in value && (value as { ok: unknown }).ok === false;
}

/**
 * The node at a path in a fresh projection of the document, or why there is none.
 *
 * @param doc - The document.
 * @param ctx - The surface and schema.
 * @param path - The node's path.
 * @returns The location, or a refusal.
 */
export function locate(
  doc: RuleDoc,
  ctx: TreeEditContext,
  path: NodePath,
): Located | TreeEditRefused {
  if (!doc.parse.ok && doc.parse.reasonCode !== 'empty') return refuse('unparseable');
  const tree = projectTree(doc, ctx.surface, ctx.schema);
  const found = locateNode(tree, path);
  return found ? { ...found, tree } : refuse('no-such-node');
}

/**
 * Check the patches produce a parseable (or, when allowed, empty) document.
 *
 * @param doc - The document.
 * @param patches - The edit's patches.
 * @param allowEmpty - Whether an empty result is acceptable.
 * @returns The patches, or `would-not-parse`.
 */
export function finish(
  doc: RuleDoc,
  patches: readonly TextPatch[],
  allowEmpty = false,
): TreeEditResult {
  const edited = editDoc(doc, patches);
  if (!edited.ok) return refuse('would-not-parse');
  const { parse } = edited.doc;
  if (!parse.ok && !(allowEmpty && parse.reasonCode === 'empty')) return refuse('would-not-parse');
  return { ok: true, patches };
}

/** Whether a character would fuse with an adjacent identifier or word operator. */
function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9_$\u0080-￿]/.test(char);
}

/**
 * Replace `[start, end)` with `text`, adding a space at either edge where the
 * new text would otherwise fuse with a neighbouring word (`(a)and(b)`).
 *
 * @param source - The document text.
 * @param start - First offset replaced.
 * @param end - Offset just past the last replaced.
 * @param text - The replacement.
 * @returns The patch.
 */
export function splice(source: string, start: number, end: number, text: string): TextPatch {
  const before = source[start - 1];
  const after = source[end];
  let padded = text;
  if (text === '') {
    if (isWordChar(before) && isWordChar(after)) padded = ' ';
  } else {
    if (isWordChar(before) && isWordChar(text[0])) padded = ` ${padded}`;
    if (isWordChar(after) && isWordChar(text[text.length - 1])) padded = `${padded} `;
  }
  return { start, end, text: padded };
}

/** The connective token a group joins with: its own first spelling, or the canonical one. */
export function tokenOf(group: GroupNode, source: string): string {
  const first = group.tokens[0];
  return first ? source.slice(first[0], first[1]) : CONNECTIVE_TOKEN[group.connective];
}

/** The connective spelling with the other meaning, keeping the author's style. */
export const FLIPPED_TOKEN: Readonly<Record<string, string>> = {
  '&&': '||',
  '||': '&&',
  and: 'or',
  or: 'and',
  AND: 'OR',
  OR: 'AND',
};

/** The ranges holding a node's parentheses (every redundant layer); none when it has none. */
function parenRanges(node: TreeNode): Span[] {
  if (node.span[0] === node.inner[0] && node.span[1] === node.inner[1]) return [];
  return [
    [node.span[0], node.inner[0]],
    [node.inner[1], node.span[1]],
  ];
}

/**
 * Patches deleting ranges, merged where they abut so each deletion's
 * word-fusion check reads the text that will really be its neighbour.
 *
 * @param source - The document text.
 * @param ranges - Disjoint ranges to delete.
 * @returns The patches.
 */
export function deletions(source: string, ranges: readonly Span[]): TextPatch[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && last[1] === start) last[1] = end;
    else merged.push([start, end]);
  }
  return merged.map(([start, end]) => splice(source, start, end, ''));
}

/** Patches removing a parenthesised node's parentheses (every redundant layer). */
export function unparenthesise(source: string, node: TreeNode): TextPatch[] {
  return deletions(source, parenRanges(node));
}

/**
 * Insertions of `(` and `)` around spans, merged per offset so two at one
 * offset become one patch (`((`, `))`).
 *
 * @param spans - The spans to parenthesise, outermost last.
 * @returns The patches.
 */
export function parenthesise(spans: readonly Span[]): TextPatch[] {
  const opens = new Map<number, number>();
  const closes = new Map<number, number>();
  for (const [start, end] of spans) {
    opens.set(start, (opens.get(start) ?? 0) + 1);
    closes.set(end, (closes.get(end) ?? 0) + 1);
  }
  const offsets = new Set([...opens.keys(), ...closes.keys()]);
  return [...offsets].map((offset) => ({
    start: offset,
    end: offset,
    // A close and an open never share an offset: a separator sits between siblings.
    text: ')'.repeat(closes.get(offset) ?? 0) + '('.repeat(opens.get(offset) ?? 0),
  }));
}

/**
 * Patches removing a parent's child with its separator: the connective token
 * (the comma, the `+`) before it, or — for a first child — the one after it. A
 * group or a concatenation left with one child collapses: its parentheses go
 * too, when the survivor fits its own slot, and so do the survivor's own when
 * it fits unaided. Removing the only child of the root empties the
 * document.
 *
 * @param doc - The document.
 * @param loc - The child's location, with the tree it was found in.
 * @param path - The child's path.
 * @returns The patches and whether the result may be empty, or a refusal.
 */
export function removal(
  doc: RuleDoc,
  loc: Located,
  path: NodePath,
): { readonly patches: TextPatch[]; readonly empties: boolean } | TreeEditRefused {
  const { source } = doc;
  const { node, parent, index } = loc;
  if (!parent || (parent.kind === 'group' && parent.children.length === 1)) {
    return { patches: [splice(source, node.span[0], node.span[1], '')], empties: true };
  }
  if (
    parent.kind !== 'group' &&
    parent.kind !== 'call' &&
    parent.kind !== 'list' &&
    parent.kind !== 'concat'
  ) {
    return refuse('not-removable');
  }
  const siblings = childrenOf(parent);
  const collapses = parent.kind === 'group' || parent.kind === 'concat';
  let range: Span;
  if (index > 0) range = [siblings[index - 1].span[1], node.span[1]];
  else if (siblings.length > 1) range = [node.span[0], siblings[1].span[0]];
  else range = node.span;
  const ranges: Span[] = [range];
  if (collapses && siblings.length === 2) {
    const survivor = siblings[1 - index];
    const parentPath = path.slice(0, -1);
    const grand = locateNode(loc.tree, parentPath.slice(0, -1));
    const need =
      parentPath.length === 0 || !grand
        ? -Infinity
        : slotNeed(grand.node, parentPath[parentPath.length - 1]);
    if (bindsOf(survivor, source) >= need) ranges.push(...parenRanges(parent));
    // The survivor's own parentheses were there to keep it one operand of the
    // group that is going; they go too when it stands in the group's slot unaided.
    const bare: TreeNode = { ...survivor, span: survivor.inner };
    if (bindsOf(bare, source) >= need) ranges.push(...parenRanges(survivor));
  }
  return { patches: deletions(source, ranges), empties: false };
}

/**
 * Patches inserting text into a group at a position, joined with the group's
 * own connective spelling. The new text is parenthesised when it binds no
 * tighter than the connective; so is the neighbour it joins when the group is
 * the implicit root wrapper around a clause that binds no tighter (a lone
 * ternary). An empty document is replaced outright.
 *
 * @param doc - The document.
 * @param group - The group, projected from `doc`.
 * @param index - Position among its children, `0` to `children.length`.
 * @param text - The text to insert.
 * @param binds - How tightly `text` binds.
 * @returns The patches.
 */
export function insertion(
  doc: RuleDoc,
  group: GroupNode,
  index: number,
  text: string,
  binds: number,
): TextPatch[] {
  const { source } = doc;
  const { children } = group;
  if (children.length === 0) return [splice(source, 0, source.length, text)];
  const token = tokenOf(group, source);
  const need = groupPrecedence(group.connective) + 0.5;
  const fitted = fit(text, binds, need);
  const anchor = index === children.length ? children[index - 1] : children[index];
  const wrap = bindsOf(anchor, source) < need;
  const [start, end] = anchor.span;
  if (index === children.length) {
    const patches = [splice(source, end, end, `${wrap ? ')' : ''} ${token} ${fitted}`)];
    if (wrap) patches.unshift({ start, end: start, text: '(' });
    return patches;
  }
  const patches = [splice(source, start, start, `${fitted} ${token} ${wrap ? '(' : ''}`)];
  if (wrap) patches.push({ start: end, end, text: ')' });
  return patches;
}

/** The node's text as written, its extent included. */
export function textOfNode(node: TreeNode, source: string): string {
  return source.slice(node.span[0], node.span[1]);
}
