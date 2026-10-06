/**
 * @module sidepanel/components/rules/builder/lintCopy.test
 * @description Pins the lint copy: every code (and every variant of its data)
 * produces a non-empty sentence with no hedge word and no question mark
 * (`docs/claims.md`); `too-long` names the panel's cap and never claims Okta
 * rejects the text; type findings state the schema type; a counted name
 * reference states its count and the pin fix names the same count; an uncounted
 * one gives its reason; a data-backed finding states exact counts and the
 * population they are over; and every fix code has a label.
 */
import { describe, expect, it } from 'vitest';
import type { Finding, LintCode } from '../../../../shared/rules/builder/lint';
import { fixLabel, lintCopy, VARIANT_VALUE_MAX_CHARS } from './lintCopy';

const RULE = '00rFAKE0000000000001';
const GROUP = '00gFAKE0000000000001';
const patch = { start: 0, end: 1, text: 'x' };

/** At least one finding per code, and one per variant of the data the copy branches on. */
const SAMPLES: Record<LintCode, readonly Finding[]> = {
  empty: [{ code: 'empty', severity: 'danger', span: null }],
  'parse-error': [
    {
      code: 'parse-error',
      severity: 'danger',
      span: [3, 4],
      data: { index: 3 },
      fix: { code: 'double-equals', patches: [patch] },
    },
    { code: 'parse-error', severity: 'danger', span: null, data: { index: null } },
  ],
  'too-long': [
    { code: 'too-long', severity: 'danger', span: null, data: { length: 5000, parseCap: 4096 } },
  ],
  'list-square-brackets': [
    {
      code: 'list-square-brackets',
      severity: 'danger',
      span: [0, 5],
      fix: { code: 'use-braces', patches: [patch] },
    },
    { code: 'list-square-brackets', severity: 'danger', span: [0, 5] },
  ],
  'not-a-boolean': (
    [
      'literal',
      'value-function',
      'arithmetic',
      'concat',
      'attribute',
      'list',
      'conditional',
      'index',
      'elvis',
    ] as const
  ).map((shape): Finding => ({
    code: 'not-a-boolean',
    severity: 'danger',
    span: [0, 1],
    data: { shape },
  })),
  'refused-function': (
    [
      'okta-rejects-in-group-rule',
      'org-timezone-unreadable',
      'java-regex-target',
      'returns-collection',
      'group-claims-only',
    ] as const
  ).map((reason): Finding => ({
    code: 'refused-function',
    severity: 'danger',
    span: [0, 1],
    data: { function: 'Time.now', reason },
    fix: { code: 'remove-clause', patches: [patch] },
  })),
  'arg-count': [
    { function: 'String.substring', argCount: 2, arity: { min: 3, max: 3, repeat: 0 } },
    { function: 'isMemberOfAnyGroup', argCount: 0, arity: { min: 1, max: 1, repeat: 1 } },
    { function: 'String.stringSwitch', argCount: 3, arity: { min: 2, max: 2, repeat: 2 } },
    { function: 'Fake.optional', argCount: 3, arity: { min: 1, max: 2, repeat: 0 } },
  ].map((data): Finding => ({ code: 'arg-count', severity: 'danger', span: [0, 1], data })),
  'arg-type-mismatch': [
    {
      code: 'arg-type-mismatch',
      severity: 'warning',
      span: [0, 1],
      data: { function: 'String.startsWith', index: 0, expected: 'string', actual: 'number' },
    },
  ],
  'source-outside-surface': [
    { code: 'source-outside-surface', severity: 'danger', span: [0, 1], data: { source: 'app' } },
  ],
  'compare-type-mismatch': [
    {
      code: 'compare-type-mismatch',
      severity: 'warning',
      span: [0, 1],
      data: { operator: 'eq', left: 'number', right: 'string' },
    },
  ],
  'unevaluable-here': [
    {
      code: 'unevaluable-here',
      severity: 'info',
      span: [0, 1],
      data: { reasonCode: 'unknown-fn' },
    },
  ],
  'unknown-attribute': [
    {
      code: 'unknown-attribute',
      severity: 'warning',
      span: [5, 14],
      data: { attribute: 'departmnt', suggestion: 'department' },
      fix: { code: 'replace-attribute', patches: [patch] },
    },
    {
      code: 'unknown-attribute',
      severity: 'warning',
      span: [5, 8],
      data: { attribute: 'zzz', suggestion: null },
    },
  ],
  'list-attribute-equality': (['eq', 'ne'] as const).map((operator): Finding => ({
    code: 'list-attribute-equality',
    severity: 'warning',
    span: [0, 1],
    data: { attribute: 'roles', operator },
    fix: { code: 'use-arrays-contains', patches: [patch] },
  })),
  'boolean-string-mismatch': [
    {
      code: 'boolean-string-mismatch',
      severity: 'warning',
      span: [0, 1],
      data: { attribute: 'isContractor', attributeType: 'boolean', literal: 'true' },
      fix: { code: 'unquote-boolean', patches: [patch] },
    },
    {
      code: 'boolean-string-mismatch',
      severity: 'warning',
      span: [0, 1],
      data: { attribute: 'title', attributeType: 'string', literal: 'false' },
      fix: { code: 'quote-boolean', patches: [patch] },
    },
  ],
  'number-string-mismatch': [
    {
      code: 'number-string-mismatch',
      severity: 'warning',
      span: [0, 1],
      data: { attribute: 'level', attributeType: 'integer' },
      fix: { code: 'unquote-number', patches: [patch] },
    },
    {
      code: 'number-string-mismatch',
      severity: 'warning',
      span: [0, 1],
      data: { attribute: 'costCenter', attributeType: 'string' },
      fix: { code: 'quote-number', patches: [patch] },
    },
  ],
  'name-based-group-reference': [
    {
      code: 'name-based-group-reference',
      severity: 'warning',
      span: [0, 1],
      data: {
        function: 'isMemberOfGroupNameStartsWith',
        match: { counted: true, groupIds: [GROUP, '00gFAKE0000000000002', '00gFAKE0000000000003'] },
      },
      fix: { code: 'pin-to-group-ids', patches: [patch] },
    },
    {
      code: 'name-based-group-reference',
      severity: 'warning',
      span: [0, 1],
      data: { function: 'isMemberOfGroupName', match: { counted: true, groupIds: [] } },
    },
    ...(['no-group-list', 'non-literal-argument', 'regex-declined'] as const).map(
      (reason): Finding => ({
        code: 'name-based-group-reference',
        severity: 'warning',
        span: [0, 1],
        data: { function: 'isMemberOfGroupNameRegex', match: { counted: false, reason } },
      }),
    ),
  ],
  'cascade-upstream': [
    {
      code: 'cascade-upstream',
      severity: 'info',
      span: [0, 1],
      data: { groupId: GROUP, ruleIds: [RULE] },
    },
  ],
  'cascade-downstream': [
    {
      code: 'cascade-downstream',
      severity: 'info',
      span: null,
      data: { groupId: GROUP, ruleIds: [RULE, '00rFAKE0000000000002'] },
    },
  ],
  'duplicate-condition': [
    { code: 'duplicate-condition', severity: 'warning', span: null, data: { ruleIds: [RULE] } },
  ],
  'name-empty': [{ code: 'name-empty', severity: 'danger', span: null }],
  'name-too-long': [
    { code: 'name-too-long', severity: 'danger', span: null, data: { length: 60, limit: 50 } },
  ],
  'name-taken': [{ code: 'name-taken', severity: 'danger', span: null, data: { ruleIds: [RULE] } }],
  'targets-none': [{ code: 'targets-none', severity: 'danger', span: null }],
  'targets-over-limit': [
    {
      code: 'targets-over-limit',
      severity: 'danger',
      span: null,
      data: { count: 101, limit: 100 },
    },
  ],
  'case-variants': [
    {
      code: 'case-variants',
      severity: 'warning',
      span: [0, 1],
      data: {
        attribute: 'department',
        literal: 'Engineering',
        exact: 40,
        variants: [
          { value: 'engineering', count: 12 },
          { value: 'ENGINEERING', count: 3 },
          { value: 'EngineerinG', count: 2 },
          { value: 'eNgineering', count: 1 },
          { value: 'enGineering', count: 1 },
        ],
        scope: { kind: 'group', users: 1204, groupName: 'Engineering – All' },
      },
      fix: { code: 'ignore-case', patches: [patch] },
    },
    ...[
      { kind: 'group-partial', users: 50, groupName: 'Engineering – All' } as const,
      { kind: 'candidates', users: 50 } as const,
    ].map((scope): Finding => ({
      code: 'case-variants',
      severity: 'warning',
      span: [0, 1],
      data: {
        attribute: 'department',
        literal: 'Engineering',
        exact: 0,
        variants: [{ value: 'engineering', count: 1 }],
        scope,
      },
    })),
  ],
  'zero-matches': [
    {
      code: 'zero-matches',
      severity: 'warning',
      span: [0, 1],
      data: { scope: { kind: 'group', users: 1204, groupName: 'Engineering – All' } },
    },
    {
      code: 'zero-matches',
      severity: 'warning',
      span: [0, 1],
      data: { scope: { kind: 'candidates', users: 7 } },
    },
    {
      code: 'zero-matches',
      severity: 'warning',
      span: [0, 1],
      data: { scope: { kind: 'candidates', users: 0 } },
    },
  ],
};

