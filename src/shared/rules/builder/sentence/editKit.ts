/**
 * @module shared/rules/builder/sentence/editKit
 * @description What every sentence intent shares: its context, its result (text patches with
 * a status message, or a coded refusal), the status message codes, and finding a row, a group
 * or a value by path in a fresh reading of the document.
 *
 * @remarks
 * - An intent never edits a sentence. It reads one to find what the path names, then compiles
 *   to the tree edits (`builder/tree/*`), which return text patches.
 * - Codes only; the words are `sentenceCopy`'s.
 */

import type { RuleConditionFacts } from '../../ruleConditionFacts';
import type { RuleDoc } from '../document';
import type { TextPatch } from '../patch';
import {
  refuse,
  type TreeEditContext,
  type TreeEditRefused,
  type TreeEditResult,
} from '../tree/editKit';
import { projectTree } from '../tree/project';
import type { NodePath, TreeNode } from '../tree/types';
import { isItems } from './operatorWriters';
import { projectSentence } from './project';
import type { RowSummary, ValueSummary } from './summary';
import type {
  GroupMode,
  MembershipBy,
  OperatorId,
  Sentence,
  SentenceGroup,
  SentenceItem,
  SentenceLookup,
  SentenceValue,
  StepId,
} from './types';

/** What an intent reads the document for: the surface and schema, the lookup, the facts. */
export interface SentenceContext extends TreeEditContext {
  /** Whether the schema knows each attribute. */
  readonly lookup?: SentenceLookup;
  /** The Okta facts that gate what is offered; defaults to `RULE_CONDITION_FACTS`. */
  readonly facts?: RuleConditionFacts;
}

/**
 * Why an intent was refused, beyond the tree edits' own codes. A
 * non-sensitive constant, safe to branch on.
 *
 * - `not-a-sentence`: the document is a value, or does not parse: it has no groups.
 * - `no-such-row` / `no-such-group` / `no-such-value`: the path names no row,
 *   group or value in this reading.
 * - `not-a-condition` / `not-a-membership` / `not-by-ids` / `not-a-step`: the
 *   intent needs that kind of row or node there.
 * - `operator-not-offered`: the operator does not fit the condition's type,
 *   or the surface does not offer it (`sentence/availability`).
 * - `step-not-offered`: the surface does not offer the step's function.
 * - `step-does-not-fit`: the value's type is not what the step applies to.
 * - `already-innermost`: the step is applied first already.
 * - `ungroup-none`: ungrouping a `none` group would change what it means.
 * - `already-first` / `already-last`: no move in that direction.
 * - `last-group-id`: a membership must keep at least one group.
 * - `dialect-not-written`: the surface's dialect has no writers yet.
 * - `not-joined` / `not-a-fallback` / `not-a-list`: the part intents
 *   (`sentence/partIntents`) need joined text, a fallback or a list there.
 * - `last-list-item`: a list keeps at least one item.
 * - `membership-not-offered`: the surface does not offer that membership kind.
 */
export type SentenceRefusal =
  | 'not-a-sentence'
  | 'no-such-row'
  | 'no-such-group'
  | 'no-such-value'
  | 'not-a-condition'
  | 'not-a-membership'
  | 'not-by-ids'
  | 'not-a-step'
  | 'operator-not-offered'
  | 'step-not-offered'
  | 'step-does-not-fit'
  | 'already-innermost'
  | 'ungroup-none'
  | 'already-first'
  | 'already-last'
  | 'last-group-id'
  | 'dialect-not-written'
  | 'not-joined'
  | 'not-a-fallback'
  | 'not-a-list'
  | 'last-list-item'
  | 'membership-not-offered';

/** A refused intent with a sentence code. */
export type SentenceRefused = { readonly ok: false; readonly reason: SentenceRefusal };

