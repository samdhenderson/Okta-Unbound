/**
 * @module sidepanel/components/rules/builder/preview/previewFixtures
 * @description Fake preview data for the preview's stories and tests: users, outcomes in
 * the states the section renders, an impact block, and pinned-user verdicts decided by the
 * real qualification engine.
 *
 * @remarks
 * - Every id is a `…FAKE…` placeholder and every address is at `example.com`.
 *
 * @see docs/rule-builder.md
 */
import type { FormattedRule, OktaUser, UserStatus } from '../../../../../shared/types';
import { assessRuleForUser } from '../../../../../shared/membership/qualification';
import type { MembershipChange } from '../../../../../shared/rules/builder/preview/previewInputs';
import type { VerbCost } from '../../../../selection/verbs/types';
import { GROUP_SCOPE_QUOTE, type ScopeGroup } from '../../../../hooks/useGroupScopedPreview';
import type { PreviewOutcome, ScopeCoverage, StepDownShown, TargetTiles } from './previewOutcome';
import type { PreviewImpact } from './impactModel';
import type { PinnedUserView } from './usePinnedUserCheck';
import { PINNED_USER_QUOTE } from './usePinnedUserCheck';

/** The target group. */
export const FAKE_GROUP = '00gFAKE0000000000001';
/** A second group the condition does not name. */
export const FAKE_OTHER_GROUP = '00gFAKE0000000000002';

/** Names for the fake group ids. */
export const fakeGroupName = (id: string): string | undefined =>
  ({ [FAKE_GROUP]: 'Engineering – All', [FAKE_OTHER_GROUP]: 'Contractors' })[id];

/** The draft condition the fixtures were decided against. */
export const FAKE_EXPRESSION = 'user.department == "Engineering"';

const FIRST = ['Ada', 'Grace', 'Alan', 'Edsger', 'Barbara', 'Donald', 'Frances', 'Ken'];

/** A fake user; `department` drives the ledger's verdict. */
export function fakeUser(n: number, department = 'Engineering', status: UserStatus = 'ACTIVE') {
  const first = FIRST[n % FIRST.length] ?? 'Fake';
  return {
    id: `00uFAKE${String(n).padStart(13, '0')}`,
    status,
    profile: {
      login: `${first.toLowerCase()}.user${n}@example.com`,
      email: `${first.toLowerCase()}.user${n}@example.com`,
      firstName: first,
      lastName: `Example${n}`,
      department,
    },
  } satisfies OktaUser;
}

/** The edited rule. */
export const fakeRule: FormattedRule = {
  id: '0prFAKE0000000000001',
  name: 'Engineering – Auto-assign by department',
  status: 'ACTIVE',
  condition: 'department == "Engineering"',
  conditionExpression: FAKE_EXPRESSION,
  groupIds: [FAKE_GROUP],
  groupNames: ['Engineering – All'],
  allGroupNamesMap: { [FAKE_GROUP]: 'Engineering – All' },
  userAttributes: ['department'],
  created: '2026-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-01T14:30:00.000Z',
};

/** What **Preview** spends for the fake condition. */
export const fakePreviewQuote: VerbCost = {
  requests: 0,
  walks: [
    { kind: 'user-search', count: 1 },
    { kind: 'membership', count: 1 },
    { kind: 'group-rule', count: 1 },
  ],
  writes: 0,
};

/** What walking a scope group spends. */
export const fakeScopeQuote = GROUP_SCOPE_QUOTE;

/** The group a scoped preview reads. */
export const fakeScopeGroup: ScopeGroup = { id: '00gFAKE0000000000003', name: 'Sales – EMEA' };

/** A live group search over two fake groups, for the scope picker. */
export async function fakeSearchGroups(query: string) {
  const groups = [
    { ...fakeScopeGroup, type: 'OKTA_GROUP' },
    { id: '00gFAKE0000000000004', name: 'Sales – Americas', type: 'OKTA_GROUP' },
  ];
  return groups.filter((g) => g.name.toLowerCase().includes(query.toLowerCase()));
}

const pending = { state: 'withheld', reason: 'status-scope-unverified' } as const;

/** Status scope pending: matches stated, everything below withheld. The state today. */
export const outcomeScopePending: PreviewOutcome = {
  coverage: {
    origin: 'search',
    checked: 1204,
    candidatesComplete: true,
    exclusionsComplete: true,
    groupNamesOverCap: false,
    scope: null,
  },
  stepDown: {
    matches: { state: 'known', n: 312 },
    unevaluable: { state: 'known', n: 0, reasons: [] },
    notInStatusScope: pending,
    excluded: pending,
    wouldBe: pending,
    customType: { state: 'withheld', reason: 'default-user-type-not-read' },
  },
  targets: [{ groupId: FAKE_GROUP, wouldBe: pending, gain: pending, lose: pending }],
  changed: { sample: [], total: pending },
  sampleUsers: new Map(),
};

const changes: MembershipChange[] = Array.from({ length: 20 }, (_, i) => ({
  userId: fakeUser(i + 1).id,
  groupId: FAKE_GROUP,
  change: i < 18 ? 'join' : 'leave',
}));
const sampleUsers = new Map<string, OktaUser>(
  changes.map((change, i) => [
    change.userId,
    fakeUser(i + 1, change.change === 'join' ? 'Engineering' : 'Sales'),
  ]),
);

