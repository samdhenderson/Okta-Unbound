/*
 * stepDown / gainLose: every count is known or withheld with a code, an
 * unevaluable candidate poisons every row below matches, the pending status
 * fact withholds the status row rather than guessing it, and leavers are
 * withheld until the removal fact, Okta's credit and the other rules all allow
 * a prediction. Fakes only (`00uFAKE…`, `0prFAKE…`, `user@example.com`).
 */
import { describe, expect, it } from 'vitest';
import type { RuleMatchOutcome, RuleMatchResult } from '../../../ruleEvaluator';
import type { MemberRuleAttribution } from '../../../membership/memberRuleAttribution';
import type { OktaUser, UserStatus } from '../../../types';
import type { FactState, NonMatchingRemoval } from '../../ruleConditionFacts';
import {
  gainLose,
  stepDown,
  type CurrentMember,
  type GainLoseInput,
  type PreviewRow,
  type StepDownInput,
  type WouldBeMembers,
} from './stepDown';

const RULE = '0prFAKE0000000000001';
const OTHER_RULE = '0prFAKE0000000000002';
const DEFAULT_TYPE = 'otyFAKE00000000DEFLT';
const CUSTOM_TYPE = 'otyFAKE0000000CUSTOM';

const PENDING = { status: 'pending' } as const;
const verified = <T>(value: T): FactState<T> => ({
  status: 'verified',
  value,
  verifiedOn: '2026-10-01',
});

const MATCH: RuleMatchResult = { outcome: 'match' };
const NO_MATCH: RuleMatchResult = { outcome: 'no-match' };

function user(n: number, status: UserStatus = 'ACTIVE'): OktaUser {
  return {
    id: `00uFAKE${String(n).padStart(13, '0')}`,
    status,
    profile: {
      login: `user${n}@example.com`,
      email: `user${n}@example.com`,
      firstName: 'Fake',
      lastName: `User${n}`,
    },
  };
}

const idOf = (n: number): string => user(n).id;

function row(
  n: number,
  result: RuleMatchResult,
  status: UserStatus = 'ACTIVE',
  userTypeId: string | null = DEFAULT_TYPE,
): PreviewRow {
  return userTypeId === null
    ? { user: user(n, status), result }
    : { user: user(n, status), result, userTypeId };
}

function input(overrides: Partial<StepDownInput> = {}): StepDownInput {
  return {
    rows: [],
    complete: true,
    statusScope: verified<readonly UserStatus[]>(['ACTIVE', 'SUSPENDED']),
    excludedUserIds: new Set(),
    defaultUserTypeId: DEFAULT_TYPE,
    ...overrides,
  };
}

describe('stepDown', () => {
  it('walks matches down to would-be members once every fact is in', () => {
    const result = stepDown(
      input({
        rows: [
          row(1, MATCH),
          row(2, MATCH, 'SUSPENDED', CUSTOM_TYPE),
          row(3, MATCH, 'STAGED'),
          row(4, MATCH),
          row(5, NO_MATCH),
        ],
        excludedUserIds: new Set([idOf(4)]),
      }),
    );
    expect(result).toEqual({
      checked: 5,
      matches: { state: 'known', n: 4 },
      unevaluable: { state: 'known', n: 0, reasons: [] },
      notInStatusScope: { state: 'known', n: 1 },
      excluded: { state: 'known', n: 1 },
      wouldBe: { state: 'known', n: 2, userIds: [idOf(1), idOf(2)] },
      customType: { state: 'known', n: 1 },
    });
  });

  it('states zero as a known count, not as an absence', () => {
    const result = stepDown(input({ rows: [row(1, NO_MATCH)] }));
    expect(result.matches).toEqual({ state: 'known', n: 0 });
    expect(result.wouldBe).toEqual({ state: 'known', n: 0, userIds: [] });
    expect(result.excluded).toEqual({ state: 'known', n: 0 });
  });

  it('withholds the status row and everything under it while the status fact is pending', () => {
    const result = stepDown(input({ rows: [row(1, MATCH)], statusScope: PENDING }));
    expect(result.matches).toEqual({ state: 'known', n: 1 });
    expect(result.notInStatusScope).toEqual({
      state: 'withheld',
      reason: 'status-scope-unverified',
    });
    expect(result.excluded).toEqual({ state: 'withheld', reason: 'status-scope-unverified' });
    expect(result.wouldBe).toEqual({ state: 'withheld', reason: 'status-scope-unverified' });
  });

  it('lets one unevaluable candidate poison every row below matches', () => {
    const result = stepDown(
      input({
        rows: [
          row(1, MATCH),
          row(2, { outcome: 'unevaluable', reasonCode: 'operand-type' }),
          row(3, { outcome: 'unevaluable', reasonCode: 'group-membership-fn' }),
          row(4, { outcome: 'unevaluable', reasonCode: 'operand-type' }),
        ],
        statusScope: PENDING,
      }),
    );
    expect(result.matches).toEqual({ state: 'known', n: 1 });
    expect(result.unevaluable).toEqual({
      state: 'known',
      n: 3,
      reasons: [
        { reason: 'operand-type', n: 2 },
        { reason: 'group-membership-fn', n: 1 },
      ],
    });
    // The unevaluable rows outrank the pending fact as the reason.
    for (const below of [result.notInStatusScope, result.excluded, result.wouldBe]) {
      expect(below).toEqual({ state: 'withheld', reason: 'unevaluable-rows' });
    }
  });

  it('withholds every population count when the walk is incomplete, stating only what was checked', () => {
    const result = stepDown(input({ rows: [row(1, MATCH), row(2, NO_MATCH)], complete: false }));
    expect(result.checked).toBe(2);
    for (const count of [
      result.matches,
      result.unevaluable,
      result.notInStatusScope,
      result.excluded,
      result.wouldBe,
      result.customType,
    ]) {
      expect(count).toEqual({ state: 'withheld', reason: 'population-incomplete' });
    }
  });

  it('counts a user listed twice once', () => {
    const result = stepDown(input({ rows: [row(1, MATCH), row(1, MATCH)] }));
    expect(result.checked).toBe(1);
    expect(result.matches).toEqual({ state: 'known', n: 1 });
  });

  it('names the default user type when it was not read, even if a match type is also missing', () => {
    // Retargeted from the single `user-type-not-read` code (I-058): one code per absence.
    // Row 1 carries no type either, so both reads are missing: the default is reported.
    expect(stepDown(input({ rows: [row(1, MATCH)], defaultUserTypeId: null })).customType).toEqual({
      state: 'withheld',
      reason: 'default-user-type-not-read',
    });
  });

  it('names a matching user whose type was not read when the default type was', () => {
    expect(
      stepDown(input({ rows: [row(1, MATCH), row(2, MATCH, 'ACTIVE', null)] })).customType,
    ).toEqual({ state: 'withheld', reason: 'member-user-type-not-read' });
  });

  it('never subtracts custom-type users', () => {
    const result = stepDown(input({ rows: [row(1, MATCH, 'ACTIVE', CUSTOM_TYPE)] }));
    expect(result.customType).toEqual({ state: 'known', n: 1 });
    expect(result.wouldBe).toEqual({ state: 'known', n: 1, userIds: [idOf(1)] });
  });
});

