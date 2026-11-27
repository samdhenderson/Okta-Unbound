/**
 * @module sidepanel/export/filter/compile.test
 * @description The compile rules: each value type is written in exactly its own
 * syntax, a hostile string cannot close its literal, a day count is fixed to a
 * date at compile time, and every row that cannot compile is reported by a typed
 * issue code and left out of the expression.
 */
import { describe, it, expect } from 'vitest';
import {
  compileDraft,
  conditionIssue,
  daysAgoDate,
  quoteFilterString,
  type FilterCondition,
  type FilterDraft,
} from './compile';
import { builderOperatorsFor } from './operators';
import { FILTER_FIELDS as FIELDS } from '@/test/factories/exportFilter';

const NOW = new Date('2026-11-25T15:30:00.000Z');

function row(path: string, op: FilterCondition['op'], value: string, id = 'c1'): FilterCondition {
  return { id, path, op, value };
}

function compileOne(condition: FilterCondition): string {
  const result = compileDraft(FIELDS, { join: 'and', conditions: [condition] }, NOW);
  expect(result.issues).toEqual([]);
  return result.expression;
}

describe('compileCondition, per type', () => {
  it('quotes an enum value', () => {
    expect(compileOne(row('status', 'eq', 'ACTIVE'))).toBe('status eq "ACTIVE"');
  });

  it('quotes a string value for eq, sw and co', () => {
    expect(compileOne(row('profile.login', 'eq', 'ada@example.com'))).toBe(
      'profile.login eq "ada@example.com"',
    );
    expect(compileOne(row('profile.login', 'sw', 'ada'))).toBe('profile.login sw "ada"');
    expect(compileOne(row('profile.login', 'co', 'example'))).toBe('profile.login co "example"');
  });

  it('writes a date as a quoted UTC-midnight instant', () => {
    expect(compileOne(row('created', 'lt', '2026-01-31'))).toBe(
      'created lt "2026-01-31T00:00:00.000Z"',
    );
    expect(compileOne(row('lastUpdated', 'gt', '2026-02-01'))).toBe(
      'lastUpdated gt "2026-02-01T00:00:00.000Z"',
    );
  });

  it('fixes "more than N days ago" to lt and a date at compile time', () => {
    expect(compileOne(row('created', 'olderThanDays', '90'))).toBe(
      'created lt "2026-08-27T00:00:00.000Z"',
    );
  });

  it('fixes "in the last N days" to gt and a date at compile time', () => {
    expect(compileOne(row('lastUpdated', 'withinDays', '7'))).toBe(
      'lastUpdated gt "2026-11-18T00:00:00.000Z"',
    );
  });

  it('writes numbers and booleans unquoted', () => {
    expect(compileOne(row('profile.level', 'eq', '-3.5'))).toBe('profile.level eq -3.5');
    expect(compileOne(row('profile.contractor', 'eq', 'true'))).toBe('profile.contractor eq true');
  });

  it('trims the typed value', () => {
    expect(compileOne(row('profile.department', 'eq', '  Sales  '))).toBe(
      'profile.department eq "Sales"',
    );
  });
});

