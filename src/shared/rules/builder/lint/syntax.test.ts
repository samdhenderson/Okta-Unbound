/**
 * @module shared/rules/builder/lint/syntax.test
 * @description Pins the syntax lints: an empty source, a parse error with the
 * caret jsep stopped at and the string-aware `=` → `==` fix (offered only when
 * the result parses), the panel's parse cap, and every never-a-boolean shape —
 * a bare attribute only with a schema.
 */

import { describe, expect, it } from 'vitest';
import type { OktaUserProfileSchema } from '../../../schemas/okta';
import { MAX_EXPRESSION_LENGTH } from '../../ruleParser';
import { createDoc, editDoc } from '../document';
import { lintNotBoolean, lintParse, lintSquareBrackets, loneEqualsOffsets } from './syntax';
import type { Finding } from './types';

const schema: OktaUserProfileSchema = {
  definitions: {
    base: { properties: { department: { type: 'string' } } },
    custom: { properties: { isContractor: { type: 'boolean' } } },
  },
};

/** The source a fix produces. */
function applied(source: string, finding: Finding): string {
  if (!finding.fix) throw new Error('finding has no fix');
  const edit = editDoc(createDoc(source), finding.fix.patches);
  if (!edit.ok) throw new Error('fix refused');
  return edit.doc.source;
}

describe('lintParse', () => {
  it('reports nothing for a source that parses', () => {
    expect(lintParse(createDoc('user.department == "Engineering"'))).toEqual([]);
  });

  it('reports an empty source', () => {
    expect(lintParse(createDoc('   '))).toEqual([
      { code: 'empty', severity: 'danger', span: null },
    ]);
  });

  it('reports a source past the parse cap with its length', () => {
    const source = `user.a == "${'x'.repeat(MAX_EXPRESSION_LENGTH)}"`;
    expect(lintParse(createDoc(source))).toEqual([
      {
        code: 'too-long',
        severity: 'danger',
        span: null,
        data: { length: source.length, parseCap: MAX_EXPRESSION_LENGTH },
      },
    ]);
  });

  it('puts the caret where jsep stopped', () => {
    const [finding] = lintParse(createDoc('user.a == "x" and )'));
    expect(finding.code).toBe('parse-error');
    if (finding.code !== 'parse-error') return;
    expect(finding.data.index).not.toBeNull();
    expect(finding.span).toEqual([finding.data.index, (finding.data.index ?? 0) + 1]);
    expect(finding.fix).toBeUndefined();
  });

  it('fixes a lone = into == and the result parses', () => {
    const source = 'user.department = "Engineering" and user.title = "a=b"';
    const [finding] = lintParse(createDoc(source));
    expect(finding.fix?.code).toBe('double-equals');
    const fixed = applied(source, finding);
    expect(fixed).toBe('user.department == "Engineering" and user.title == "a=b"');
    expect(createDoc(fixed).parse.ok).toBe(true);
  });

  it('offers no fix when turning = into == still does not parse', () => {
    const [finding] = lintParse(createDoc('user.a = "x" and ('));
    expect(finding.code).toBe('parse-error');
    expect(finding.fix).toBeUndefined();
  });
});

describe('loneEqualsOffsets', () => {
  it.each([
    ['user.a = "x"', [7]],
    ['user.a == "x"', []],
    ['user.a != "x" and user.b <= 3 and user.c >= 2', []],
    ['user.a === "x"', []],
    ['user.a == "=" and user.b == \'=\'', []],
    ['user.a == "unclosed = ', []],
  ])('%s → %j', (source, offsets) => {
    expect(loneEqualsOffsets(source)).toEqual(offsets);
  });
});

