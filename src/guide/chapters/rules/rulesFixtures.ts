/**
 * @module guide/chapters/rules/rulesFixtures
 * @description The Rules chapter's demo data: the rules, the people, the impact summary and the
 * duplicate set every scene reads, all drawn from the demo org.
 * @see docs/guide.md
 */
import { formatRuleForDisplay } from '../../../shared/ruleUtils';
import { findDuplicateSets } from '../../../shared/rules/duplicateSets';
import {
  summarizeRuleImpact,
  toImpactRule,
  type TargetGroupMembers,
} from '../../../shared/membership/ruleImpact';
import type { OktaGroupRule, OktaUser } from '../../../shared/types';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';
import { DEMO_COMPARISON_PAIR, demoUsersById } from '../../../sidepanel/demo/users';
import { currentGroupsById, demoRules } from '../../../sidepanel/demo/snapshot';
import { demoGroupMembers } from '../../../sidepanel/demo/memberships';
import { fakeId } from '../../../sidepanel/demo/org';

export const noop = () => {};

/** Find a demo rule by its ordinal. Every rule the chapter names is authored in the demo org. */
const demoRule = (n: number): OktaGroupRule => {
  const found = demoRules.find((r) => r.id === fakeId('0pr', n));
  if (!found) throw new Error(`Demo rule ${n} is missing`);
  return found;
};

/**
 * The rule the ledger reads.
 *
 * The org's own rules are one or two plain comparisons, which is honest about
 * a real tenant and shows almost nothing of what the ledger does. This one is
 * written for the chapter, out of the same parts a hard rule is made of: a
 * lowercased comparison, a negation, an either-or pair, a substring test, and
 * a group-membership call whose ids the ledger prints as the groups they name.
 * It is real Okta Expression Language against real people, read by the same
 * parser and evaluator the panel uses, so every verdict in this chapter is
 * worked out rather than written down. Its groups are the two regional
 * contractor groups, named here by id because that is how a rule cites a
 * group and the point is that a reader never has to.
 */
const LEDGER_EXPRESSION = [
  'String.toLowerCase(user.department) == "engineering"',
  'user.employeeType != "CONTRACTOR"',
  '(user.countryCode == "US" || user.countryCode == "CA")',
  'String.stringContains(user.title, "Engineer")',
  `!isMemberOfAnyGroup("${fakeId('00g', 15)}", "${fakeId('00g', 16)}")`,
].join(' && ');

export const githubRule: OktaGroupRule = {
  ...demoRule(3),
  name: 'Engineering staff in North America → GitHub',
  conditions: { expression: { value: LEDGER_EXPRESSION, type: 'urn:okta:expression:1.0' } },
};
/** The inactive intern rule, so the list has a status other than Active to show. */
const internRule = demoRule(9);
/** The org's one group-membership rule: its answer needs the person's group list. */
export const regionalRule = demoRule(22);
/** The department rule the impact scene deactivates, as the rung's verbs receive it. */
export const engineeringRule = formatRuleForDisplay(demoRule(2));

/**
 * The rows the list scene shows, through the same formatter the Rules tab uses.
 * Row one carries marker one, the only row whose status is not ACTIVE; row two
 * carries marker two, the five-clause condition the next scene picks apart.
 * The regional rule follows so the list has a third row and so a second
 * group-membership clause is already on screen.
 */
export const listRows = [internRule, githubRule, regionalRule].map((rule) =>
  formatRuleForDisplay(rule),
);

/** Find a demo person by id. Both people the ledger checks are authored in the demo org. */
const demoPerson = (id: string): OktaUser => {
  const found = demoUsersById.get(id);
  if (!found) throw new Error(`Demo person ${id} is missing`);
  return found;
};

/** The two people the ledger can check. Both are engineers; only one is on staff. */
export const people = {
  tomas: demoPerson(DEMO_COMPARISON_PAIR.right),
  amara: demoPerson(DEMO_COMPARISON_PAIR.left),
} as const satisfies Record<string, OktaUser>;

export type PersonKey = keyof typeof people;

/** The first legend line of the ledger scene, said for the person on the frame. */
export const VERDICT_LINE: Record<PersonKey, string> = {
  tomas:
    'Tomas passes two clauses: his department lowercases to engineering, and his title has Engineer in it. Three fail: he is a CONTRACTOR, he is in DE rather than US or CA, and he is in Contractors - EMEA, which the last clause excludes. One failed clause settles the rule: no match.',
  amara:
    'Amara passes all five: her department lowercases to engineering, her employee type is FULL_TIME, her country is US, her title has Engineer in it, and she is in neither contractor group. Every clause holds, so the rule matches her and GitHub is hers by rule.',
};

/**
 * What deactivating the Engineering department rule leaves unattributed, computed
 * over the demo org's memberships with the same function the panel uses.
 */
function engineeringImpact() {
  const membersById = demoGroupMembers();
  const groupsById = currentGroupsById();
  const targets: TargetGroupMembers[] = engineeringRule.groupIds.map((groupId) => {
    const group = groupsById.get(groupId);
    return {
      groupId,
      groupName: group?.profile?.name ?? groupId,
      groupType: group?.type,
      members: (membersById.get(groupId) ?? [])
        .map((id) => demoUsersById.get(id))
        .filter((u): u is OktaUser => Boolean(u)),
    };
  });
  return summarizeRuleImpact(
    engineeringRule.id,
    engineeringRule.name,
    targets,
    demoRules.map(toImpactRule),
  );
}

export const impactSummary = engineeringImpact();

/** The demo org's rules as the Rules tab lists them. */
export const formattedRules = demoRules.map((rule) => formatRuleForDisplay(rule));

/** The Duplicates rung's sets, found the way the Rules tab finds them. */
export const duplicateSets = findDuplicateSets(formattedRules);

/** The demo org's mergeable set. Authored in the demo org, so its absence is a fixture bug. */
const mergeableSet = (() => {
  const found = duplicateSets.find((set) => set.kind === 'mergeable');
  if (!found) throw new Error('The demo org has no mergeable set of rules');
  return found;
})();

/** How many rules the mergeable set holds, so the scene's copy states the number it shows. */
export const duplicateCount = mergeableSet.rules.length;

const demoGroupsById = currentGroupsById();

/** A target group's name in the demo org. */
export const demoGroupName = (groupId: string): string | undefined =>
  demoGroupsById.get(groupId)?.profile?.name;

/**
 * A person's complete group list, read off the demo org's memberships. With
 * it the group-membership rule gets a real verdict, so the flip turns both
 * ledgers: GitHub goes from no to yes, the regional rule from yes to no. The
 * reader scene below leaves the list out on purpose, to show the other case.
 */
function groupsOf(user: OktaUser): RuleGroupContext {
  const groupsById = currentGroupsById();
  return [...demoGroupMembers().entries()]
    .filter(([, memberIds]) => memberIds.includes(user.id))
    .map(([id]) => ({ id, name: groupsById.get(id)?.profile?.name ?? id }));
}

export const groupContextOf: Record<PersonKey, RuleGroupContext> = {
  tomas: groupsOf(people.tomas),
  amara: groupsOf(people.amara),
};

/** Names the groups a clause cites, so a condition never reads as a raw id. */
export const nameGroup = (id: string): string | undefined =>
  currentGroupsById().get(id)?.profile?.name;