const verifiedSteps: StepDownShown = {
  matches: { state: 'known', n: 312 },
  unevaluable: { state: 'known', n: 0, reasons: [] },
  notInStatusScope: { state: 'known', n: 14 },
  excluded: { state: 'known', n: 2 },
  wouldBe: { state: 'known', n: 296 },
  customType: { state: 'withheld', reason: 'default-user-type-not-read' },
};

const verifiedTarget: TargetTiles = {
  groupId: FAKE_GROUP,
  wouldBe: { state: 'known', n: 296 },
  gain: { state: 'known', n: 41 },
  lose: { state: 'known', n: 4, undetermined: ['membership-attribution-unknown'] },
};

/** Every fact verified: the full arithmetic, and a sample of 20 of 45 changes. */
export const outcomeVerified: PreviewOutcome = {
  coverage: outcomeScopePending.coverage,
  stepDown: verifiedSteps,
  targets: [verifiedTarget],
  changed: { sample: changes, total: { state: 'known', n: 45 } },
  sampleUsers,
};

/** Some users could not be evaluated: matches split, everything below withheld. */
export const outcomeUnevaluable: PreviewOutcome = {
  ...outcomeScopePending,
  stepDown: {
    ...outcomeScopePending.stepDown,
    unevaluable: { state: 'known', n: 37, reasons: [{ reason: 'field-not-fetched', n: 37 }] },
    notInStatusScope: { state: 'withheld', reason: 'unevaluable-rows' },
    excluded: { state: 'withheld', reason: 'unevaluable-rows' },
    wouldBe: { state: 'withheld', reason: 'unevaluable-rows' },
  },
};

const scope = (over: Partial<ScopeCoverage> = {}): ScopeCoverage => ({
  group: fakeScopeGroup,
  memberCount: 1240,
  mode: 'full',
  stop: 'finished',
  ...over,
});

/**
 * A finished walk of Sales – EMEA, whole profiles held, the status scope
 * verified: "Of the 1,240 members of Sales – EMEA, 312 match." The target's
 * roster is not held, so its joiners withhold; leavers always do.
 */
export const outcomeScoped: PreviewOutcome = {
  coverage: {
    origin: 'group-scope',
    checked: 1240,
    candidatesComplete: true,
    exclusionsComplete: true,
    scope: scope(),
    groupNamesOverCap: false,
  },
  stepDown: verifiedSteps,
  targets: [
    {
      groupId: FAKE_GROUP,
      wouldBe: verifiedSteps.wouldBe,
      gain: { state: 'withheld', reason: 'members-not-read' },
      lose: { state: 'withheld', reason: 'rule-credit-not-read' },
    },
  ],
  changed: { sample: [], total: { state: 'withheld', reason: 'members-not-read' } },
  sampleUsers: new Map(),
};

const stopped = { state: 'withheld', reason: 'population-incomplete' } as const;

/** A walk of a large group, projected, cancelled at 4,000 members: no totals. */
export const outcomeScopeCancelled: PreviewOutcome = {
  coverage: {
    origin: 'group-scope',
    checked: 4000,
    candidatesComplete: false,
    exclusionsComplete: true,
    groupNamesOverCap: false,
    scope: scope({ memberCount: 18_400, mode: 'projected', stop: 'cancelled' }),
  },
  stepDown: {
    matches: stopped,
    unevaluable: stopped,
    notInStatusScope: stopped,
    excluded: stopped,
    wouldBe: stopped,
    customType: stopped,
  },
  targets: [
    {
      groupId: FAKE_GROUP,
      wouldBe: stopped,
      gain: stopped,
      lose: { state: 'withheld', reason: 'rule-credit-not-read' },
    },
  ],
  changed: { sample: [], total: stopped },
  sampleUsers: new Map(),
};

/** The one-hop impact on the target group. */
export const fakeImpact: PreviewImpact = {
  groups: [
    {
      groupId: FAKE_GROUP,
      pushApps: {
        state: 'known',
        items: [
          { id: '0oaFAKE0000000000001', name: 'Slack' },
          { id: '0oaFAKE0000000000002', name: 'GitHub Enterprise' },
        ],
      },
      otherRules: {
        state: 'known',
        items: [
          { id: '0prFAKE0000000000002', name: 'Engineering – Contractors', status: 'INACTIVE' },
        ],
      },
    },
  ],
  snapshotAt: Date.parse('2026-10-02T09:00:00.000Z'),
};

/** No impact block (a new rule with no targets). */
export const noImpact: PreviewImpact = { groups: [], snapshotAt: null };

/** The pinned user, decided by the real engine against the fake draft. */
export function pinnedVerdict(department: string): NonNullable<PinnedUserView> {
  const user = fakeUser(0, department);
  const draft = { ...fakeRule, conditionExpression: FAKE_EXPRESSION };
  return {
    kind: 'verdict',
    name: `${user.profile.firstName} ${user.profile.lastName}`,
    user,
    groupContext: [],
    verdict: assessRuleForUser(draft, { user, groupContext: [] }),
    statusScope: 'in',
  };
}

/** The pinned user before it is checked. */
export const pinnedOffer: NonNullable<PinnedUserView> = {
  kind: 'offer',
  name: 'Ada Example0',
  quote: PINNED_USER_QUOTE,
};
