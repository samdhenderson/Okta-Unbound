/**
 * @module shared/rules/builder/lint/operands.test
 * @description Pins the tree-driven operand lints: `compare-type-mismatch`
 * fires on any two value nodes with known, different types, is silent when
 * either side is `unknown`, and leaves a comparison the schema lints report to
 * them; `source-outside-surface` names the identifier of a read from outside
 * the group-rule surface's sources.
 */

import { describe, expect, it } from 'vitest';
import type { OktaUserProfileSchema } from '../../../schemas/okta';
import { createDoc } from '../document';
import { lint } from './index';
import { lintCompareTypes, lintOutsideSources } from './operands';

const schema: OktaUserProfileSchema = {
  definitions: {
    base: {
      properties: {
        department: { type: 'string' },
        level: { type: 'integer' },
        isContractor: { type: 'boolean' },
      },
    },
    custom: { properties: { roles: { type: 'array' } } },
  },
};

describe('lintCompareTypes', () => {
  it('reports two value nodes of known, different types, spanning the comparison', () => {
    const source = 'user.department == "x" and String.len(user.department) == "3"';
    expect(lintCompareTypes(createDoc(source), { schema })).toEqual([
      {
        code: 'compare-type-mismatch',
        severity: 'warning',
        span: [27, source.length],
        data: { operator: 'eq', left: 'number', right: 'string' },
      },
    ]);
  });

  it.each([
    ['String.toLowerCase(user.department) > 3', 'gt', 'string', 'number'],
    ['Arrays.size(user.roles) == true', 'eq', 'number', 'boolean'],
    ['user.level == user.department', 'eq', 'number', 'string'],
    ['user.isContractor == "yes"', 'eq', 'boolean', 'string'],
    ['user.department < 3', 'lt', 'string', 'number'],
  ])('reports %s', (source, operator, left, right) => {
    expect(lintCompareTypes(createDoc(source), { schema })).toMatchObject([
      { code: 'compare-type-mismatch', data: { operator, left, right } },
    ]);
  });

  it.each([
    'user.department == "x"',
    'String.len(user.department) > 3',
    'user.level >= 2',
    'Arrays.size(user.roles) == Arrays.size(user.roles)',
  ])('reports nothing for matching types: %s', (source) => {
    expect(lintCompareTypes(createDoc(source), { schema })).toEqual([]);
  });

  it('is silent when either side is unknown', () => {
    for (const source of [
      'user.unknownAttr == 3',
      'user.department != null',
      'app.name == 3',
      'user.getInternalProperty("status") == 3',
    ]) {
      expect(lintCompareTypes(createDoc(source), { schema })).toEqual([]);
    }
    expect(lintCompareTypes(createDoc('user.level == "x"'), {})).toEqual([]);
  });

  it('leaves an attribute-versus-literal mismatch to the schema lints', () => {
    for (const source of [
      'user.level == "42"',
      'user.department == 42',
      'user.isContractor == "true"',
      'user.department == true',
      'user.roles == "admin"',
    ]) {
      expect(lintCompareTypes(createDoc(source), { schema })).toEqual([]);
    }
    expect(lint(createDoc('user.level == "42"'), { schema }).map((f) => f.code)).toEqual([
      'number-string-mismatch',
    ]);
  });

  it('still reports an outer comparison around an inner one the schema lints report', () => {
    const source = '(user.department == 1) == "x"';
    expect(lintCompareTypes(createDoc(source), { schema })).toMatchObject([
      { code: 'compare-type-mismatch', span: [0, source.length], data: { left: 'boolean' } },
    ]);
  });
});

describe('lintOutsideSources', () => {
  it('reports a read from app, naming the source', () => {
    const source = 'user.department == "x" and app.name == "y"';
    expect(lintOutsideSources(createDoc(source))).toEqual([
      {
        code: 'source-outside-surface',
        severity: 'danger',
        span: [27, 35],
        data: { source: 'app' },
      },
    ]);
  });

  it('reports session and any other identifier the surface does not read', () => {
    const codes = lintOutsideSources(createDoc('session.id == "x" or appuser["email"] == "y"'));
    expect(
      codes.map((finding) => finding.code === 'source-outside-surface' && finding.data),
    ).toEqual([{ source: 'session' }, { source: 'appuser' }]);
  });

  it.each([
    'user.department == "x"',
    'user["cost center"] == "x"',
    // Not an outside-source read: a nested path and a bare identifier are other islands.
    'user.a.b == "x"',
    'foo == "x"',
  ])('reports nothing for %s', (source) => {
    expect(lintOutsideSources(createDoc(source))).toEqual([]);
  });

  it('reports nothing for a source that does not parse', () => {
    expect(lintOutsideSources(createDoc('app.name =='))).toEqual([]);
  });
});
