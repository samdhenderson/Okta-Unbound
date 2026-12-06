/**
 * @module sidepanel/export/filter/operators
 * @description The condition builder's operator vocabulary, over Okta's.
 *
 * @remarks
 * - Every builder operator compiles to exactly one wire operator a field declares.
 * - Two builder operators are sugar over a date comparison: "more than … days ago" is `lt`
 *   and "in the last … days" is `gt`. The value field carries the unit, and the date is
 *   fixed when the expression compiles.
 * - A date operator appears only when the field declares the wire operator under it.
 */
import type { FilterField, FilterOperator } from '../types';

/** What a condition row can pick: a wire operator, or day-count sugar over one. */
export type BuilderOperator = FilterOperator | 'olderThanDays' | 'withinDays';

/** The words each operator reads as in the picker. */
export const OPERATOR_LABEL: Record<BuilderOperator, string> = {
  eq: 'is',
  sw: 'starts with',
  co: 'contains',
  lt: 'before',
  gt: 'after',
  olderThanDays: 'more than',
  withinDays: 'in the last',
};

/** The wire operator each builder operator compiles to. */
export function wireOperator(op: BuilderOperator): FilterOperator {
  if (op === 'olderThanDays') return 'lt';
  if (op === 'withinDays') return 'gt';
  return op;
}

/** Whether an operator takes a day count rather than a value. */
export function isDayCount(op: BuilderOperator): boolean {
  return op === 'olderThanDays' || op === 'withinDays';
}

/** Display order of the builder's operators. */
const ORDER: readonly BuilderOperator[] = [
  'eq',
  'sw',
  'co',
  'olderThanDays',
  'withinDays',
  'lt',
  'gt',
];

/**
 * The operators a condition on `field` may pick, in display order: exactly the
 * wire operators the field declares, plus the day-count sugar over a declared
 * date `lt` / `gt`.
 *
 * @param field - The attribute the condition is on.
 */
export function builderOperatorsFor(field: FilterField): BuilderOperator[] {
  return ORDER.filter((op) => {
    if (isDayCount(op) && field.type !== 'date') return false;
    return field.operators[wireOperator(op)] !== undefined;
  });
}