/** What the status line says an edit did. Codes and plain data only. */
export type StatusMessage =
  | { readonly code: 'unchanged' }
  | {
      readonly code: 'operator-changed';
      readonly row: RowSummary;
      readonly from: OperatorId;
      readonly to: OperatorId;
    }
  | { readonly code: 'mode-changed'; readonly from: GroupMode; readonly to: GroupMode }
  | {
      readonly code: 'grouped';
      readonly first: RowSummary;
      readonly second: RowSummary;
      readonly mode: GroupMode;
    }
  | { readonly code: 'ungrouped'; readonly mode: GroupMode; readonly count: number }
  | { readonly code: 'added' }
  | { readonly code: 'duplicated' | 'deleted' | 'moved'; readonly row: RowSummary }
  | { readonly code: 'moved-up' | 'moved-down'; readonly row: RowSummary }
  | {
      readonly code: 'moved-into';
      readonly row: RowSummary;
      readonly mode: GroupMode;
      readonly side: 'above' | 'below';
    }
  | { readonly code: 'moved-out'; readonly row: RowSummary; readonly mode: GroupMode }
  | { readonly code: 'ignore-case-on' | 'ignore-case-off'; readonly subject: ValueSummary }
  | {
      readonly code: 'step-added' | 'step-removed' | 'step-moved' | 'step-arg-set';
      readonly step: StepId;
      /** The operator a condition reset to because the step changed its type. */
      readonly reset?: OperatorId;
    }
  | { readonly code: 'value-changed'; readonly reset?: OperatorId }
  | {
      readonly code: 'group-id-added' | 'group-id-removed' | 'membership-added';
      readonly count: number;
    }
  | {
      /** A row negated (`on`) or its negation removed. */
      readonly code: 'negated';
      readonly row: RowSummary;
      readonly on: boolean;
    }
  | {
      /** A part added to or removed from joined text, an item to or from a list: how many now. */
      readonly code: 'part-added' | 'part-removed' | 'item-added' | 'item-removed';
      readonly count: number;
    }
  | { readonly code: 'fallback-removed' }
  | { readonly code: 'membership-kind-changed'; readonly by: MembershipBy };

/** Outcome of an intent. */
export type SentenceEditResult =
  | {
      readonly ok: true;
      readonly patches: readonly TextPatch[];
      readonly status: StatusMessage;
    }
  | TreeEditRefused
  | SentenceRefused;

/** A sentence refusal. */
export const refuseSentence = (reason: SentenceRefusal): SentenceRefused => ({ ok: false, reason });

/** A tree edit's result with a status message when it was applied. */
export function withStatus(result: TreeEditResult, status: StatusMessage): SentenceEditResult {
  if (!result.ok) return result;
  return {
    ok: true,
    patches: result.patches,
    status: result.patches.length ? status : { code: 'unchanged' },
  };
}

/** A fresh reading of the document: its tree and its sentence. */
export interface Reading {
  readonly tree: TreeNode;
  readonly sentence: Sentence;
}

/**
 * Read a document for an intent.
 *
 * @param doc - The document.
 * @param ctx - The context.
 * @returns The tree and sentence, or `unparseable`.
 */
export function readDoc(doc: RuleDoc, ctx: SentenceContext): Reading | TreeEditRefused {
  if (!doc.parse.ok && doc.parse.reasonCode !== 'empty') return refuse('unparseable');
  const tree = projectTree(doc, ctx.surface, ctx.schema);
  return { tree, sentence: projectSentence(tree, doc.source, ctx.surface, ctx.lookup) };
}

/** The groups a sentence holds that are roots of their own (the root, a ternary's condition). */
function rootGroups(sentence: Sentence): SentenceGroup[] {
  if (sentence.shape === 'condition') return [sentence.root];
  if (sentence.shape === 'conditional-value') return [sentence.condition];
  return [];
}

/** A row with the group it sits in. */
export interface Placed {
  readonly item: SentenceItem;
  /** The group holding it; absent for a root group. */
  readonly parent?: SentenceGroup;
  /** Its position among the parent's rows. */
  readonly index: number;
}

