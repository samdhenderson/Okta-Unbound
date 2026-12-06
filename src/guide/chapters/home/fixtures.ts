/**
 * @module guide/chapters/home/fixtures
 * @description The Home chapter's demo-org fixtures: the entities its frames name, the jump bar at rest and its answers, and the pins.
 * @see docs/guide.md
 */
import type { JumpResult, UseJumpResolverResult } from '../../../sidepanel/hooks/useJumpResolver';
import { formatRuleForDisplay } from '../../../shared/ruleUtils';
import type { OktaUser } from '../../../shared/types';
import type { WorkingSetRef } from '../../../shared/storage/workingSetStore';
import {
  DEMO_COMPARISON_PAIR,
  DEMO_ONBOARDING_USER,
  demoUsersById,
} from '../../../sidepanel/demo/users';
import { GROUP } from '../../../sidepanel/demo/memberships';
import { fakeId } from '../../../sidepanel/demo/org';
import { currentGroupsById, demoRules, DEMO_HERO_GROUP_ID } from '../../../sidepanel/demo/snapshot';

/** An entity the frames name: its kind, id and display name. */
interface EntityRef {
  kind: 'user' | 'group';
  id: string;
  name: string;
}

export const noop = () => {};

/** Throws rather than renders a blank: every id here is fixed by the demo org. */
function present<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`Demo ${what} is missing`);
  return value;
}

/* ------------------------------------------------------------------------ */
/* The demo org, as Home would see it                                        */
/* ------------------------------------------------------------------------ */

const groupsById = currentGroupsById();
const groupRef = (id: string): EntityRef => {
  const group = present(groupsById.get(id), `group ${id}`);
  return { kind: 'group', id, name: group.profile?.name ?? id };
};
const userRef = (user: OktaUser): EntityRef => ({
  kind: 'user',
  id: user.id,
  name: `${user.profile.firstName} ${user.profile.lastName}`,
});

/** The group the reader scenes are on: Engineering - All. */
export const engineering = groupRef(DEMO_HERO_GROUP_ID);
/** The person the Users chapter follows, here a search hit and a pin. */
const amaraUser = present(demoUsersById.get(DEMO_COMPARISON_PAIR.left), 'user Amara');
const amara = userRef(amaraUser);
/** The new hire the show follows, whose department is mistyped. */
const priyaUser = present(demoUsersById.get(DEMO_ONBOARDING_USER), 'user Priya');
export const priya = userRef(priyaUser);

/** The rules that fill a group, in the shape the panel's checks read. */
const feedingRules = (groupId: string) =>
  demoRules
    .filter((rule) => rule.actions?.assignUserToGroups?.groupIds.includes(groupId))
    .map((rule) => formatRuleForDisplay(rule));

export const engineeringCount = groupsById.get(engineering.id)?._embedded?.stats?.usersCount ?? 0;

/* ------------------------------------------------------------------------ */
/* The frames                                                                */
/* ------------------------------------------------------------------------ */

/** The jump bar at rest: nothing typed, nothing sent. */
export const idleJump = (query: string, setQuery: (q: string) => void): UseJumpResolverResult => ({
  query,
  setQuery,
  mode: 'idle',
  results: [],
  error: null,
  failure: null,
  retry: () => {},
  isIdQuery: false,
  resolution: null,
  submit: noop,
  clear: () => setQuery(''),
});

/** What the jump bar answers for "eng": a group, the rule that fills it, and a person. */
const engineeringRule = present(feedingRules(engineering.id)[0], 'rule for Engineering - All');
export const jumpHits: JumpResult[] = [
  {
    kind: 'group',
    id: engineering.id,
    name: engineering.name,
    secondary: groupsById.get(engineering.id)?.profile?.description,
  },
  {
    kind: 'rule',
    id: engineeringRule.id,
    name: engineeringRule.name,
    secondary: engineeringRule.conditionExpression,
  },
  { kind: 'user', id: amara.id, name: amara.name, secondary: amaraUser.profile.login },
];

/** The pins the reader scene holds: two groups and a person. */
const HOUR = 60 * 60 * 1000;
export const PINS: WorkingSetRef[] = [
  { ...groupRef(fakeId('00g', GROUP.awsProdAdmin)), lastSeenAt: Date.now() - 3 * HOUR },
  { ...amara, lastSeenAt: Date.now() - 26 * HOUR },
  { ...groupRef(fakeId('00g', GROUP.security)), lastSeenAt: Date.now() - 50 * HOUR },
];