describe('lintNotBoolean', () => {
  it.each([
    ['"Engineering"', 'literal'],
    ['42', 'literal'],
    ['-1', 'literal'],
    ['String.toLowerCase(user.department)', 'value-function'],
    ['Arrays.size(user.roles)', 'value-function'],
    ['user.a - user.b', 'arithmetic'],
    ['user.a + 1', 'arithmetic'],
    ['user.a + user.b', 'concat'],
  ])('reports %s as %s', (source, shape) => {
    const findings = lintNotBoolean(createDoc(source), {});
    expect(findings).toEqual([
      { code: 'not-a-boolean', severity: 'danger', span: [0, source.length], data: { shape } },
    ]);
  });

  it('reports the offending clause, under negation, with its own span', () => {
    const source = 'user.department == "x" and not "y"';
    const findings = lintNotBoolean(createDoc(source), {});
    expect(findings).toEqual([
      { code: 'not-a-boolean', severity: 'danger', span: [31, 34], data: { shape: 'literal' } },
    ]);
  });

  it('passes booleans, comparisons, tests and membership calls', () => {
    for (const source of [
      'true',
      'user.a == "x" or user.b != "y"',
      'String.startsWith(user.email, "a")',
      'isMemberOfGroup("00gFAKE0000000000001")',
      'user.isContractor',
    ]) {
      expect(lintNotBoolean(createDoc(source), {})).toEqual([]);
    }
  });

  it('reports a bare non-boolean attribute only with a schema that types it', () => {
    const doc = createDoc('user.department and user.isContractor and user.unknown');
    expect(lintNotBoolean(doc, {})).toEqual([]);
    expect(lintNotBoolean(doc, { schema: null })).toEqual([]);
    expect(lintNotBoolean(doc, { schema })).toEqual([
      { code: 'not-a-boolean', severity: 'danger', span: [0, 15], data: { shape: 'attribute' } },
    ]);
  });

  it('reports nothing for a source that does not parse', () => {
    expect(lintNotBoolean(createDoc('"x" and'), {})).toEqual([]);
  });
});

describe('lintNotBoolean, read through the typed tree', () => {
  it('reports a root the tree infers to a list or a non-boolean ternary', () => {
    expect(lintNotBoolean(createDoc('["a", "b"]'), {})).toEqual([
      { code: 'not-a-boolean', severity: 'danger', span: [0, 10], data: { shape: 'list' } },
    ]);
    expect(lintNotBoolean(createDoc('user.isContractor ? "a" : "b"'), { schema })).toEqual([
      { code: 'not-a-boolean', severity: 'danger', span: [0, 29], data: { shape: 'conditional' } },
    ]);
  });

  it('reports a call whose catalog result is a string inside a nested group', () => {
    const source =
      'user.department == "x" or (user.isContractor and String.append(user.department, "x"))';
    expect(lintNotBoolean(createDoc(source), { schema })).toMatchObject([
      { code: 'not-a-boolean', span: [49, 84], data: { shape: 'value-function' } },
    ]);
  });

  it('passes a boolean ternary and a negated boolean attribute', () => {
    for (const source of ['user.isContractor ? true : false', '!user.isContractor']) {
      expect(lintNotBoolean(createDoc(source), { schema })).toEqual([]);
    }
  });

  it('never fires on an unknown type', () => {
    for (const source of [
      'user.isContractor ? "a" : 1',
      'user.isContractor ? user.unknownAttr : user.unknownAttr',
      'Time.now()',
      'user.getInternalProperty("status")',
    ]) {
      expect(lintNotBoolean(createDoc(source), { schema })).toEqual([]);
    }
  });
});

describe('lintSquareBrackets', () => {
  it('flags a square-bracket list as danger, with a fix that writes it in braces', () => {
    const source = 'Arrays.contains(["a", "b"], user.x)';
    const findings = lintSquareBrackets(createDoc(source));
    expect(findings).toEqual([
      expect.objectContaining({ code: 'list-square-brackets', severity: 'danger', span: [16, 26] }),
    ]);
    expect(applied(source, findings[0])).toBe('Arrays.contains({"a", "b"}, user.x)');
  });

  it('flags each nested square-bracket list, and each fix rewrites its own', () => {
    const source = '[1, [2]][0] == 1';
    const findings = lintSquareBrackets(createDoc(source));
    expect(findings.map((f) => f.span)).toEqual([
      [0, 8],
      [4, 7],
    ]);
    expect(applied(source, findings[0])).toBe('{1, [2]}[0] == 1');
    expect(applied(source, findings[1])).toBe('[1, {2}][0] == 1');
  });

  it('stops proving fixes after sixteen lists, still flagging every one', () => {
    const source = Array.from({ length: 18 }, (_, i) => `Arrays.contains([${i}], 1)`).join(' || ');
    const findings = lintSquareBrackets(createDoc(source));
    expect(findings).toHaveLength(18);
    expect(findings.filter((f) => f.fix)).toHaveLength(16);
  });

  it('offers no fix for a list with a hole, which has no braced spelling', () => {
    const [finding] = lintSquareBrackets(createDoc('Arrays.contains([, 1], 1)'));
    expect(finding).toMatchObject({ code: 'list-square-brackets' });
    expect(finding.fix).toBeUndefined();
  });

  it('is silent for brace lists, an index read, brackets in a string, and unparseable text', () => {
    for (const source of [
      'Arrays.contains({"a"}, user.x)',
      'user.roles[0] == "a"',
      'user["cost center"] == "[x]"',
      'Arrays.contains(["a", user.x',
    ]) {
      expect(lintSquareBrackets(createDoc(source))).toEqual([]);
    }
  });
});
