/**
 * previewOutcome: both preview paths reach one shape, a withheld count names its
 * real cause (a partial walk vs unread excluded groups), and a group scope
 * states joiners only for a target whose whole roster it holds, never claims
 * who leaves, and subtracts an excluded group only from its whole roster.
 * Fakes only.
 */
import { describe, expect, it } from 'vitest';
import type { FormattedRule, OktaUser, UserStatus } from '../../../../../shared/types';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../../../../shared/rules/ruleConditionFacts';
import { stepDown, type PreviewRow } from '../../../../../shared/rules/builder/preview/stepDown';
import type { RulePreviewResult } from '../../../../hooks/useRulePreview';
import type { GroupScopeStop, HeldScope } from '../../../../hooks/useGroupScopedPreview';
import { causeOf, outcomeFromPreview, outcomeFromScope } from './previewOutcome';

const GROUP = '00gFAKE0000000000001';
const EXCLUDED_GROUP = '00gFAKE0000000000009';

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

const match = (n: number, status?: UserStatus): PreviewRow => ({
  user: user(n, status),
  result: { outcome: 'match' },
});
const miss = (n: number): PreviewRow => ({ user: user(n), result: { outcome: 'no-match' } });

const rule = (over: Partial<FormattedRule> = {}): FormattedRule => ({
  id: '0prFAKE0000000000001',
  name: 'Fake rule',
  status: 'ACTIVE',
  condition: '',
  conditionExpression: 'user.department == "Fake"',
  groupIds: [GROUP],
  groupNames: ['Fake group'],
  userAttributes: ['department'],
  created: '2026-01-01T00:00:00.000Z',
  lastUpdated: '2026-01-01T00:00:00.000Z',
  ...over,
});

const scopeVerified: RuleConditionFacts = {
  ...RULE_CONDITION_FACTS,
  defaultStatusScope: {
    ...RULE_CONDITION_FACTS.defaultStatusScope,
    state: { status: 'verified', value: ['ACTIVE'], verifiedOn: '2026-10-01' },
  },
};

describe('causeOf', () => {
  it('names unread excluded groups as the cause when the candidates were whole', () => {
    expect(
      causeOf('population-incomplete', {
        candidatesComplete: true,
        exclusionsComplete: false,
        groupNamesOverCap: false,
      }),
    ).toBe('exclusions-not-read');
  });

  it('names a group name past the cap as the cause, ahead of unread exclusions', () => {
    expect(
      causeOf('population-incomplete', {
        candidatesComplete: false,
        exclusionsComplete: false,
        groupNamesOverCap: true,
      }),
    ).toBe('group-names-over-cap');
    expect(
      causeOf('removal-unverified', {
        candidatesComplete: false,
        exclusionsComplete: true,
        groupNamesOverCap: true,
      }),
    ).toBe('removal-unverified');
  });

  it('keeps a partial candidate walk as the cause', () => {
    expect(
      causeOf('population-incomplete', {
        candidatesComplete: false,
        exclusionsComplete: false,
        groupNamesOverCap: false,
      }),
    ).toBe('population-incomplete');
  });
});

const SCOPE_GROUP = '00gFAKE0000000000003';

function held(rows: readonly PreviewRow[], stop: GroupScopeStop = 'finished'): HeldScope {
  return {
    group: { id: SCOPE_GROUP, name: 'Fake scope' },
    memberCount: rows.length,
    mode: 'full',
    kept: null,
    users: rows.map((row) => row.user),
    stop,
  };
}

