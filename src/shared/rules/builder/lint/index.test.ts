/**
 * @module shared/rules/builder/lint/index.test
 * @description Pins how `lint` assembles the families: with an empty context
 * only the context-free lints speak; an unparseable source gets its parse
 * finding and the envelope checks and nothing that reads the tree; spanned
 * findings come in source order, whole-rule findings after.
 */

import { describe, expect, it } from 'vitest';
import type { OktaUserProfileSchema } from '../../../schemas/okta';
import type { FormattedRule } from '../../../types';
import { createDoc } from '../document';
import { lint, type LintContext } from './index';

const schema: OktaUserProfileSchema = {
  definitions: { base: { properties: { department: { type: 'string' } } } },
};

const rules: FormattedRule[] = [
  {
    id: '0prFAKE1',
    name: 'Taken',
    status: 'ACTIVE',
    condition: 'user.departmnt == "x"',
    conditionExpression: 'user.departmnt == "x"',
    groupIds: ['00gFAKE0000000000001'],
    userAttributes: [],
    created: '2026-01-01T00:00:00.000Z',
    lastUpdated: '2026-01-01T00:00:00.000Z',
  },
];

const full: LintContext = {
  schema,
  rules,
  groups: [{ id: '00gFAKE0000000000002', name: 'Eng' }],
  envelope: { name: 'Taken', groupIds: [] },
};

const SOURCE = 'isMemberOfGroupName("Eng") and user.departmnt == "x" and Time.now() == "y"';

describe('lint', () => {
  it('runs only the context-free lints with an empty context', () => {
    expect(lint(createDoc(SOURCE), {}).map((finding) => finding.code)).toEqual([
      'name-based-group-reference',
      'refused-function',
    ]);
  });

  it('orders spanned findings by position, then whole-rule findings', () => {
    expect(lint(createDoc(SOURCE), full).map((finding) => finding.code)).toEqual([
      'name-based-group-reference',
      'unknown-attribute',
      'refused-function',
      'name-taken',
      'targets-none',
    ]);
  });

  it('reports a duplicate whole-rule finding after the spanned ones', () => {
    const codes = lint(createDoc('user.departmnt == "x"'), full).map((finding) => finding.code);
    expect(codes).toEqual([
      'unknown-attribute',
      'duplicate-condition',
      'name-taken',
      'targets-none',
    ]);
  });

  it('gives an unparseable source only its parse finding and the envelope checks', () => {
    const codes = lint(createDoc('user.departmnt = "x"'), full).map((finding) => finding.code);
    expect(codes).toEqual(['parse-error', 'name-taken', 'targets-none']);
  });
});
