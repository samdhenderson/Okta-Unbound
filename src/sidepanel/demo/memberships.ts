/**
 * @module sidepanel/demo/memberships
 * @description Who is in which demo group — derived, never asserted.
 *
 * Every rule-fed group's membership is computed by applying the same predicate
 * the group's rule expresses, so a member row claiming rule-based provenance is
 * telling the truth. Derivation is continuous: membership is re-derived over
 * {@link currentUsers} whenever {@link module:sidepanel/demo/state} reports a
 * write, not once at import.
 *
 * {@link HAND_MANAGED} groups are the carve-out. They have no predicate, so
 * their sample is taken once and held for the life of the page; re-sampling
 * would reshuffle six unrelated groups on camera. Freezing a predicate-less
 * sample is not the same as hand-listing a membership — if a scene needs a
 * rule-fed outcome, change the predicate or the user, never write an id into a
 * list.
 *
 * Import order is `org → users → state → memberships → snapshot`; this module
 * must not import from `./snapshot` or the graph gains a cycle.
 */
import type { OktaUser } from '../../shared/types';
import { EMEA_COUNTRIES, SeededRandom, fakeId } from './org';
import { currentUsers, demoRevision } from './state';
import { demoUsers } from './users';

/**
 * Group ordinals, named. The ordinal is the id: group `n` is `00gFAKE000n`.
 * Kept here so this module can key memberships without importing `snapshot.ts`.
 */
export const GROUP = {
  everyone: 1,
  engineering: 2,
  sales: 3,
  customerSuccess: 4,
  marketing: 5,
  finance: 6,
  peopleOps: 7,
  it: 8,
  security: 9,
  data: 10,
  legal: 11,
  awsProdAdmin: 12,
  awsProdReadOnly: 13,
  vpnUsers: 14,
  contractorsEmea: 15,
  contractorsAmer: 16,
  oktaAdministrators: 17,
  onCallEngineering: 18,
  releaseManagers: 19,
  incidentResponse: 20,
  interns: 21,
  dormant: 22,
  executiveStaff: 23,
  londonOffice: 24,
  berlinOffice: 25,
  seattleOffice: 26,
  austinOffice: 27,
  sydneyOffice: 28,
  salesforceSalesUsers: 29,
  salesforceAdmins: 30,
  workdayAllWorkers: 31,
  githubEngineering: 32,
  zoomLicensed: 33,
  datadogEngineering: 34,
  migrationAccess: 35,
  salesEmeaLegacy: 36,
  verifyRollout: 37,
  contractorsAll: 38,
} as const;

/** The departments that get a rule-fed `<Department> - All` group. */
const DEPARTMENT_GROUPS: readonly { ordinal: number; department: string }[] = [
  { ordinal: GROUP.engineering, department: 'Engineering' },
  { ordinal: GROUP.sales, department: 'Sales' },
  { ordinal: GROUP.customerSuccess, department: 'Customer Success' },
  { ordinal: GROUP.marketing, department: 'Marketing' },
  { ordinal: GROUP.finance, department: 'Finance' },
  { ordinal: GROUP.peopleOps, department: 'People Ops' },
  { ordinal: GROUP.it, department: 'IT' },
  { ordinal: GROUP.security, department: 'Security' },
  { ordinal: GROUP.data, department: 'Data' },
  { ordinal: GROUP.legal, department: 'Legal' },
];

/** The city-fed office groups. */
const OFFICE_GROUPS: readonly { ordinal: number; city: string }[] = [
  { ordinal: GROUP.londonOffice, city: 'London' },
  { ordinal: GROUP.berlinOffice, city: 'Berlin' },
  { ordinal: GROUP.seattleOffice, city: 'Seattle' },
  { ordinal: GROUP.austinOffice, city: 'Austin' },
  { ordinal: GROUP.sydneyOffice, city: 'Sydney' },
];

const attr = (user: OktaUser, key: string): string => String(user.profile[key] ?? '');

/**
 * One rule-fed group: the predicate that fills it, and the rule that declares it.
 *
 * `expression` is the **exact** Okta Expression Language string `demoRules`
 * must carry for this group, so `demoRuleCoverage.test.ts` can prove the two
 * halves are the same list. A `null` expression is an exemption and must name
 * who fills the group instead.
 */
type RuleFedGroup = {
  ordinal: number;
  predicate: (user: OktaUser) => boolean;
  expression: string | null;
  /** Required exactly when `expression` is `null`: who fills this group, and why no rule can. */
  exemption?: string;
};

/**
 * Groups whose membership is a genuine predicate over the profile.
 *
 * Each entry declares the expression the group's rule states and the predicate
 * that produces the membership; `demoRuleCoverage.test.ts` asserts the rule
 * exists in `snapshot.demoRules` with that exact expression and — wherever
 * `shared/ruleEvaluator` can evaluate it — that evaluating the rule over the org
 * reproduces the derived membership.
 *
 * `expression: null` marks a group a predicate fills but no rule can: `Everyone`
 * is Okta's built-in and `Workday - All Workers` arrives with the HR import.
 * Both model the invisible maintainer that Home's "groups no rule fills" finding
 * is about, so giving them rules would delete the condition several chapters
 * exist to show.
 */