/** The groups inside a value (a ternary's test, a condition in a value slot). */
function valueGroups(value: SentenceValue): SentenceGroup[] {
  switch (value.kind) {
    case 'choice':
      return [value.test, ...valueGroups(value.use), ...valueGroups(value.otherwise)];
    case 'condition':
      return [value.group];
    case 'chain':
      return [
        ...valueGroups(value.base),
        ...value.steps.flatMap((step) => step.args.flatMap(valueGroups)),
      ];
    case 'list':
      return value.items.flatMap(valueGroups);
    case 'joined':
      return [...value.parts, ...(value.separator ? [value.separator] : [])].flatMap(valueGroups);
    case 'fallback':
      return [...valueGroups(value.first), ...valueGroups(value.then)];
    case 'function':
      return value.call.args.flatMap(valueGroups);
    default:
      return [];
  }
}

/** The values a row holds. */
export function rowValues(item: SentenceItem): SentenceValue[] {
  switch (item.kind) {
    case 'condition': {
      const { right } = item;
      return [item.subject, ...(right === undefined ? [] : isItems(right) ? right : [right])];
    }
    case 'membership':
      return [...(item.names ?? [])];
    case 'function':
      return [...item.call.args];
    case 'value':
      return [item.value];
    default:
      return [];
  }
}

/** The groups nested in a row's values. */
function itemGroups(item: SentenceItem): SentenceGroup[] {
  return rowValues(item).flatMap(valueGroups);
}

/**
 * Every row of a sentence with its group, depth first: the root groups and
 * every group a value holds.
 *
 * @param sentence - The sentence.
 * @returns The rows, groups included, each with where it sits.
 */
export function allPlaced(sentence: Sentence): Placed[] {
  const found: Placed[] = [];
  const walk = (group: SentenceGroup, parent: SentenceGroup | undefined, index: number): void => {
    found.push({ item: group, parent, index });
    group.children.forEach((child, i) => {
      if (child.kind === 'group') walk(child, group, i);
      else {
        found.push({ item: child, parent: group, index: i });
        itemGroups(child).forEach((nested) => walk(nested, undefined, 0));
      }
    });
  };
  rootGroups(sentence).forEach((root) => walk(root, undefined, 0));
  if (sentence.shape === 'conditional-value') {
    [sentence.use, sentence.otherwise].flatMap(valueGroups).forEach((g) => walk(g, undefined, 0));
  } else if (sentence.shape === 'value') {
    valueGroups(sentence.value).forEach((g) => walk(g, undefined, 0));
  }
  return found;
}

/** Whether two paths name the same node. */
export const samePath = (a: NodePath, b: NodePath): boolean =>
  a.length === b.length && a.every((step, i) => b[i] === step);

/** Whether a group is the wrapper read around a lone condition (a ternary's test). */
const isSynthetic = (item: SentenceItem): boolean =>
  item.kind === 'group' && item.implicit && item.container === undefined;

/**
 * The row at a path, with its group. A row is any item a group holds; a
 * wrapper read around a lone test is never the row its child is.
 *
 * @param sentence - The sentence.
 * @param path - The row's path.
 * @returns The placed row, or `undefined`.
 */
export function findRow(sentence: Sentence, path: NodePath): Placed | undefined {
  return allPlaced(sentence).find(
    (placed) => placed.parent && samePath(placed.item.path, path) && !isSynthetic(placed.item),
  );
}

/**
 * The group at a path, with the group holding it (none for a root).
 *
 * @param sentence - The sentence.
 * @param path - The group's path.
 * @returns The placed group, or `undefined`.
 */
export function findGroup(
  sentence: Sentence,
  path: NodePath,
): (Placed & { readonly item: SentenceGroup }) | undefined {
  const placed = allPlaced(sentence).find(
    (candidate) => candidate.item.kind === 'group' && samePath(candidate.item.path, path),
  );
  return placed as (Placed & { readonly item: SentenceGroup }) | undefined;
}
