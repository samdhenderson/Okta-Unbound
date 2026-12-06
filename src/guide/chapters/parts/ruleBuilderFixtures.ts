/**
 * @module guide/chapters/parts/ruleBuilderFixtures
 * @description The demo org's fixtures and the pure helpers behind the rule
 * builder's scenes (`parts/ruleBuilder`): the rule the builder edits, the
 * drafts each scene starts from, the lint context, a group search over the
 * demo org, and the preview's answer worked out from the demo org's users.
 *
 * @remarks
 * - Nothing here is a written-down answer. The preview is the panel's own `evaluatePopulation`
 *   and `outcomeFromScope` run over the members of one demo group, the impact is read off the
 *   demo org's app assignments and rules, and the pinned verdict is `assessRuleForUser` with the
 *   person's complete group list.
 * - Every id is the demo org's, so the guide and the stories show the same rows.
 * - Under the frame rule (`docs/guide.md`): nothing here reaches the API, storage, or `chrome`.
 *
 * @see docs/guide.md
 */
import type { FormattedRule, MembershipRule, OktaGroupRule, OktaUser } from '../../../shared/types';
import { formatRuleForDisplay } from '../../../shared/ruleUtils';
import { parseRuleSource } from '../../../shared/rules/ruleParser';
import { evaluatePopulation } from '../../../shared/rules/builder/preview/evaluatePopulation';
import type { LintContext } from '../../../shared/rules/builder/lint';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../../shared/rules/ruleConditionFacts';
import { assessRuleForUser } from '../../../shared/membership/qualification';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';
import {
  outcomeFromScope,
  type PreviewOutcome,
} from '../../../sidepanel/components/rules/builder/preview/previewOutcome';
import type { PreviewImpact } from '../../../sidepanel/components/rules/builder/preview/impactModel';
import type { PinnedUserView } from '../../../sidepanel/components/rules/builder/preview/usePinnedUserCheck';
import type { GroupHit } from '../../../sidepanel/components/rules/RuleTargetPicker';
import { DEMO_USER_PROFILE_SCHEMA } from '../../../sidepanel/demo/profileSchema';
import {
  DEMO_COMPARISON_PAIR,
  DEMO_ONBOARDING_USER,
  demoUsers,
  demoUsersById,
} from '../../../sidepanel/demo/users';
import {
  currentGroups,
  currentGroupsById,
  demoAppGroups,
  demoApps,
  demoRules,
} from '../../../sidepanel/demo/snapshot';
import { demoGroupMembers, demoUserGroups, GROUP } from '../../../sidepanel/demo/memberships';
import { fakeId } from '../../../sidepanel/demo/org';

/** The facts the builder rests on, as the panel ships them. */
export const FACTS: RuleConditionFacts = RULE_CONDITION_FACTS;

/** Find a demo rule by its ordinal. Every rule named here is authored in the demo org. */
const demoRule = (n: number): OktaGroupRule => {
  const found = demoRules.find((r) => r.id === fakeId('0pr', n));
  if (!found) throw new Error(`Demo rule ${n} is missing`);
  return found;
};

/** The demo org's rules as the Rules tab lists them; the lints read these. */
export const formattedRules: readonly FormattedRule[] = demoRules.map((rule) =>
  formatRuleForDisplay(rule),
);

/** The GitHub rule: two clauses, one target that Okta pushes to GitHub Enterprise. */
export const githubRule: FormattedRule = formatRuleForDisplay(demoRule(3));

/** The GitHub rule's condition as Okta holds it: the baseline every edit is a draft against. */
export const GITHUB_EXPRESSION = demoRule(3).conditions?.expression?.value ?? '';

const groupsById = currentGroupsById();

/** Names a demo group id, so no condition or chip reads as a raw id. */
export const nameGroup = (id: string): string | undefined => groupsById.get(id)?.profile?.name;

/**
 * The demo org's complete group list, named. The name-reference lint pins a
 * clause to ids only over every group, and the demo org's list is whole.
 */
const allGroups = currentGroups().map((group) => ({
  id: group.id,
  name: group.profile?.name ?? group.id,
}));

/** What a draft of `ruleId` is linted against: the schema, the org's rules and groups. */
export const lintContextFor = (ruleId: string | null): LintContext => ({
  schema: DEMO_USER_PROFILE_SCHEMA,
  rules: formattedRules,
  groups: allGroups,
  ruleId: ruleId ?? undefined,
});

/**
 * The group picker's search, over the demo org's groups by name. The panel
 * asks Okta; the guide asks the same org the frames show.
 */
export async function searchDemoGroups(query: string): Promise<GroupHit[]> {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [];
  return allGroups
    .filter((group) => group.name.toLowerCase().includes(needle))
    .slice(0, 8)
    .map((group) => ({ ...group, type: 'OKTA_GROUP' }));
}

/** The hand-managed group a new rule is seeded for: the on-call rotation. */
export const SEED_GROUP_ID = fakeId('00g', GROUP.onCallEngineering);

/** The condition Home's Build hands the new rule, as the reader composed it. */
export const SEED_EXPRESSION =
  'user.department == "Engineering" && user.employeeType == "FULL_TIME"';

/**
 * The visual scene's draft of the GitHub rule: its two clauses, plus a
 * conditional, which visual mode shows as its own If, then, otherwise block.
 */
export const VISUAL_DRAFT = `${GITHUB_EXPRESSION} && (user.countryCode == "US" ? user.state == "WA" : true)`;

