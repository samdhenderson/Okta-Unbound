/**
 * @module shared/rules/builder/lint/groupRefs.test
 * @description Pins `name-based-group-reference`: every name-taking form is
 * reported and id forms are not; without a group list the count is withheld
 * with its reason; with one, the matched ids are stated (case-sensitively,
 * regex through the bounded engine) and the pin-to-ids fix is offered only
 * when exact. A pinned condition parses and evaluates the same as the original
 * for users inside and outside the matched groups.
 */

import { describe, expect, it } from 'vitest';
import { tryEvaluateRuleExpressionDetailed, type RuleGroupContext } from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import { createDoc, editDoc } from '../document';
import { lintGroupNameReferences } from './groupRefs';
import type { Finding, LintContext } from './types';

const groups = [
  { id: '00gFAKE0000000000001', name: 'Eng Platform' },
  { id: '00gFAKE0000000000002', name: 'Eng Data' },
  { id: '00gFAKE0000000000003', name: 'Sales' },
  { id: '00gFAKE0000000000004', name: 'sales' },
  { id: '00gFAKE0000000000005', name: 'Shared' },
  { id: '00gFAKE0000000000006', name: 'Shared' },
] as const;

const ctx: LintContext = { groups };

const user: OktaUser = {
  id: '00uFAKEuser00001',
  status: 'ACTIVE',
  profile: {
    login: 'user@example.com',
    firstName: 'Fake',
    lastName: 'User',
    email: 'user@example.com',
  },
};

/** The source a fix produces. */
function applied(source: string, finding: Finding): string {
  if (!finding.fix) throw new Error('finding has no fix');
  const edit = editDoc(createDoc(source), finding.fix.patches);
  if (!edit.ok) throw new Error('fix refused');
  return edit.doc.source;
}

/** Membership lists that put the fake user in each group alone, and in none. */
const memberships: RuleGroupContext[] = [[], ...groups.map((group) => [group])];

/** The one finding for a source, narrowed to its code. */
function only(source: string, context: LintContext = ctx) {
  const findings = lintGroupNameReferences(createDoc(source), context);
  expect(findings).toHaveLength(1);
  const [finding] = findings;
  if (finding.code !== 'name-based-group-reference') throw new Error('unexpected code');
  return finding;
}

describe('lintGroupNameReferences', () => {
  it('ignores the id forms', () => {
    const doc = createDoc(
      'isMemberOfGroup("00gFAKE0000000000001") or isMemberOfAnyGroup("00gFAKE0000000000002")',
    );
    expect(lintGroupNameReferences(doc, ctx)).toEqual([]);
  });

  it('withholds the count without a group list', () => {
    const finding = only('isMemberOfGroupName("Sales")', {});
    expect(finding).toMatchObject({
      severity: 'warning',
      span: [0, 28],
      data: { function: 'isMemberOfGroupName', match: { counted: false, reason: 'no-group-list' } },
    });
    expect(finding.fix).toBeUndefined();
  });

  it('withholds the count for a non-literal argument', () => {
    const finding = only('isMemberOfGroupName(user.department)');
    expect(finding.data.match).toEqual({ counted: false, reason: 'non-literal-argument' });
    expect(finding.fix).toBeUndefined();
  });

  it('withholds the count when the regex engine declines the pattern', () => {
    const finding = only('isMemberOfGroupNameRegex("(?<=x)Eng")');
    expect(finding.data.match).toEqual({ counted: false, reason: 'regex-declined' });
    expect(finding.fix).toBeUndefined();
  });

  it.each([
    [
      'isMemberOfGroupName("Sales")',
      ['00gFAKE0000000000003'],
      'isMemberOfGroup("00gFAKE0000000000003")',
    ],
    [
      'isMemberOfGroupNameStartsWith("Eng ")',
      ['00gFAKE0000000000001', '00gFAKE0000000000002'],
      'isMemberOfAnyGroup("00gFAKE0000000000001", "00gFAKE0000000000002")',
    ],
    [
      'isMemberOfGroupNameContains("ales")',
      ['00gFAKE0000000000003', '00gFAKE0000000000004'],
      'isMemberOfAnyGroup("00gFAKE0000000000003", "00gFAKE0000000000004")',
    ],
    [
      'isMemberOfGroupNameRegex("Eng D.*")',
      ['00gFAKE0000000000002'],
      'isMemberOfGroup("00gFAKE0000000000002")',
    ],
    [
      'isMemberOfAnyGroupName("Sales", "Eng Data")',
      ['00gFAKE0000000000002', '00gFAKE0000000000003'],
      'isMemberOfAnyGroup("00gFAKE0000000000002", "00gFAKE0000000000003")',
    ],
  ])('pins %s to the groups it matches today', (source, groupIds, pinned) => {
    const finding = only(source);
    expect(finding.data.match).toEqual({ counted: true, groupIds });
    expect(finding.fix?.code).toBe('pin-to-group-ids');
    const fixed = applied(source, finding);
    expect(fixed).toBe(pinned);
    for (const membership of memberships) {
      expect(tryEvaluateRuleExpressionDetailed(fixed, user, membership)).toEqual(
        tryEvaluateRuleExpressionDetailed(source, user, membership),
      );
    }
  });

  it('pins inside a larger condition and keeps the rest byte for byte', () => {
    const source = 'user.login != "" AND NOT isMemberOfGroupName("Sales")';
    const fixed = applied(source, only(source));
    expect(fixed).toBe('user.login != "" AND NOT isMemberOfGroup("00gFAKE0000000000003")');
    for (const membership of memberships) {
      expect(tryEvaluateRuleExpressionDetailed(fixed, user, membership)).toEqual(
        tryEvaluateRuleExpressionDetailed(source, user, membership),
      );
    }
  });

  it('states the matches but offers no pin when an exact name names several groups', () => {
    const finding = only('isMemberOfGroupName("Shared")');
    expect(finding.data.match).toEqual({
      counted: true,
      groupIds: ['00gFAKE0000000000005', '00gFAKE0000000000006'],
    });
    expect(finding.fix).toBeUndefined();
  });

  it('states zero matches and offers no pin', () => {
    const finding = only('isMemberOfGroupNameStartsWith("Nobody")');
    expect(finding.data.match).toEqual({ counted: true, groupIds: [] });
    expect(finding.fix).toBeUndefined();
  });
});
