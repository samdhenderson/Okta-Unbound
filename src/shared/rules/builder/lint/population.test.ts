/**
 * @module shared/rules/builder/lint/population.test
 * @description Pins the data-backed lints over fixture populations: case
 * variants are counted exactly over the held users with their scope named, and
 * fixed by the Aa edit; none are reported when every value matches or differs;
 * zero matches are stated only from a population complete for the clause's
 * question — a finished group walk, or complete candidates for a clause reached through
 * `or` alone — and never from a partial one. Both are silent without a
 * population, or with one read for other text. Fakes only.
 */

import { describe, expect, it } from 'vitest';
import type { OktaUser } from '../../../types';
import { createDoc, editDoc } from '../document';
import { lintCaseVariants, lintZeroMatches } from './population';
import type { FindingOf, HeldPopulation, LintContext } from './types';

function user(n: number, department: string | null, title = 'Engineer'): OktaUser {
  return {
    id: `00uFAKE${String(n).padStart(13, '0')}`,
    status: 'ACTIVE',
    profile: {
      login: `user${n}@example.com`,
      email: `user${n}@example.com`,
      firstName: 'Fake',
      lastName: `User${n}`,
      ...(department === null ? {} : { department }),
      title,
    },
  };
}

const ORG: OktaUser[] = [
  user(1, 'Engineering'),
  user(2, 'Engineering'),
  user(3, 'engineering'),
  user(4, 'ENGINEERING'),
  user(5, 'engineering'),
  user(6, 'Sales'),
  user(7, null),
];

const GROUP_NAME = 'Fake Group';

const scan = (users: OktaUser[], complete = true): LintContext => ({
  population: { users, source: 'group-scope', groupName: GROUP_NAME, complete, expression: null },
});

const candidates = (users: OktaUser[], expression: string, complete = true): LintContext => ({
  population: { users, source: 'candidates', complete, expression } satisfies HeldPopulation,
});

describe('lintCaseVariants', () => {
  const SOURCE = 'user.department == "Engineering"';

  it('names each other spelling and its count, over a finished group walk', () => {
    const doc = createDoc(SOURCE);
    const [finding, ...rest] = lintCaseVariants(doc, scan(ORG)) as FindingOf<'case-variants'>[];
    expect(rest).toEqual([]);
    expect(finding.code).toBe('case-variants');
    expect(finding.span).toEqual([0, SOURCE.length]);
    expect(finding.data).toEqual({
      attribute: 'department',
      literal: 'Engineering',
      exact: 2,
      variants: [
        { value: 'engineering', count: 2 },
        { value: 'ENGINEERING', count: 1 },
      ],
      scope: { kind: 'group', users: 7, groupName: GROUP_NAME },
    });
  });

  it('fixes by folding case, and the fixed clause catches every variant', () => {
    const doc = createDoc(SOURCE);
    const [finding] = lintCaseVariants(doc, scan(ORG));
    expect(finding.fix?.code).toBe('ignore-case');
    const fixed = editDoc(doc, finding.fix?.patches ?? []);
    if (!fixed.ok) throw new Error('fix did not apply');
    expect(fixed.doc.source).toBe('String.toLowerCase(user.department) == "engineering"');
    expect(lintCaseVariants(fixed.doc, scan(ORG))).toEqual([]);
  });

  it('states a partial group walk and candidates as their own scopes', () => {
    const doc = createDoc(SOURCE);
    const [partial] = lintCaseVariants(doc, scan(ORG, false)) as FindingOf<'case-variants'>[];
    expect(partial.data.scope).toEqual({ kind: 'group-partial', users: 7, groupName: GROUP_NAME });
    const [checked] = lintCaseVariants(
      doc,
      candidates(ORG.slice(0, 3), SOURCE),
    ) as FindingOf<'case-variants'>[];
    expect(checked.data.scope).toEqual({ kind: 'candidates', users: 3 });
    expect(checked.data.variants).toEqual([{ value: 'engineering', count: 1 }]);
  });

  it('counts a user held twice once', () => {
    const doc = createDoc(SOURCE);
    const [finding] = lintCaseVariants(doc, scan([...ORG, ORG[2]])) as FindingOf<'case-variants'>[];
    expect(finding.data.variants[0]).toEqual({ value: 'engineering', count: 2 });
  });

  it('reports nothing when no held value differs only in case', () => {
    const users = [user(1, 'Engineering'), user(2, 'Sales'), user(3, null)];
    expect(lintCaseVariants(createDoc(SOURCE), scan(users))).toEqual([]);
  });

  it('reads only a case-sensitive string ==', () => {
    for (const source of [
      'user.department != "Engineering"',
      'String.toLowerCase(user.department) == "engineering"',
      'String.startsWith(user.department, "Eng")',
    ]) {
      expect(lintCaseVariants(createDoc(source), scan(ORG))).toEqual([]);
    }
  });

  it('is silent without a population, or with one read for other text', () => {
    const doc = createDoc(SOURCE);
    expect(lintCaseVariants(doc, {})).toEqual([]);
    expect(lintCaseVariants(doc, { population: null })).toEqual([]);
    expect(lintCaseVariants(doc, candidates(ORG, 'user.department == "Sales"'))).toEqual([]);
  });
});

describe('lintZeroMatches', () => {
  it('names each clause no member of a finished group walk matches', () => {
    const source = 'user.department == "Engineering" and user.title == "Director"';
    const findings = lintZeroMatches(createDoc(source), scan(ORG));
    expect(findings).toEqual([
      {
        code: 'zero-matches',
        severity: 'warning',
        span: [37, source.length],
        data: { scope: { kind: 'group', users: 7, groupName: GROUP_NAME } },
      },
    ]);
  });

  it('says nothing from a group walk that did not finish', () => {
    const doc = createDoc('user.title == "Director"');
    expect(lintZeroMatches(doc, scan(ORG, false))).toEqual([]);
  });

  it('answers from complete candidates only for a clause reached through `or` alone', () => {
    const anyOf = 'user.department == "Engineering" or user.title == "Director"';
    expect(lintZeroMatches(createDoc(anyOf), candidates(ORG, anyOf))).toEqual([
      {
        code: 'zero-matches',
        severity: 'warning',
        span: [36, anyOf.length],
        data: { scope: { kind: 'candidates', users: 7 } },
      },
    ]);
    // Under `and`, the candidates bound the whole condition, not the clause.
    const allOf = 'user.department == "Engineering" and user.title == "Director"';
    expect(lintZeroMatches(createDoc(allOf), candidates(ORG, allOf))).toEqual([]);
    // Under a negation, a clause's matches are not the condition's.
    const negated = '!(user.title == "Director" or user.title == "VP")';
    expect(lintZeroMatches(createDoc(negated), candidates(ORG, negated))).toEqual([]);
  });

  it('says nothing from candidates that did not all arrive', () => {
    const source = 'user.title == "Director"';
    expect(lintZeroMatches(createDoc(source), candidates(ORG, source, false))).toEqual([]);
  });

  it('says nothing for a clause the evaluator cannot decide for some user', () => {
    const doc = createDoc('isMemberOfGroup("00gFAKE0000000000001")');
    expect(lintZeroMatches(doc, scan(ORG))).toEqual([]);
  });

  it('is silent without a population, or with one read for other text', () => {
    const doc = createDoc('user.title == "Director"');
    expect(lintZeroMatches(doc, {})).toEqual([]);
    expect(lintZeroMatches(doc, candidates(ORG, 'user.title == "VP"'))).toEqual([]);
  });
});
