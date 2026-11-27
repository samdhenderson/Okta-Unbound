/**
 * @module sidepanel/export/filter/compile
 * @description Compile condition-builder rows to the Okta expression sent on the wire.
 *
 * The output is the exact string appended as `search=` / `filter=` — the engine
 * URL-encodes it (`export/endpoint.ts`). This module owns the other half of the
 * injection surface: every value is written in the syntax its type requires and
 * nothing else. A string is a JSON string literal (`JSON.stringify`), so a quote,
 * a backslash or a control character in a value is escaped and can never close
 * the literal and append a clause. Numbers, booleans and dates are validated to
 * their exact shape before they are written unquoted or quoted. Attribute paths
 * are never typed by the admin; they come from a descriptor or from a profile
 * schema name that `profileFields.ts` has already validated.
 *
 * Validation is a typed {@link ConditionIssue}, never copy: the footer and the
 * row read the code, and the words live in one map beside the component.
 */
import type { FilterField } from '../types';
import { isDayCount, wireOperator, type BuilderOperator } from './operators';
import { builderOperatorsFor } from './operators';

/** One row of the builder. */
export interface FilterCondition {
  /** Stable row id, for React keys and focus. Never sent. */
  id: string;
  /** The attribute's {@link FilterField.path}. */
  path: string;
  /** The picked operator. */
  op: BuilderOperator;
  /** The typed or picked value, as the admin entered it. Day count for day sugar. */
  value: string;
}

/** How the rows combine. */
export type FilterJoin = 'and' | 'or';

/** The builder's whole state: rows and how they combine. */
export interface FilterDraft {
  join: FilterJoin;
  conditions: FilterCondition[];
}

/** An empty draft: no conditions, so no filter. */
export const EMPTY_DRAFT: FilterDraft = { join: 'and', conditions: [] };

/**
 * Why a row cannot compile yet. A row with an issue is not sent, and Download is
 * off until it is fixed.
 */
export type ConditionIssue =
  | 'unknown-attribute'
  | 'unsupported-operator'
  | 'empty-value'
  | 'contains-too-short'
  | 'not-whole-days'
  | 'not-a-date'
  | 'not-a-number'
  | 'not-a-listed-value';

/**
 * The fewest characters a `co` operand may have. Okta requires three on the
 * Users, Groups and Devices APIs (okta-api skill, `search-filter-syntax.md`).
 */
export const CONTAINS_MIN_LENGTH = 3;

/** The longest day count accepted: a hundred years. */
const MAX_DAYS = 36_500;

const MS_PER_DAY = 86_400_000;

/** A calendar date as typed: `YYYY-MM-DD`. */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A plain decimal: no exponent, no leading `+`, no leading zeros. */
const NUMBER_PATTERN = /^-?(0|[1-9]\d*)(\.\d+)?$/;

/** A whole day count from 1. */
const DAYS_PATTERN = /^[1-9]\d*$/;

/** Whether `value` is a real `YYYY-MM-DD` calendar date (rejects `2026-02-30`). */
export function isCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * The calendar date `days` days before `now`'s UTC date.
 *
 * @param days - A whole day count.
 * @param now - The compile instant.
 * @returns `YYYY-MM-DD`.
 */
export function daysAgoDate(days: number, now: Date): string {
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(midnight - days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** The ISO instant a date condition compares against: UTC midnight of the date. */
export function dateInstant(date: string): string {
  return `${date}T00:00:00.000Z`;
}

/**
 * Write a string as an Okta filter string literal: double-quoted, and a valid
 * JSON string, so `"` and `\` are escaped and cannot end the literal.
 *
 * @param value - Any string, including hostile ones.
 */
export function quoteFilterString(value: string): string {
  return JSON.stringify(value);
}

/**
 * Find the field a condition names.
 *
 * @param fields - The fields on offer.
 * @param path - The condition's attribute path.
 */
export function fieldFor(fields: readonly FilterField[], path: string): FilterField | undefined {
  return fields.find((field) => field.path === path);
}

/**
 * Check one row. `null` means it compiles.
 *
 * @param field - The field the row names, or `undefined` when it is not on offer.
 * @param condition - The row.
 */
export function conditionIssue(
  field: FilterField | undefined,
  condition: FilterCondition,
): ConditionIssue | null {
  if (!field) return 'unknown-attribute';
  if (!builderOperatorsFor(field).includes(condition.op)) return 'unsupported-operator';
  const value = condition.value.trim();
  if (isDayCount(condition.op)) {
    return DAYS_PATTERN.test(value) && Number(value) <= MAX_DAYS ? null : 'not-whole-days';
  }
  if (value === '') return 'empty-value';
  switch (field.type) {
    case 'date':
      return isCalendarDate(value) ? null : 'not-a-date';
    case 'number':
      return NUMBER_PATTERN.test(value) ? null : 'not-a-number';
    case 'enum':
    case 'boolean':
      return field.values?.some((option) => option.value === value) ? null : 'not-a-listed-value';
    case 'string':
      return condition.op === 'co' && value.length < CONTAINS_MIN_LENGTH
        ? 'contains-too-short'
        : null;
  }
}

/**
 * Compile one row that has no {@link conditionIssue}.
 *
 * @param field - The row's field.
 * @param condition - The row.
 * @param now - The compile instant, which fixes a day count to a date.
 */
export function compileCondition(
  field: FilterField,
  condition: FilterCondition,
  now: Date,
): string {
  const op = wireOperator(condition.op);
  const value = condition.value.trim();
  if (isDayCount(condition.op)) {
    return `${field.path} ${op} ${quoteFilterString(dateInstant(daysAgoDate(Number(value), now)))}`;
  }
  switch (field.type) {
    case 'date':
      return `${field.path} ${op} ${quoteFilterString(dateInstant(value))}`;
    case 'number':
    case 'boolean':
      // Validated to `NUMBER_PATTERN` / a listed `true`/`false` before this runs.
      return `${field.path} ${op} ${value}`;
    case 'enum':
    case 'string':
      return `${field.path} ${op} ${quoteFilterString(value)}`;
  }
}

/** A row that cannot compile, and why. */
export interface DraftIssue {
  /** The row's {@link FilterCondition.id}. */
  conditionId: string;
  /** Why it cannot compile. */
  issue: ConditionIssue;
}

/** A compiled draft. */
export interface CompiledFilter {
  /**
   * The expression sent to Okta: every row that compiles, joined by the draft's
   * `and`/`or`. Empty when no row compiles.
   */
  expression: string;
  /** The rows that do not compile, in row order. Download is off while any remain. */
  issues: DraftIssue[];
}

/**
 * Compile the builder's draft.
 *
 * @param fields - The fields on offer.
 * @param draft - The rows and their join.
 * @param now - The compile instant, which fixes a day count to a date.
 */
export function compileDraft(
  fields: readonly FilterField[],
  draft: FilterDraft,
  now: Date,
): CompiledFilter {
  const clauses: string[] = [];
  const issues: DraftIssue[] = [];
  for (const condition of draft.conditions) {
    const field = fieldFor(fields, condition.path);
    const issue = conditionIssue(field, condition);
    if (issue || !field) {
      issues.push({ conditionId: condition.id, issue: issue ?? 'unknown-attribute' });
      continue;
    }
    clauses.push(compileCondition(field, condition, now));
  }
  return { expression: clauses.join(` ${draft.join} `), issues };
}
