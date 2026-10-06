/**
 * @module shared/rules/builder/sentence/summary
 * @description A row or a value as short plain data — what a folded group
 * previews and a status message names ("Moved “title is “VP”” into …"). No
 * paths and no copy: the UI words a summary through `sentenceCopy`, and a
 * summary stays true after the edit that produced it moves every path.
 *
 * Literal values and attribute keys are untrusted tenant text: render
 * escaped, never log.
 */

import type { CatalogName, SourceId } from '../../dialect/catalog';
import type { IslandReason } from '../tree/types';
import type {
  GroupMode,
  MembershipBy,
  OperatorId,
  SentenceItem,
  SentenceValue,
  StepId,
} from './types';

/** A value, briefly. */
export type ValueSummary =
  | {
      readonly kind: 'attribute';
      readonly source: SourceId;
      readonly attribute?: string;
      readonly internal?: string;
      /** The outermost step applied to it, when it has steps. */
      readonly step?: StepId;
    }
  | { readonly kind: 'literal'; readonly value: string | number | boolean | null }
  | { readonly kind: 'list'; readonly count: number }
  | { readonly kind: 'joined'; readonly count: number }
  | { readonly kind: 'fallback' }
  | { readonly kind: 'other' };

/** A row, briefly. */
export type RowSummary =
  | {
      readonly kind: 'condition';
      readonly subject: ValueSummary;
      readonly operator: OperatorId;
      readonly right?: ValueSummary;
    }
  | {
      readonly kind: 'membership';
      readonly by: MembershipBy;
      readonly negated: boolean;
      /** How many groups or names it lists. */
      readonly count: number;
      /** The first group id, or the first name when it is written as text. */
      readonly first?: string;
    }
  | { readonly kind: 'group'; readonly mode: GroupMode; readonly count: number }
  | { readonly kind: 'function'; readonly name: CatalogName }
  | { readonly kind: 'value'; readonly value: ValueSummary }
  | { readonly kind: 'kept'; readonly reason: IslandReason };

/**
 * A value as a {@link ValueSummary}.
 *
 * @param value - A sentence value.
 * @returns Its summary.
 */
export function summarizeValue(value: SentenceValue): ValueSummary {
  switch (value.kind) {
    case 'attribute':
      return {
        kind: 'attribute',
        source: value.source,
        ...(value.attribute !== undefined ? { attribute: value.attribute } : {}),
        ...(value.internal !== undefined ? { internal: value.internal } : {}),
      };
    case 'chain': {
      const base = summarizeValue(value.base);
      const step = value.steps[value.steps.length - 1].id;
      return base.kind === 'attribute' ? { ...base, step } : { kind: 'other' };
    }
    case 'literal':
      return { kind: 'literal', value: value.value };
    case 'list':
      return { kind: 'list', count: value.items.length };
    case 'joined':
      return { kind: 'joined', count: value.parts.length };
    case 'fallback':
      return { kind: 'fallback' };
    default:
      return { kind: 'other' };
  }
}

/**
 * A row as a {@link RowSummary}.
 *
 * @param item - A sentence row or group.
 * @returns Its summary.
 */
export function summarizeRow(item: SentenceItem): RowSummary {
  switch (item.kind) {
    case 'condition': {
      const { right } = item;
      const summary = {
        kind: 'condition',
        subject: summarizeValue(item.subject),
        operator: item.operator,
      } as const;
      if (right === undefined) return summary;
      return {
        ...summary,
        right: Array.isArray(right)
          ? { kind: 'list', count: right.length }
          : summarizeValue(right as SentenceValue),
      };
    }
    case 'membership': {
      const names = item.names ?? [];
      const firstName = names[0]?.kind === 'literal' ? names[0].value : undefined;
      const first = item.groupIds?.[0] ?? (typeof firstName === 'string' ? firstName : undefined);
      return {
        kind: 'membership',
        by: item.by,
        negated: item.negated,
        count: item.groupIds?.length ?? names.length,
        ...(first !== undefined ? { first } : {}),
      };
    }
    case 'group':
      return { kind: 'group', mode: item.mode, count: item.children.length };
    case 'function':
      return { kind: 'function', name: item.call.name };
    case 'value':
      return { kind: 'value', value: summarizeValue(item.value) };
    case 'kept':
      return { kind: 'kept', reason: item.reason };
  }
}
