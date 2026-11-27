/**
 * @module sidepanel/export/filter/parse.test
 * @description Parse-back of stored expressions: every operator the builder can
 * write round-trips to an identical expression, hostile string values survive
 * the trip byte for byte, and everything the builder cannot represent is refused
 * with its typed reason rather than altered or dropped.
 */
import { describe, it, expect } from 'vitest';
import { compileDraft, type FilterCondition } from './compile';
import { parseExpression } from './parse';
import { builderOperatorsFor } from './operators';
import { FILTER_FIELDS as FIELDS } from '@/test/factories/exportFilter';
import type { FilterField } from '../types';

const NOW = new Date('2026-11-25T15:30:00.000Z');

/** A valid sample value for a field and operator. */
function sampleValue(field: FilterField, op: FilterCondition['op']): string {
  if (op === 'olderThanDays' || op === 'withinDays') return '30';
  switch (field.type) {
    case 'date':
      return '2026-03-15';
    case 'number':
      return '42';
    case 'enum':
    case 'boolean':
      return field.values?.[0]?.value ?? '';
    case 'string':
      return 'Sales "West" \\ Ops';
  }
}

/** Every field × every operator the builder offers for it. */
const EVERY_PAIR = FIELDS.flatMap((field) =>
  builderOperatorsFor(field).map((op) => ({ field, op })),
);

function compiled(conditions: FilterCondition[], join: 'and' | 'or' = 'and'): string {
  const result = compileDraft(FIELDS, { join, conditions }, NOW);
  expect(result.issues).toEqual([]);
  return result.expression;
}

describe('round trip', () => {
  it('covers every operator the fixtures declare', () => {
    const ops = new Set(EVERY_PAIR.map((pair) => pair.op));
    expect([...ops].sort()).toEqual(
      ['co', 'eq', 'gt', 'lt', 'olderThanDays', 'sw', 'withinDays'].sort(),
    );
  });

  it.each(EVERY_PAIR.map(({ field, op }) => [field.path, op, field] as const))(
    '%s %s compiles, parses back to rows, and recompiles identically',
    (_path, op, field) => {
      const text = compiled([{ id: 'c1', path: field.path, op, value: sampleValue(field, op) }]);
      const parsed = parseExpression(text, FIELDS);
      expect(parsed.kind).toBe('rows');
      if (parsed.kind !== 'rows') return;
      expect(compiled(parsed.draft.conditions)).toBe(text);
    },
  );

  it('reads a day count back as the fixed date it compiled to', () => {
    const text = compiled([{ id: 'c1', path: 'created', op: 'olderThanDays', value: '90' }]);
    const parsed = parseExpression(text, FIELDS);
    expect(parsed).toEqual({
      kind: 'rows',
      draft: {
        join: 'and',
        conditions: [{ id: 'c1', path: 'created', op: 'lt', value: '2026-08-27' }],
      },
    });
  });

  it('keeps the join, for and and or', () => {
    const conditions: FilterCondition[] = [
      { id: 'a', path: 'status', op: 'eq', value: 'ACTIVE' },
      { id: 'b', path: 'profile.department', op: 'eq', value: 'Sales' },
    ];
    for (const join of ['and', 'or'] as const) {
      const parsed = parseExpression(compiled(conditions, join), FIELDS);
      expect(parsed.kind === 'rows' && parsed.draft.join).toBe(join);
      if (parsed.kind === 'rows')
        expect(compiled(parsed.draft.conditions, join)).toBe(compiled(conditions, join));
    }
  });

  it.each([
    'x" or status eq "ACTIVE',
    'back\\slash',
    '") or (id pr',
    'new\nline',
    'emoji 🙂 and “curly”',
  ])('carries the hostile value %j through untouched', (value) => {
    const text = compiled([{ id: 'c1', path: 'profile.department', op: 'eq', value }]);
    const parsed = parseExpression(text, FIELDS);
    expect(parsed).toEqual({
      kind: 'rows',
      draft: {
        join: 'and',
        conditions: [{ id: 'c1', path: 'profile.department', op: 'eq', value: value.trim() }],
      },
    });
  });

  it('reads Okta’s case-insensitive operators and joins', () => {
    const parsed = parseExpression('status EQ "ACTIVE" AND profile.login SW "ada"', FIELDS);
    expect(parsed.kind).toBe('rows');
    if (parsed.kind === 'rows') {
      expect(compiled(parsed.draft.conditions)).toBe(
        'status eq "ACTIVE" and profile.login sw "ada"',
      );
    }
  });

  it('reads empty text as an empty draft', () => {
    expect(parseExpression('   ', FIELDS)).toEqual({
      kind: 'rows',
      draft: { join: 'and', conditions: [] },
    });
  });
});

describe('refusals open in Advanced with the reason', () => {
  it.each([
    ['(status eq "ACTIVE")', 'syntax'],
    ['not status eq "ACTIVE"', 'syntax'],
    ['status eq "ACTIVE" and', 'syntax'],
    ['status eq "ACTIVE', 'syntax'],
    ['profile.department eq "bad \\q escape"', 'syntax'],
    ['profile.department eq "raw\u0001control"', 'syntax'],
    ['status eq', 'syntax'],
    ['status eq "ACTIVE" or profile.login sw "a" and profile.department eq "x"', 'mixed-joins'],
    ['profile.costCenter eq "42"', 'unknown-attribute'],
    ['lastLogin lt "2026-01-01T00:00:00.000Z"', 'unknown-attribute'],
    ['profile.department sw "Sa"', 'unsupported-operator'],
    ['profile.login pr', 'syntax'],
    ['profile.login ne "x"', 'unsupported-operator'],
    ['status eq "DELETED"', 'value-shape'],
    ['created lt "2026-01-01T12:00:00.000Z"', 'value-shape'],
    ['created lt "2026-02-30T00:00:00.000Z"', 'value-shape'],
    ['profile.level eq "4"', 'value-shape'],
    ['profile.contractor eq "true"', 'value-shape'],
    ['profile.login co "ad"', 'value-shape'],
    ['profile.department eq Sales', 'value-shape'],
  ] as const)('%s → %s', (text, reason) => {
    expect(parseExpression(text, FIELDS)).toEqual({ kind: 'advanced', reason });
  });
});