const RULE_FED: readonly RuleFedGroup[] = [
  ...DEPARTMENT_GROUPS.map(({ ordinal, department }) => ({
    ordinal,
    predicate: (user: OktaUser) => attr(user, 'department') === department,
    expression: `user.department == "${department}"`,
  })),
  ...OFFICE_GROUPS.map(({ ordinal, city }) => ({
    ordinal,
    predicate: (user: OktaUser) => attr(user, 'city') === city,
    expression: `user.city == "${city}"`,
  })),
  {
    // `user.status` resolves from the user root rather than the profile, and a
    // genuinely absent attribute is `unevaluable` rather than `null` (D-114).
    ordinal: GROUP.vpnUsers,
    predicate: (user) => user.status === 'ACTIVE',
    expression: 'user.status == "ACTIVE"',
  },
  {
    ordinal: GROUP.contractorsEmea,
    predicate: (user) =>
      attr(user, 'employeeType') === 'CONTRACTOR' &&
      EMEA_COUNTRIES.includes(attr(user, 'countryCode')),
    expression:
      'user.employeeType == "CONTRACTOR" && (user.countryCode == "GB" || user.countryCode == "DE" || user.countryCode == "IE")',
  },
  {
    ordinal: GROUP.contractorsAmer,
    predicate: (user) =>
      attr(user, 'employeeType') === 'CONTRACTOR' &&
      ['US', 'CA'].includes(attr(user, 'countryCode')),
    expression:
      'user.employeeType == "CONTRACTOR" && (user.countryCode == "US" || user.countryCode == "CA")',
  },
  {
    // The organization clause is a no-op over this org — everyone works for
    // Northwind — so the expression and the predicate select the same people.
    // It exists so the rule card has a `String.stringContains` form to render.
    ordinal: GROUP.interns,
    predicate: (user) => attr(user, 'employeeType') === 'INTERN',
    expression:
      'user.employeeType == "INTERN" && String.stringContains(user.organization, "Northwind")',
  },
  {
    // Engineers, minus contractors. Its overlap with the plain Engineering
    // group is what the impact-preview scene is about.
    ordinal: GROUP.githubEngineering,
    predicate: (user) =>
      attr(user, 'department') === 'Engineering' && attr(user, 'employeeType') !== 'CONTRACTOR',
    expression: 'user.department == "Engineering" && user.employeeType != "CONTRACTOR"',
  },
  {
    ordinal: GROUP.everyone,
    predicate: () => true,
    expression: null,
    exemption:
      'Okta maintains the built-in Everyone group itself and rejects a group rule that targets it; declaring one would misstate the platform.',
  },
  {
    ordinal: GROUP.workdayAllWorkers,
    predicate: (user) => user.status !== 'STAGED' && user.status !== 'DEPROVISIONED',
    expression: null,
    exemption:
      'Sourced from the Workday HR import, which fills it on every sync. The invisible maintainer is the point: to the panel it is indistinguishable from an unmaintained group.',
  },
  {
    // The org's one rule that asks about *another group* rather than a profile
    // attribute: `isMemberOfAnyGroup` is only reproducible when the evaluation
    // is handed the user's memberships. Equivalent by construction to the union
    // of the two contractor rules, so the predicate needs no group lookup.
    ordinal: GROUP.contractorsAll,
    predicate: (user) =>
      attr(user, 'employeeType') === 'CONTRACTOR' &&
      [...EMEA_COUNTRIES, 'US', 'CA'].includes(attr(user, 'countryCode')),
    expression: `isMemberOfAnyGroup("${fakeId('00g', GROUP.contractorsEmea)}", "${fakeId('00g', GROUP.contractorsAmer)}")`,
  },
  {
    // A department correction must move this group too, or the blast radius
    // names fewer groups than it moves.
    ordinal: GROUP.datadogEngineering,
    predicate: (user) => attr(user, 'department') === 'Engineering',
    expression: 'user.department == "Engineering"',
  },
];

/**
 * The rule-fed table, exported for `demoRuleCoverage.test.ts` only. At runtime
 * read {@link demoGroupMembers}, which is the derived answer.
 */
export const RULE_FED_GROUPS: readonly RuleFedGroup[] = RULE_FED;

/**
 * Groups nobody's profile implies — the hand-managed ones. Drawn
 * deterministically from an eligible pool so membership is stable across runs
 * but still looks curated. Their member rows show a **direct** provenance.
 */