/**
 * The lint scene's draft of the GitHub rule: an attribute name with a letter
 * missing, and contractors left out by group name rather than by group id.
 */
export const LINT_DRAFT =
  'user.departmnt == "Engineering" && !isMemberOfGroupNameStartsWith("Contractors")';

/** The person every scene follows. */
const person = (id: string): OktaUser => {
  const found = demoUsersById.get(id);
  if (!found) throw new Error(`Demo person ${id} is missing`);
  return found;
};

/**
 * A full-time engineer the Rules chapter's own scenes do not name, so the
 * pinned check's person switch never shares a label with the ledger's.
 */
const engineer = (() => {
  const heroes = new Set<string>([
    DEMO_COMPARISON_PAIR.left,
    DEMO_COMPARISON_PAIR.right,
    DEMO_ONBOARDING_USER,
  ]);
  const found = demoUsers.find(
    (user) =>
      !heroes.has(user.id) &&
      user.status === 'ACTIVE' &&
      user.profile.department === 'Engineering' &&
      user.profile.employeeType === 'FULL_TIME' &&
      !['Amara', 'Tomas', 'Priya'].includes(user.profile.firstName ?? ''),
  );
  if (!found) throw new Error('The demo org has no full-time engineer to pin');
  return found;
})();

/**
 * The two people the pinned check can be run against: an engineer the rule
 * matches, and Priya, the new hire whose department is misspelt in Okta.
 */
export const pinnedPeople = {
  engineer,
  priya: person(DEMO_ONBOARDING_USER),
} as const satisfies Record<string, OktaUser>;

/** A key into {@link pinnedPeople}. */
export type PinnedKey = keyof typeof pinnedPeople;

/** A person's complete group list, named. A rule check needs the whole list. */
const groupContextOf = (user: OktaUser): RuleGroupContext =>
  (demoUserGroups().get(user.id) ?? []).map((id) => ({ id, name: nameGroup(id) ?? id }));

/** The group the guide's preview is scoped to. */
export const SCOPE_GROUP_ID = fakeId('00g', GROUP.engineering);

/**
 * The group-scoped answer for `expression`: every member of the scope group,
 * held whole, decided by the panel's evaluator, read as a finished walk. Every
 * walked roster is the scope group's alone, so only it answers membership
 * clauses. The status scope follows the shipped facts.
 */
export function scopeOutcome(expression: string): PreviewOutcome {
  const parse = parseRuleSource(expression);
  if (!parse.ok) throw new Error('The preview fixture condition does not parse');
  const memberIds = demoGroupMembers().get(SCOPE_GROUP_ID) ?? [];
  const users = memberIds.flatMap((id) => {
    const user = demoUsersById.get(id);
    return user ? [user] : [];
  });
  const rosters = new Map([[SCOPE_GROUP_ID, new Set(memberIds)]]);
  return outcomeFromScope({
    rows: evaluatePopulation(parse.ast, users, rosters),
    held: {
      group: { id: SCOPE_GROUP_ID, name: nameGroup(SCOPE_GROUP_ID) ?? SCOPE_GROUP_ID },
      memberCount: users.length,
      mode: 'full',
      kept: null,
      users,
      stop: 'finished',
    },
    rosters,
    rule: githubRule,
    facts: FACTS,
  });
}

/**
 * The one-hop impact on the GitHub rule's target, read off the demo org's app
 * assignments and rules. The panel builds it with `buildImpact` over the org
 * snapshot; that module reaches the snapshot store, which the frame rule
 * refuses, so the guide reads the same two lists straight from the demo org.
 * Every list is the demo org's whole list, so each is stated.
 */
export const githubImpact: PreviewImpact = {
  groups: githubRule.groupIds.map((groupId) => ({
    groupId,
    pushApps: {
      state: 'known',
      items: demoAppGroups
        .filter(({ assignment }) => assignment.id === groupId)
        .map(({ appId }) => {
          const name = demoApps.find((app) => app.id === appId)?.label;
          return name ? { id: appId, name } : { id: appId };
        }),
    },
    otherRules: {
      state: 'known',
      items: demoRules
        .filter(
          (rule) =>
            rule.id !== githubRule.id &&
            (rule.actions?.assignUserToGroups?.groupIds ?? []).includes(groupId),
        )
        .map((rule) => ({ id: rule.id, name: rule.name, status: rule.status })),
    },
  })),
  // The demo org is whole as it stands, so the lists are as of now.
  snapshotAt: Date.now(),
};

/**
 * The pinned user's verdict on `expression`, decided by the qualification
 * engine with their complete group list. ACTIVE is the one status every
 * reading of the pending status-scope fact includes, and both people are.
 */
export function pinnedVerdict(key: PinnedKey, expression: string): NonNullable<PinnedUserView> {
  const user = pinnedPeople[key];
  const groupContext = groupContextOf(user);
  const draft: MembershipRule = { ...githubRule, conditionExpression: expression };
  const scope = FACTS.defaultStatusScope.state;
  return {
    kind: 'verdict',
    name: `${user.profile.firstName} ${user.profile.lastName}`,
    user,
    groupContext,
    verdict: assessRuleForUser(draft, { user, groupContext }),
    statusScope:
      scope.status === 'verified'
        ? scope.value.includes(user.status)
          ? 'in'
          : 'out'
        : user.status === 'ACTIVE'
          ? 'in'
          : 'unverified',
  };
}