describe('outcomeFromScope', () => {
  const rows = [match(1), match(2, 'SUSPENDED'), miss(3)];
  const scopeRoster = new Map([[SCOPE_GROUP, new Set(rows.map((row) => row.user.id))]]);
  const scope = (over: Partial<Parameters<typeof outcomeFromScope>[0]> = {}) =>
    outcomeFromScope({
      rows,
      held: held(rows),
      rosters: scopeRoster,
      rule: rule(),
      facts: scopeVerified,
      ...over,
    });

  it('runs the full arithmetic over the group once the status scope is verified', () => {
    const outcome = scope();
    expect(outcome.coverage).toMatchObject({
      origin: 'group-scope',
      checked: 3,
      candidatesComplete: true,
      scope: { group: { id: SCOPE_GROUP, name: 'Fake scope' }, mode: 'full', stop: 'finished' },
    });
    expect(outcome.stepDown.matches).toEqual({ state: 'known', n: 2 });
    expect(outcome.stepDown.notInStatusScope).toEqual({ state: 'known', n: 1 });
    expect(outcome.stepDown.wouldBe).toEqual({ state: 'known', n: 1 });
  });

  it('states the custom-type count only when the default type and every match type were read (I-058)', () => {
    const typed = (row: PreviewRow, id: string): PreviewRow => ({ ...row, userTypeId: id });
    const typedRows = [
      typed(match(1), 'otyFAKEDEFAULT'),
      typed(match(2, 'SUSPENDED'), 'otyFAKECUSTOM'),
      miss(3),
    ];
    expect(
      scope({ rows: typedRows, held: held(typedRows), defaultUserTypeId: 'otyFAKEDEFAULT' })
        .stepDown.customType,
    ).toEqual({ state: 'known', n: 1 });
    // The default type was not read: withheld, not zero.
    expect(
      scope({ rows: typedRows, held: held(typedRows), defaultUserTypeId: null }).stepDown
        .customType,
    ).toEqual({ state: 'withheld', reason: 'default-user-type-not-read' });
    // A match whose type was not kept: withheld, naming the member read.
    expect(scope({ defaultUserTypeId: 'otyFAKEDEFAULT' }).stepDown.customType).toMatchObject({
      state: 'withheld',
      reason: 'member-user-type-not-read',
    });
  });

  it('withholds joiners for a target whose roster it holds no copy of, and never predicts leavers', () => {
    const outcome = scope();
    expect(outcome.targets).toEqual([
      {
        groupId: GROUP,
        wouldBe: { state: 'known', n: 1 },
        gain: { state: 'withheld', reason: 'members-not-read' },
        lose: { state: 'withheld', reason: 'rule-credit-not-read' },
      },
    ]);
    expect(outcome.changed).toEqual({
      sample: [],
      total: { state: 'withheld', reason: 'members-not-read' },
    });
  });

  it('states joiners within the group when the target roster is held', () => {
    const rosters = new Map([...scopeRoster, [GROUP, new Set<string>()]]);
    const outcome = scope({ rosters });
    expect(outcome.targets[0]?.gain).toEqual({ state: 'known', n: 1 });
    expect(outcome.changed.sample).toEqual([
      { userId: user(1).id, groupId: GROUP, change: 'join' },
    ]);
    expect(outcome.sampleUsers.get(user(1).id)?.id).toBe(user(1).id);
    // A sample is never a total: leavers are not predicted.
    expect(outcome.changed.total).toEqual({ state: 'withheld', reason: 'rule-credit-not-read' });
  });

  it('withholds every population count as exclusions-not-read when an excluded roster is not held', () => {
    const outcome = scope({ rule: rule({ excludedGroupIds: [EXCLUDED_GROUP] }) });
    expect(outcome.stepDown.matches).toEqual({ state: 'withheld', reason: 'exclusions-not-read' });
    expect(outcome.targets[0]?.gain).toEqual({ state: 'withheld', reason: 'exclusions-not-read' });
  });

  it('subtracts an excluded group whose whole roster is held', () => {
    const rosters = new Map([...scopeRoster, [EXCLUDED_GROUP, new Set([user(1).id])]]);
    const outcome = scope({ rule: rule({ excludedGroupIds: [EXCLUDED_GROUP] }), rosters });
    expect(outcome.stepDown.excluded).toEqual({ state: 'known', n: 1 });
    expect(outcome.stepDown.wouldBe).toEqual({ state: 'known', n: 0 });
  });

  it('states only what was read when the walk stopped short', () => {
    const outcome = scope({ held: held(rows, 'capped') });
    expect(outcome.coverage.checked).toBe(3);
    expect(outcome.stepDown.matches).toEqual({
      state: 'withheld',
      reason: 'population-incomplete',
    });
  });
});

describe('outcomeFromPreview', () => {
  it('counts joiners and re-labels the cause of a withheld total', () => {
    const steps = stepDown({
      rows: [match(1)],
      complete: false,
      statusScope: scopeVerified.defaultStatusScope.state,
      excludedUserIds: new Set(),
      defaultUserTypeId: null,
    });
    const result: RulePreviewResult = {
      source: 'search',
      complete: true,
      exclusionsComplete: false,
      groupNamesOverCap: false,
      stepDown: steps,
      targets: [
        {
          groupId: GROUP,
          gainLose: {
            gain: { state: 'withheld', reason: 'population-incomplete' },
            lose: { state: 'withheld', reason: 'population-incomplete' },
          },
        },
      ],
      changed: { sample: [], total: { state: 'withheld', reason: 'population-incomplete' } },
      sampleUsers: new Map(),
      candidates: [],
    };
    const outcome = outcomeFromPreview(result);
    expect(outcome.stepDown.wouldBe).toEqual({ state: 'withheld', reason: 'exclusions-not-read' });
    expect(outcome.changed.total).toEqual({ state: 'withheld', reason: 'exclusions-not-read' });
  });

  it('turns predicted leavers into a count with the members it could not decide', () => {
    const steps = stepDown({
      rows: [match(1)],
      complete: true,
      statusScope: scopeVerified.defaultStatusScope.state,
      excludedUserIds: new Set(),
      defaultUserTypeId: null,
    });
    const outcome = outcomeFromPreview({
      source: 'rosters',
      complete: true,
      exclusionsComplete: true,
      groupNamesOverCap: false,
      stepDown: steps,
      targets: [
        {
          groupId: GROUP,
          gainLose: {
            gain: { state: 'known', userIds: [user(1).id] },
            lose: {
              state: 'predicted',
              leaving: [user(4).id],
              undetermined: [{ userId: user(5).id, reason: 'membership-attribution-unknown' }],
            },
          },
        },
      ],
      changed: { sample: [], total: { state: 'withheld', reason: 'losses-undetermined' } },
      sampleUsers: new Map(),
      candidates: [],
    });
    expect(outcome.targets[0]).toMatchObject({
      gain: { state: 'known', n: 1 },
      lose: { state: 'known', n: 1, undetermined: ['membership-attribution-unknown'] },
    });
  });
});