const credited = (...ruleIds: string[]): MemberRuleAttribution => ({
  state: 'rules',
  rules: ruleIds.map((id) => ({ id, name: `Fake rule ${id}` })),
});

function member(n: number, ruleCredit: MemberRuleAttribution): CurrentMember {
  return { userId: idOf(n), ruleCredit };
}

const known = (...ns: number[]): WouldBeMembers => ({
  state: 'known',
  n: ns.length,
  userIds: ns.map(idOf),
});

function gl(overrides: Partial<GainLoseInput> = {}): GainLoseInput {
  return {
    wouldBe: known(1, 2),
    currentMembers: [],
    membersComplete: true,
    ruleId: RULE,
    removal: verified<NonMatchingRemoval>('removed-on-reactivate'),
    otherActiveRuleMatches: (): RuleMatchOutcome => 'no-match',
    ...overrides,
  };
}

describe('gainLose', () => {
  it('asserts joiners as the would-be members not already in the group', () => {
    const result = gainLose(gl({ currentMembers: [member(2, { state: 'no-rules' })] }));
    expect(result.gain).toEqual({ state: 'known', userIds: [idOf(1)] });
  });

  it('withholds both when the would-be members are withheld', () => {
    const result = gainLose(
      gl({ wouldBe: { state: 'withheld', reason: 'status-scope-unverified' } }),
    );
    expect(result).toEqual({
      gain: { state: 'withheld', reason: 'status-scope-unverified' },
      lose: { state: 'withheld', reason: 'status-scope-unverified' },
    });
  });

  it('withholds both when the roster is incomplete', () => {
    const result = gainLose(gl({ membersComplete: false }));
    expect(result).toEqual({
      gain: { state: 'withheld', reason: 'members-incomplete' },
      lose: { state: 'withheld', reason: 'members-incomplete' },
    });
  });

  it.each([
    [PENDING, 'removal-unverified'],
    [
      verified<NonMatchingRemoval>('removed-on-next-user-update'),
      'removal-deferred-to-user-update',
    ],
    [verified<NonMatchingRemoval>('kept'), 'okta-keeps-members'],
  ] as const)(
    'withholds leavers unless removal is verified on reactivate (%o)',
    (removal, reason) => {
      const result = gainLose(gl({ removal, currentMembers: [member(9, credited(RULE))] }));
      expect(result.lose).toEqual({ state: 'withheld', reason });
      expect(result.gain.state).toBe('known');
    },
  );

  it('predicts a leaver only with Okta credit to this rule and no other rule matching', () => {
    const others: Record<string, RuleMatchOutcome> = {
      [idOf(13)]: 'match',
      [idOf(14)]: 'unevaluable',
    };
    const result = gainLose(
      gl({
        currentMembers: [
          member(1, credited(RULE)), // still placed: stays
          member(10, credited(RULE)), // leaves
          member(11, { state: 'no-rules' }), // direct: stays
          member(12, credited(OTHER_RULE)), // another rule's: stays
          member(13, credited(RULE, OTHER_RULE)), // another active rule matches: stays
          member(14, credited(RULE)), // another rule unevaluable: undetermined
          member(15, { state: 'unknown' }), // Okta silent: undetermined
        ],
        otherActiveRuleMatches: (userId) => others[userId] ?? 'no-match',
      }),
    );
    expect(result.lose).toEqual({
      state: 'predicted',
      leaving: [idOf(10)],
      undetermined: [
        { userId: idOf(14), reason: 'rule-unevaluable-after' },
        { userId: idOf(15), reason: 'membership-attribution-unknown' },
      ],
    });
  });

  it('predicts nobody leaving as a known empty list', () => {
    const result = gainLose(gl({ currentMembers: [member(1, credited(RULE))] }));
    expect(result.lose).toEqual({ state: 'predicted', leaving: [], undetermined: [] });
  });
});
