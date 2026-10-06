/**
 * @module shared/rules/builder/lint/calls.test
 * @description Pins the tree-driven call lints: `arg-count` follows the
 * catalog's signature (fixed, variadic, paired runs), skips namespace, unpinned
 * and refused entries, and supersedes the evaluator's `fn-arity` reason in
 * `unevaluable-here`; `arg-type-mismatch` fires on a known type in the wrong
 * slot, accepts anything in an `any` slot, and is silent on an `unknown` type.
 */

import { describe, expect, it } from 'vitest';
import type { OktaUserProfileSchema } from '../../../schemas/okta';
import { createDoc } from '../document';
import { lintArgCounts, lintArgTypes } from './calls';
import { lintUnevaluable } from './functions';
import { lint } from './index';

const schema: OktaUserProfileSchema = {
  definitions: {
    base: { properties: { department: { type: 'string' }, level: { type: 'integer' } } },
    custom: { properties: { roles: { type: 'array' } } },
  },
};

describe('lintArgCounts', () => {
  it('reports a fixed-arity call with too few arguments, spanning the call', () => {
    const source = 'String.substring(user.department, 0) == "x"';
    expect(lintArgCounts(createDoc(source))).toEqual([
      {
        code: 'arg-count',
        severity: 'danger',
        span: [0, 36],
        data: {
          function: 'String.substring',
          argCount: 2,
          arity: { min: 3, max: 3, repeat: 0 },
        },
      },
    ]);
  });

  it.each([
    ['isMemberOfAnyGroup()', 0],
    ['String.stringSwitch(user.department, "d", "k") == "x"', 3],
    ['String.toLowerCase(user.department, "x") == "y"', 2],
  ])('reports %s', (source, argCount) => {
    const [finding] = lintArgCounts(createDoc(source));
    expect(finding).toMatchObject({ code: 'arg-count', data: { argCount } });
  });

  it.each([
    'String.substring(user.department, 0, 2) == "x"',
    'isMemberOfAnyGroup("00gFAKE0000000000001", "00gFAKE0000000000002", "00gFAKE0000000000003")',
    'String.stringSwitch(user.department, "d", "k1", "v1", "k2", "v2") == "x"',
    // A namespace and an unpinned function have no signature to count against;
    // a refused call is left to refused-function.
    'Time.now() == "x"',
    'String.replaceFirst(user.department) == "x"',
  ])('reports nothing for %s', (source) => {
    expect(lintArgCounts(createDoc(source))).toEqual([]);
  });

  it('reports a nested call by its own span', () => {
    const source = 'String.len(String.toLowerCase()) > 3';
    expect(lintArgCounts(createDoc(source))).toMatchObject([
      { code: 'arg-count', span: [11, 31], data: { function: 'String.toLowerCase', argCount: 0 } },
    ]);
  });

  it('supersedes the evaluator’s fn-arity reason, and lint reports the call once', () => {
    const source = 'user.department == "x" and String.substring(user.department, 0) == "y"';
    const doc = createDoc(source);
    expect(lintUnevaluable(doc)).toEqual([]);
    expect(lint(doc, {}).map((finding) => finding.code)).toEqual(['arg-count']);
  });

  it('keeps unevaluable-here for a clause whose first reason is not fn-arity', () => {
    const source = 'user.getInternalProperty("status") == String.substring(user.department, 0)';
    expect(lintUnevaluable(createDoc(source))).toMatchObject([
      { code: 'unevaluable-here', data: { reasonCode: 'unknown-fn' } },
    ]);
  });

  it('reports nothing for a source that does not parse', () => {
    expect(lintArgCounts(createDoc('String.substring(user.a'))).toEqual([]);
  });
});

describe('lintArgTypes', () => {
  it('reports a known type in the wrong slot, spanning the argument', () => {
    const source = 'String.startsWith(user.level, "4")';
    expect(lintArgTypes(createDoc(source), { schema })).toEqual([
      {
        code: 'arg-type-mismatch',
        severity: 'warning',
        span: [18, 28],
        data: { function: 'String.startsWith', index: 0, expected: 'string', actual: 'number' },
      },
    ]);
  });

  it.each([
    ['String.substring(user.department, "0", 2) == "x"', 1, 'number', 'string'],
    ['Arrays.size(user.department) > 1', 0, 'array', 'string'],
    ['isMemberOfAnyGroup("00gFAKE0000000000001", 42)', 1, 'string', 'number'],
    ['String.stringSwitch(user.department, "d", "k", 3) == "x"', 3, 'string', 'number'],
    ['String.len(String.len(user.department)) > 1', 0, 'string', 'number'],
  ])('reports %s', (source, index, expected, actual) => {
    const [finding] = lintArgTypes(createDoc(source), { schema });
    expect(finding).toMatchObject({ code: 'arg-type-mismatch', data: { index, expected, actual } });
  });

  it.each([
    'String.startsWith(user.department, "4")',
    'String.substring(user.department, 0, 2) == "x"',
    // `any` slot: Arrays.contains takes an item of any type.
    'Arrays.contains(user.roles, 42)',
    'Arrays.contains(user.roles, "admin")',
    // A refused call is left to refused-function.
    'Convert.toInt(42) > 1',
  ])('reports nothing for %s', (source) => {
    expect(lintArgTypes(createDoc(source), { schema })).toEqual([]);
  });

  it('is silent on an unknown type: no schema, an untyped attribute, null, an island', () => {
    for (const source of [
      'String.startsWith(user.unknownAttr, "4")',
      'String.startsWith(null, "4")',
      'String.startsWith(app.name, "4")',
      'Arrays.size(user.unknownAttr) > 1',
    ]) {
      expect(lintArgTypes(createDoc(source), { schema })).toEqual([]);
    }
    expect(lintArgTypes(createDoc('String.startsWith(user.level, "4")'), {})).toEqual([]);
  });
});
