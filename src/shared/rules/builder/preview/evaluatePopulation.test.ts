/*
 * evaluatePopulation: every user is decided by the evaluator, and group
 * rosters become a group list only when they are complete for every group the
 * condition asks about. Fakes only (`00uFAKE…`, `00gFAKE…`, `user@example.com`).
 */
import { describe, expect, it } from 'vitest';
import { parseRuleExpression } from '../../../ruleEvaluator';
import type { OktaUser } from '../../../types';
import {
  evaluatePopulation,
  referencedGroupIds,
  rosterIdsToRead,
  type GroupRosters,
} from './evaluatePopulation';

const G1 = '00gFAKE0000000000001';
const G2 = '00gFAKE0000000000002';

function user(n: number, department?: string): OktaUser {
  return {
    id: `00uFAKE${String(n).padStart(13, '0')}`,
    status: 'ACTIVE',
    profile: {
      login: `user${n}@example.com`,
      email: `user${n}@example.com`,
      firstName: 'Fake',
      lastName: `User${n}`,
      ...(department === undefined ? {} : { department }),
    },
  };
}

function ast(expression: string) {
  const parsed = parseRuleExpression(expression);
  if (!parsed.ok) throw new Error(`fixture must parse: ${expression}`);
  return parsed.ast;
}

const outcomes = (expression: string, users: OktaUser[], rosters?: GroupRosters) =>
  evaluatePopulation(ast(expression), users, rosters).map((row) => row.result.outcome);

describe('evaluatePopulation', () => {
  it('decides each user with the evaluator, in order, keeping the user on the row', () => {
    const users = [user(1, 'Eng'), user(2, 'Sales'), user(3)];
    const rows = evaluatePopulation(ast('user.department == "Eng"'), users);
    expect(rows.map((row) => row.result.outcome)).toEqual(['match', 'no-match', 'no-match']);
    expect(rows[0].user).toBe(users[0]);
    expect(rows[0].userTypeId).toBeUndefined();
  });

  it("carries each user's type.id on the row when the read kept one, and nothing when it did not (I-058)", () => {
    const typed = { ...user(1, 'Eng'), type: { id: 'otyFAKE0000000000001' } } as OktaUser;
    const rows = evaluatePopulation(ast('user.department == "Eng"'), [typed, user(2, 'Eng')]);
    expect(rows[0].userTypeId).toBe('otyFAKE0000000000001');
    expect(rows[1]).not.toHaveProperty('userTypeId');
  });

  it('answers id group functions from complete rosters of every referenced group', () => {
    const users = [user(1), user(2), user(3)];
    const rosters: GroupRosters = new Map([
      [G1, new Set([users[0].id])],
      [G2, new Set([users[1].id])],
    ]);
    expect(outcomes(`isMemberOfAnyGroup("${G1}", "${G2}")`, users, rosters)).toEqual([
      'match',
      'match',
      'no-match',
    ]);
  });

  it('leaves group functions unevaluable when a referenced roster is missing', () => {
    const users = [user(1)];
    const rosters: GroupRosters = new Map([[G1, new Set([users[0].id])]]);
    expect(
      outcomes(`isMemberOfGroup("${G1}") or isMemberOfGroup("${G2}")`, users, rosters),
    ).toEqual(['unevaluable']);
  });

  it('never builds a group list for a name-based group function', () => {
    const users = [user(1)];
    const rosters: GroupRosters = new Map([[G1, new Set([users[0].id])]]);
    expect(
      outcomes(`isMemberOfGroup("${G1}") and isMemberOfGroupName("Fake Group")`, users, rosters),
    ).toEqual(['unevaluable']);
  });

  it('leaves group functions unevaluable without rosters', () => {
    expect(outcomes(`isMemberOfGroup("${G1}")`, [user(1)])).toEqual(['unevaluable']);
  });
});

describe('referencedGroupIds', () => {
  it('collects literal ids from id-based group functions', () => {
    expect(
      [
        ...(referencedGroupIds(ast(`isMemberOfGroup("${G1}") and !isMemberOfAnyGroup("${G2}")`)) ??
          []),
      ].sort(),
    ).toEqual([G1, G2]);
  });

  it('refuses a name-based function or a computed argument', () => {
    expect(referencedGroupIds(ast('isMemberOfGroupNameStartsWith("Fake")'))).toBeNull();
    expect(referencedGroupIds(ast('isMemberOfGroup(user.department)'))).toBeNull();
  });
});

describe('rosterIdsToRead', () => {
  const both = ast(`isMemberOfGroup("${G1}") or isMemberOfAnyGroup("${G2}")`);

  it('names the literal groups other than the scope group', () => {
    expect([...rosterIdsToRead(both, G1, new Map())]).toEqual([G2]);
  });

  it('skips a group whose whole roster is already held', () => {
    expect(
      rosterIdsToRead(both, '00gFAKE0000000000009', new Map([[G2, new Set<string>()]])),
    ).toEqual([G1]);
  });

  it('names none when a group function cannot be answered from id rosters', () => {
    expect(rosterIdsToRead(ast('isMemberOfGroupNameStartsWith("Fake")'), G1, new Map())).toEqual(
      [],
    );
  });
});
