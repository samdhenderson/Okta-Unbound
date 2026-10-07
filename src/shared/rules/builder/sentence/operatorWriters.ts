/**
 * @module shared/rules/builder/sentence/operatorWriters
 * @description The EL each operator writes, keyed by dialect (the table is in
 * `sentence/operators`). Only Classic is written: `oie` is an explicit empty
 * slot until an Identity Engine surface is declared, and an intent on a
 * surface whose dialect has no writers is refused `dialect-not-written`.
 *
 * Writing is canonical: a comparison puts the subject on the side it was
 * read from (an ordering mirrored so it keeps its meaning), and a negative
 * operator is `!` before the positive call.
 */

import type { ComparisonOperator } from '../../clauseShape';
import type { CatalogName, Dialect } from '../../dialect/catalog';
import type { DraftNode } from '../tree/draft';
import { MIRRORED } from './operators';
import type { OperatorId } from './types';

/** A right side as written: one draft, or the items of a list. */
export type RightDraft = DraftNode | readonly DraftNode[] | undefined;

/** Writes a condition from its subject, its right side and the side the subject sits on. */
export type OperatorWriter = (
  subject: DraftNode,
  right: RightDraft,
  subjectSide: 'left' | 'right',
) => DraftNode;

const EMPTY_TEXT: DraftNode = { kind: 'literal', value: '' };

/** Whether a right side is a list of items. */
export const isItems = <T>(right: T | readonly T[] | undefined): right is readonly T[] =>
  Array.isArray(right);

const one = (right: RightDraft): DraftNode =>
  right === undefined ? EMPTY_TEXT : isItems(right) ? (right[0] ?? EMPTY_TEXT) : right;
const many = (right: RightDraft): readonly DraftNode[] =>
  right === undefined ? [] : isItems(right) ? right : [right];

/** A comparison with the subject on its recorded side, an ordering mirrored to keep its meaning. */
function compare(
  operator: ComparisonOperator,
  subject: DraftNode,
  other: DraftNode,
  side: 'left' | 'right',
): DraftNode {
  if (side === 'left') return { kind: 'compare', operator, left: subject, right: other };
  return { kind: 'compare', operator: MIRRORED[operator] ?? operator, left: other, right: subject };
}

const call = (callee: CatalogName, args: readonly DraftNode[]): DraftNode => ({
  kind: 'call',
  callee,
  args,
});
const not = (operand: DraftNode): DraftNode => ({ kind: 'not', operand });
const NULL: DraftNode = { kind: 'literal', value: null };
const literal = (value: boolean): DraftNode => ({ kind: 'literal', value });

/** Classic EL's writing of every operator. */
const CLASSIC_WRITERS: Readonly<Record<OperatorId, OperatorWriter>> = {
  is: (s, r, side) => compare('eq', s, one(r), side),
  isNot: (s, r, side) => compare('ne', s, one(r), side),
  gt: (s, r, side) => compare('gt', s, one(r), side),
  gte: (s, r, side) => compare('gte', s, one(r), side),
  lt: (s, r, side) => compare('lt', s, one(r), side),
  lte: (s, r, side) => compare('lte', s, one(r), side),
  isSet: (s, _r, side) => compare('ne', s, NULL, side),
  isNotSet: (s, _r, side) => compare('eq', s, NULL, side),
  isTrue: (s, _r, side) => compare('eq', s, literal(true), side),
  isFalse: (s, _r, side) => compare('eq', s, literal(false), side),
  oneOf: (s, r) => call('Arrays.contains', [{ kind: 'list', items: many(r) }, s]),
  notOneOf: (s, r) => not(call('Arrays.contains', [{ kind: 'list', items: many(r) }, s])),
  contains: (s, r) => call('String.stringContains', [s, one(r)]),
  notContains: (s, r) => not(call('String.stringContains', [s, one(r)])),
  startsWith: (s, r) => call('String.startsWith', [s, one(r)]),
  notStartsWith: (s, r) => not(call('String.startsWith', [s, one(r)])),
  endsWith: (s, r) => call('String.endsWith', [s, one(r)]),
  notEndsWith: (s, r) => not(call('String.endsWith', [s, one(r)])),
  includes: (s, r) => call('Arrays.contains', [s, one(r)]),
  notIncludes: (s, r) => not(call('Arrays.contains', [s, one(r)])),
  isEmpty: (s) => call('Arrays.isEmpty', [s]),
  isNotEmpty: (s) => not(call('Arrays.isEmpty', [s])),
};

/**
 * Every operator's writer, per dialect. Only `classic` is written; `oie` is
 * an explicit empty slot until an Identity Engine surface is declared.
 */
export const OPERATOR_WRITERS: {
  readonly [D in Dialect]: Readonly<Record<OperatorId, OperatorWriter>> | undefined;
} = {
  classic: CLASSIC_WRITERS,
  // A draft names meanings (`String.stringContains`), never spellings: the
  // printer spells it per dialect (`s.contains(r)` on an Identity Engine
  // surface), so both dialects share one writer table.
  oie: CLASSIC_WRITERS,
};

/**
 * Write a condition in a dialect.
 *
 * @param dialect - The surface's dialect.
 * @param operator - The operator.
 * @param subject - The subject, as a draft (an existing one `keep`-ed).
 * @param right - The right side: one draft for a value operator, the items for `oneOf`.
 * @param subjectSide - Which side of a comparison the subject goes on.
 * @returns The draft, or `undefined` when the dialect has no writers.
 */
export function writeCondition(
  dialect: Dialect,
  operator: OperatorId,
  subject: DraftNode,
  right: RightDraft,
  subjectSide: 'left' | 'right' = 'left',
): DraftNode | undefined {
  return OPERATOR_WRITERS[dialect]?.[operator](subject, right, subjectSide);
}