const ALL = Object.values(SAMPLES).flat();
const HEDGE = /\b(likely|probably|approximately|may|might)\b/i;

describe('lintCopy', () => {
  it.each(ALL.map((finding) => [finding.code, finding] as const))(
    '%s: a non-empty sentence that asserts or withholds',
    (_code, finding) => {
      for (const resolver of [undefined, () => 'Engineering – All']) {
        const text = lintCopy(finding, resolver);
        expect(text.trim().length).toBeGreaterThan(0);
        expect(text).not.toMatch(HEDGE);
        expect(text).not.toContain('?');
      }
    },
  );

  it('states the panel’s cap for too-long and makes no claim about Okta', () => {
    const text = lintCopy(SAMPLES['too-long'][0]);
    expect(text).toContain('4,096');
    expect(text).toContain('5,000');
    expect(text).not.toMatch(/okta/i);
  });

  it('states the schema type for type findings', () => {
    expect(lintCopy(SAMPLES['list-attribute-equality'][0])).toContain('schema type array');
    expect(lintCopy(SAMPLES['boolean-string-mismatch'][0])).toContain('schema type boolean');
    expect(lintCopy(SAMPLES['number-string-mismatch'][0])).toContain('schema type integer');
    expect(lintCopy(SAMPLES['number-string-mismatch'][1])).toContain('schema type string');
  });

  it('states the counts a signature accepts against the count a call passes', () => {
    const [exact, variadic, pairs, optional] = SAMPLES['arg-count'];
    expect(lintCopy(exact)).toBe(
      'String.substring takes 3 arguments, and this call passes 2 arguments.',
    );
    expect(lintCopy(variadic)).toContain('takes at least 1 argument');
    expect(lintCopy(variadic)).toContain('passes 0 arguments');
    expect(lintCopy(pairs)).toContain('takes 2 arguments followed by any number of sets of 2');
    expect(lintCopy(optional)).toContain('takes 1 to 2 arguments');
  });

  it('states both types for an argument or comparison type mismatch', () => {
    expect(lintCopy(SAMPLES['arg-type-mismatch'][0])).toBe(
      'Argument 1 of String.startsWith takes a string, and this argument is a number.',
    );
    expect(lintCopy(SAMPLES['compare-type-mismatch'][0])).toBe(
      'This comparison’s left side is a number and its right side is a string.',
    );
  });

  it('names the source a group-rule condition cannot read', () => {
    expect(lintCopy(SAMPLES['source-outside-surface'][0])).toContain('reads from app');
  });

  it('states a counted reference’s count, and the pin fix names the same count', () => {
    const [counted, none, uncounted] = SAMPLES['name-based-group-reference'];
    expect(lintCopy(counted)).toContain('matches 3 groups today');
    expect(fixLabel(counted)).toBe('Pin to these 3 groups');
    expect(lintCopy(none)).toContain('matches no groups today');
    expect(lintCopy(uncounted)).toContain('does not hold the org’s complete group list');
    expect(lintCopy(uncounted)).not.toMatch(/\d+ groups/);
  });

  it('states case variants as exact counts over a named scope, and the rest by count', () => {
    const [group, partial, candidates] = SAMPLES['case-variants'];
    const text = lintCopy(group);
    expect(text).toContain('Among the 1,204 members of Engineering – All');
    expect(text).toContain('40 users hold “Engineering” exactly');
    expect(text).toContain(
      '“engineering” (12 users), “ENGINEERING” (3 users), “EngineerinG” (2 users)',
    );
    expect(text).toContain('2 other spellings (2 users)');
    expect(fixLabel(group)).toBe('Ignore case');
    expect(lintCopy(partial)).toContain(
      'In the 50 members of Engineering – All read before the read stopped',
    );
    expect(lintCopy(partial)).toContain('no user holds “Engineering” exactly');
    expect(lintCopy(candidates)).toContain('In the 50 users the preview checked');
  });

  it('cuts a long case-variant value at the cap, with an ellipsis', () => {
    const long = 'x'.repeat(VARIANT_VALUE_MAX_CHARS + 40);
    const finding: Finding = {
      code: 'case-variants',
      severity: 'warning',
      span: [0, 1],
      data: {
        attribute: 'department',
        literal: long,
        exact: 0,
        variants: [{ value: long.toUpperCase(), count: 2 }],
        scope: { kind: 'candidates', users: 5 },
      },
    };
    const text = lintCopy(finding);
    expect(text).toContain(`“${'X'.repeat(VARIANT_VALUE_MAX_CHARS)}…” (2 users)`);
    expect(text).toContain(`no user holds “${'x'.repeat(VARIANT_VALUE_MAX_CHARS)}…” exactly`);
    expect(text).not.toContain('x'.repeat(VARIANT_VALUE_MAX_CHARS + 1));
    expect(text).not.toContain('X'.repeat(VARIANT_VALUE_MAX_CHARS + 1));
    // A value at the cap is printed whole, with no ellipsis.
    const atCap = 'y'.repeat(VARIANT_VALUE_MAX_CHARS);
    expect(
      lintCopy({ ...finding, data: { ...finding.data, variants: [{ value: atCap, count: 1 }] } }),
    ).toContain(`“${atCap}” (1 user)`);
  });

  it('states zero matches over the group or the candidates, naming the evidence', () => {
    const [group, candidates, empty] = SAMPLES['zero-matches'];
    expect(lintCopy(group)).toBe(
      'No member of Engineering – All matches this clause. The preview read all 1,204 members of it.',
    );
    expect(lintCopy(candidates)).toContain('none of those 7 users does');
    expect(lintCopy(empty)).toContain('it returned none');
  });

  it('names a group by name when resolved, and by id otherwise', () => {
    const [finding] = SAMPLES['cascade-upstream'];
    expect(lintCopy(finding, () => 'Engineering – All')).toContain('“Engineering – All”');
    expect(lintCopy(finding)).toContain(`group ${GROUP}`);
  });

  it('labels every fix, and only findings with a fix', () => {
    for (const finding of ALL) {
      const label = fixLabel(finding);
      if (finding.fix) expect(label?.trim()).toBeTruthy();
      else expect(label).toBeNull();
    }
    expect(fixLabel(SAMPLES['unknown-attribute'][0])).toBe('Use user.department');
  });
});
