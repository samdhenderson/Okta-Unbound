/**
 * @module guide/chapters/groups/fixtures
 * @description The Groups chapter's demo-org fixtures: the three groups its scenes follow, the rule that feeds the hero group, and its member-source split.
 * @see docs/guide.md
 */
import type { GroupSummary } from '../../../shared/types';
import type { MemberSourceBreakdown } from '../../../shared/membership/groupSource';
import { toGroupSummary } from '../../../sidepanel/components/groups/groupSummary';
import { annotateGroupsWithRuleCounts } from '../../../shared/rules/groupRuleIndex';
import { DEMO_HERO_GROUP_ID, currentGroups, demoRules } from '../../../sidepanel/demo/snapshot';
import { GROUP } from '../../../sidepanel/demo/memberships';
import { fakeId } from '../../../sidepanel/demo/org';

/** The demo org's groups, with each one's feeding and referencing rule counts. */
const groups: GroupSummary[] = annotateGroupsWithRuleCounts(
  currentGroups().map(toGroupSummary),
  demoRules.map((r) => ({
    groupIds: r.actions?.assignUserToGroups?.groupIds ?? [],
    conditionExpression: r.conditions?.expression?.value,
  })),
);

const groupById = (id: string): GroupSummary => groups.find((g) => g.id === id)!;

/** The group every scene follows: Engineering - All, fed by one rule. */
export const engineering = groupById(DEMO_HERO_GROUP_ID);
/** An app-mastered group: Salesforce owns the roster, Okta mirrors it. */
const salesforce = groupById(fakeId('00g', GROUP.salesforceSalesUsers));
/** A hand-managed rotation. No rule feeds it. */
const onCall = groupById(fakeId('00g', GROUP.onCallEngineering));

/** The rule that feeds Engineering - All. */
const feedingRule = demoRules.find((r) =>
  r.actions?.assignUserToGroups?.groupIds.includes(DEMO_HERO_GROUP_ID),
)!;

/** Four members added by hand; the rule accounts for everyone else. */
const HAND_ADDED = 4;

/**
 * Engineering - All's member count. The demo org always carries `expand=stats`, so an
 * unread count here is a broken fixture, not a state to paper over with `0`.
 */
const engineeringMembers = ((): number => {
  if (engineering.memberCount === null) {
    throw new Error('Demo fixture: Engineering - All has no member count');
  }
  return engineering.memberCount;
})();

/**
 * Engineering - All's split for a given pair of shares, shaped as the Members
 * pane banks it. The reader scenes pass the settled figures; the show passes
 * the pair mid-count, so the source bar and the notes beneath it read the same
 * numbers on every frame.
 */
export const splitOf = (ruleBased: number, direct: number): MemberSourceBreakdown => ({
  total: ruleBased + direct,
  direct,
  ruleBased,
  unattributed: 0,
  byRule: [{ ruleId: feedingRule.id, ruleName: feedingRule.name, count: ruleBased }],
  byRuleMembers: [
    {
      ruleId: feedingRule.id,
      ruleName: feedingRule.name,
      soleCount: ruleBased,
      oktaAttributedCount: ruleBased,
      clientAttributedCount: 0,
    },
  ],
  multiRuleMembers: 0,
});

/** Engineering - All's analyzed split, as the Members pane banks it. */
export const engineeringSplit: MemberSourceBreakdown = splitOf(
  engineeringMembers - HAND_ADDED,
  HAND_ADDED,
);

export const noop = () => {};

export const listRows: ReadonlyArray<{
  group: GroupSummary;
  breakdown: MemberSourceBreakdown | null;
}> = [
  { group: engineering, breakdown: engineeringSplit },
  { group: salesforce, breakdown: null },
  { group: onCall, breakdown: null },
];