const HAND_MANAGED: readonly {
  ordinal: number;
  size: number;
  eligible: (user: OktaUser) => boolean;
}[] = [
  {
    ordinal: GROUP.awsProdAdmin,
    size: 8,
    eligible: (u) => ['Engineering', 'IT', 'Security'].includes(attr(u, 'department')),
  },
  {
    ordinal: GROUP.awsProdReadOnly,
    size: 41,
    eligible: (u) => ['Engineering', 'IT', 'Security', 'Data'].includes(attr(u, 'department')),
  },
  {
    ordinal: GROUP.oktaAdministrators,
    size: 6,
    eligible: (u) => ['IT', 'Security'].includes(attr(u, 'department')),
  },
  {
    ordinal: GROUP.onCallEngineering,
    size: 22,
    eligible: (u) => attr(u, 'department') === 'Engineering' && u.status === 'ACTIVE',
  },
  {
    ordinal: GROUP.releaseManagers,
    size: 9,
    eligible: (u) => attr(u, 'department') === 'Engineering',
  },
  {
    ordinal: GROUP.incidentResponse,
    size: 7,
    eligible: (u) => ['Security', 'Engineering'].includes(attr(u, 'department')),
  },
  {
    ordinal: GROUP.executiveStaff,
    size: 11,
    eligible: (u) => /Manager|Director|Controller|Counsel|Principal/.test(attr(u, 'title')),
  },
  {
    ordinal: GROUP.salesforceSalesUsers,
    size: 47,
    eligible: (u) => ['Sales', 'Customer Success', 'Marketing'].includes(attr(u, 'department')),
  },
  {
    ordinal: GROUP.salesforceAdmins,
    size: 5,
    eligible: (u) => attr(u, 'department') === 'Sales',
  },
  {
    ordinal: GROUP.zoomLicensed,
    size: 168,
    eligible: (u) => u.status === 'ACTIVE',
  },
  {
    // Dormancy is a real property of the generated data: nobody who has signed
    // in recently is put here.
    ordinal: GROUP.dormant,
    size: 29,
    eligible: (u) => {
      if (!u.lastLogin) return false;
      const days = (Date.parse('2026-08-01T09:00:00.000Z') - Date.parse(u.lastLogin)) / 86_400_000;
      return days > 120;
    },
  },
];

/**
 * The hand-managed draw, taken once from the **seed** and never re-sampled —
 * these groups have no predicate to re-apply. Correcting somebody's department
 * must not silently put them on the incident-response rota.
 */
let handManaged: ReadonlyMap<string, readonly string[]> | null = null;

function sampleHandManaged(): ReadonlyMap<string, readonly string[]> {
  if (handManaged) return handManaged;
  const byGroup = new Map<string, readonly string[]>();
  const rng = new SeededRandom(778899);
  for (const { ordinal, size, eligible } of HAND_MANAGED) {
    const pool = demoUsers.filter(eligible);
    const chosen: string[] = [];
    const taken = new Set<number>();
    // Capped by the pool: a group must never claim more members than the org
    // can supply.
    const target = Math.min(size, pool.length);
    let guard = 0;
    while (chosen.length < target && guard < target * 40) {
      guard += 1;
      const index = rng.int(0, pool.length - 1);
      if (taken.has(index)) continue;
      const candidate = pool[index];
      if (!candidate) continue;
      taken.add(index);
      chosen.push(candidate.id);
    }
    byGroup.set(fakeId('00g', ordinal), chosen);
  }
  handManaged = byGroup;
  return handManaged;
}

/** Memoised derivation, rebuilt only when {@link demoRevision} moves. */
let memoRevision = -1;
let memoByGroup: ReadonlyMap<string, readonly string[]> = new Map();
let memoByUser: ReadonlyMap<string, readonly string[]> = new Map();

function derive(): void {
  const revision = demoRevision();
  if (memoRevision === revision) return;

  const users = currentUsers();
  const byGroup = new Map<string, readonly string[]>(sampleHandManaged());

  // The only half that re-derives: each predicate mirrors its rule's
  // expression, so a profile edit changes membership the way Okta would.
  for (const { ordinal, predicate } of RULE_FED) {
    byGroup.set(
      fakeId('00g', ordinal),
      users.filter(predicate).map((u) => u.id),
    );
  }

  const byUser = new Map<string, string[]>();
  for (const [groupId, memberIds] of byGroup) {
    for (const userId of memberIds) {
      const existing = byUser.get(userId);
      if (existing) existing.push(groupId);
      else byUser.set(userId, [groupId]);
    }
  }

  memoByGroup = byGroup;
  memoByUser = byUser;
  memoRevision = revision;
}

/**
 * Group id → the ids of everyone in it, as the org stands now. Callers must not
 * hold the returned map across a write — call again, which costs a revision
 * comparison when nothing changed.
 */
export function demoGroupMembers(): ReadonlyMap<string, readonly string[]> {
  derive();
  return memoByGroup;
}

/** User id → the ids of every group they belong to, as the org stands now. */
export function demoUserGroups(): ReadonlyMap<string, readonly string[]> {
  derive();
  return memoByUser;
}