describe('hostile values cannot leave their literal', () => {
  const hostile = [
    'x" or status eq "ACTIVE',
    'x\\" or id pr or "',
    'back\\slash',
    'quote"inside',
    'new\nline',
    'tab\tand\u0000nul',
    '") or (profile.login sw "',
  ];

  it.each(hostile)('escapes %j as a single JSON string literal', (value) => {
    const expression = compileOne(row('profile.department', 'eq', value));
    const literal = expression.slice('profile.department eq '.length);
    // One literal, and it decodes back to exactly the value typed (trimmed).
    expect(JSON.parse(literal)).toBe(value.trim());
    expect(literal).toBe(quoteFilterString(value.trim()));
    // No unescaped quote survives inside the literal.
    expect(literal.slice(1, -1)).not.toMatch(/(^|[^\\])"/);
  });

  it('refuses a number that is not a plain decimal instead of writing it unquoted', () => {
    for (const value of ['1 or status eq "ACTIVE"', '1e3', '+1', '01', '0x10', 'NaN']) {
      expect(conditionIssue(FIELDS[5], row('profile.level', 'eq', value))).toBe('not-a-number');
    }
  });

  it('refuses a boolean or enum value that is not listed', () => {
    expect(conditionIssue(FIELDS[6], row('profile.contractor', 'eq', 'true or id pr'))).toBe(
      'not-a-listed-value',
    );
    expect(conditionIssue(FIELDS[0], row('status', 'eq', 'ACTIVE" or "'))).toBe(
      'not-a-listed-value',
    );
  });

  it('refuses a date that is not a calendar date', () => {
    for (const value of ['2026-02-30', '2026-1-1', '2026-01-01T00:00:00.000Z', 'yesterday']) {
      expect(conditionIssue(FIELDS[3], row('created', 'lt', value))).toBe('not-a-date');
    }
  });
});

describe('conditionIssue', () => {
  it('names each reason a row cannot compile', () => {
    expect(conditionIssue(undefined, row('profile.nope', 'eq', 'x'))).toBe('unknown-attribute');
    expect(conditionIssue(FIELDS[2], row('profile.department', 'co', 'Sales'))).toBe(
      'unsupported-operator',
    );
    expect(conditionIssue(FIELDS[2], row('profile.department', 'eq', '   '))).toBe('empty-value');
    expect(conditionIssue(FIELDS[1], row('profile.login', 'co', 'ad'))).toBe('contains-too-short');
    expect(conditionIssue(FIELDS[3], row('created', 'olderThanDays', '1.5'))).toBe(
      'not-whole-days',
    );
    expect(conditionIssue(FIELDS[3], row('created', 'olderThanDays', '0'))).toBe('not-whole-days');
    expect(conditionIssue(FIELDS[3], row('created', 'olderThanDays', '36501'))).toBe(
      'not-whole-days',
    );
  });

  it('accepts co at exactly three characters', () => {
    expect(conditionIssue(FIELDS[1], row('profile.login', 'co', 'ada'))).toBeNull();
  });
});

describe('builderOperatorsFor', () => {
  it('offers exactly the declared operators, plus day sugar over a declared date lt/gt', () => {
    expect(builderOperatorsFor(FIELDS[1])).toEqual(['eq', 'sw', 'co']);
    expect(builderOperatorsFor(FIELDS[3])).toEqual(['olderThanDays', 'lt']);
    expect(builderOperatorsFor(FIELDS[4])).toEqual(['withinDays', 'gt']);
  });
});

describe('compileDraft', () => {
  it('joins the rows with the draft join', () => {
    const draft: FilterDraft = {
      join: 'and',
      conditions: [
        row('status', 'eq', 'ACTIVE', 'a'),
        row('profile.department', 'eq', 'Sales', 'b'),
        row('created', 'olderThanDays', '90', 'c'),
      ],
    };
    expect(compileDraft(FIELDS, draft, NOW).expression).toBe(
      'status eq "ACTIVE" and profile.department eq "Sales" and created lt "2026-08-27T00:00:00.000Z"',
    );
    expect(compileDraft(FIELDS, { ...draft, join: 'or' }, NOW).expression).toBe(
      'status eq "ACTIVE" or profile.department eq "Sales" or created lt "2026-08-27T00:00:00.000Z"',
    );
  });

  it('leaves a row with an issue out of the expression and reports it by id', () => {
    const result = compileDraft(
      FIELDS,
      {
        join: 'and',
        conditions: [row('status', 'eq', 'ACTIVE', 'a'), row('profile.login', 'co', 'ad', 'b')],
      },
      NOW,
    );
    expect(result.expression).toBe('status eq "ACTIVE"');
    expect(result.issues).toEqual([{ conditionId: 'b', issue: 'contains-too-short' }]);
  });

  it('compiles an empty draft to an empty expression', () => {
    expect(compileDraft(FIELDS, { join: 'and', conditions: [] }, NOW)).toEqual({
      expression: '',
      issues: [],
    });
  });
});

describe('daysAgoDate', () => {
  it('counts back from the UTC date, not the local clock', () => {
    expect(daysAgoDate(1, new Date('2026-03-01T23:59:59.999Z'))).toBe('2026-02-28');
    expect(daysAgoDate(1, new Date('2026-03-01T00:00:00.000Z'))).toBe('2026-02-28');
  });
});
