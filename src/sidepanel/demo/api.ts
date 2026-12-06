/**
 * @module sidepanel/demo/api
 * @description Demo implementations of the `useOktaApi` operations the scenes use.
 *
 * @remarks
 * - Plain async functions with no Storybook or test-runner import, so they are
 *   type-checked, linted and knip-reachable like the rest of `src`.
 *   `.storybook/mocks/demoApi.ts` wraps each one in a spy.
 * - `makeApiRequest` is answered here too, through the endpoint router
 *   ({@link demoMakeApiRequest}), because several hooks call the core transport directly.
 * - Rule impact is computed with the app's real `summarizeRuleImpact` over the demo
 *   memberships, not hand-written.
 *
 * @see docs/component-explorer.md
 */
import type { MemberMfaResult, OktaGroup, OktaUser } from '../../shared/types';
import type { OktaUserProfileSchema } from '../../shared/schemas/okta';
import type { RawOktaGroup } from '../components/groups/groupSummary';
import { summarizeFactors } from '../../shared/utils/mfaUtils';
import {
  assertNoExcludedKeys,
  type UpdateProfileResult,
} from '../hooks/useOktaApi/profileOperations';
import {
  summarizeRuleImpact,
  toImpactRule,
  type RuleImpactSummary,
  type TargetGroupMembers,
} from '../../shared/membership/ruleImpact';
import { republishDemoGroups, type DemoControls } from './control';
import { demoFactorsFor } from './factors';
import { DEMO_USER_PROFILE_SCHEMA } from './profileSchema';
import { demoGroupMembers, demoUserGroups } from './memberships';
import { applyProfilePatch, currentUserById, currentUsers, type DemoProfilePatch } from './state';
import { currentGroups, currentGroupsById, demoApps, demoRules } from './snapshot';

/** A `{ success, data }` envelope, matching what the real core transport returns. */
interface DemoResult {
  success: boolean;
  data?: unknown;
  error?: string;
  /**
   * The HTTP status the real transport reports alongside the body.
   * `useApiExplorer` reads it and renders it in a `Badge`, so an envelope
   * without one shows the literal word `unknown`.
   */
  status?: number;
}

const ok = (data: unknown): DemoResult => ({ success: true, data, status: 200 });

/** Narrow a raw demo group to the `OktaGroup` shape the panel's types use. */
function asOktaGroup(id: string): OktaGroup | null {
  const raw = currentGroupsById().get(id);
  if (!raw) return null;
  return {
    id: raw.id,
    type: raw.type,
    profile: { name: raw.profile?.name ?? raw.id, description: raw.profile?.description },
  };
}

/** The flattened user record `searchUsers`/`getUserById` return. */
interface FlatUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  login: string;
  status: string;
}

function flatten(user: OktaUser): FlatUser {
  return {
    id: user.id,
    email: user.profile.email,
    firstName: user.profile.firstName,
    lastName: user.profile.lastName,
    login: user.profile.login,
    status: user.status,
  };
}

/** Case-insensitive match across the fields Okta's `q` searches. */
function matchesQuery(user: OktaUser, query: string): boolean {
  const q = query.toLowerCase();
  const { firstName, lastName, email, login } = user.profile;
  return (
    firstName.toLowerCase().includes(q) ||
    lastName.toLowerCase().includes(q) ||
    email.toLowerCase().includes(q) ||
    login.toLowerCase().includes(q) ||
    `${firstName} ${lastName}`.toLowerCase().includes(q)
  );
}

/** Everyone in a group, resolved from the derived memberships. */
export function demoMembersOf(groupId: string): OktaUser[] {
  const ids = demoGroupMembers().get(groupId) ?? [];
  return ids.map((id) => currentUserById(id)).filter((u): u is OktaUser => Boolean(u));
}

/**
 * Read one parameter out of a query string. Hand-rolled because
 * `URLSearchParams` is not a declared global under the app's lint config.
 */
function queryParam(queryString: string, name: string): string {
  for (const pair of queryString.split('&')) {
    const eq = pair.indexOf('=');
    if (eq === -1) continue;
    if (decodeURIComponent(pair.slice(0, eq)) === name) {
      return decodeURIComponent(pair.slice(eq + 1));
    }
  }
  return '';
}

/**
 * Route a raw endpoint to demo data. Anything unrouted returns an empty
 * success, which every caller degrades on cleanly.
 */
export async function demoMakeApiRequest(endpoint?: string): Promise<DemoResult> {
  if (typeof endpoint !== 'string') return ok([]);

  const [path = '', queryString = ''] = endpoint.split('?');
  const captured = (pattern: RegExp): string | undefined => pattern.exec(path)?.[1];

  const userId = captured(/^\/api\/v1\/users\/([^/]+)\/groups$/);
  if (userId !== undefined) {
    const ids = demoUserGroups().get(userId) ?? [];
    return ok(ids.map((id) => currentGroupsById().get(id)).filter(Boolean));
  }

  const memberGroupId = captured(/^\/api\/v1\/groups\/([^/]+)\/users$/);
  if (memberGroupId !== undefined) return ok(demoMembersOf(memberGroupId));

  if (path === '/api/v1/groups/rules') return ok(demoRules);

  const groupId = captured(/^\/api\/v1\/groups\/([^/]+)$/);
  if (groupId !== undefined) return ok(currentGroupsById().get(groupId) ?? null);

  if (path === '/api/v1/groups') {
    const q = queryParam(queryString, 'q');
    const hits = currentGroups().filter((g) =>
      (g.profile?.name ?? '').toLowerCase().includes(q.toLowerCase()),
    );
    return ok(hits.slice(0, 20));
  }

  if (path === '/api/v1/users') {
    const q = queryParam(queryString, 'q') || queryParam(queryString, 'search');
    return ok(
      currentUsers()
        .filter((u) => matchesQuery(u, q))
        .slice(0, 20),
    );
  }

  // The factors route exists so a direct-transport caller and the named
  // `scanGroupMfa` operation below cannot disagree about the same user.
  const factorsUserId = captured(/^\/api\/v1\/users\/([^/]+)\/factors$/);
  if (factorsUserId !== undefined) return ok(demoFactorsFor(factorsUserId));

  const singleUserId = captured(/^\/api\/v1\/users\/([^/]+)$/);
  if (singleUserId !== undefined) return ok(currentUserById(singleUserId) ?? null);

  // One user's assignment to one app, as Okta answers it: the record
  // when the demo grants the app through a group, Okta's 404 when it does not.
  const appUser = /^\/api\/v1\/apps\/([^/]+)\/users\/([^/]+)$/.exec(path);
  if (appUser) {
    const [, appId, assignedUserId] = appUser;
    const { apps } = await demoGetUserApps(assignedUserId);
    const assigned = apps.find((app) => app.id === appId);
    if (!assigned) return { success: false, error: 'Not found', status: 404 };
    return ok({
      id: assignedUserId,
      scope: 'GROUP',
      _links: assigned.groupId ? { group: { href: `/api/v1/groups/${assigned.groupId}` } } : {},
    });
  }

  if (path.startsWith('/api/v1/apps')) return ok(demoApps);

  return ok([]);
}

/**
 * Preview what deactivating a rule would cost, using the app's real summarizer.
 *
 * @param rule - The rule under preview; only its id and name are read here, the
 * rest of the analysis comes from the demo memberships and rule set.
 */
export async function demoCaptureRuleImpact(rule: {
  id: string;
  name?: string;
}): Promise<RuleImpactSummary> {
  const subject = demoRules.find((r) => r.id === rule.id);
  const targetIds = subject?.actions?.assignUserToGroups?.groupIds ?? [];

  const targets: TargetGroupMembers[] = targetIds.map((groupId) => {
    const raw = currentGroupsById().get(groupId);
    return {
      groupId,
      groupName: raw?.profile?.name ?? groupId,
      groupType: raw?.type,
      members: demoMembersOf(groupId),
    };
  });

  return summarizeRuleImpact(
    rule.id,
    rule.name ?? subject?.name ?? rule.id,
    targets,
    demoRules.map(toImpactRule),
  );
}

/**
 * The org's one write: a sparse profile patch, applied for real.
 *
 * Mirrors `useOktaApi`'s `updateUserProfile`: the patch applies, every rule-fed
 * membership re-derives, the group rows are re-published, and the panel
 * repaints off its real `snapshotUpdated` listener. It keeps the real
 * operation's three-state `saved`/`failed`/`unknown` result, which the panel
 * branches on, and imports `assertNoExcludedKeys` rather than reimplementing
 * it, so credential fields are refused at the request boundary here too.
 *
 * @param userId - Okta id of the user being written.
 * @param patch - Sparse profile patch; keys absent from it are untouched.
 */
export async function demoUpdateUserProfile(
  userId: string,
  patch: Record<string, unknown>,
): Promise<UpdateProfileResult> {
  const attributeCount = Object.keys(patch).length;
  if (attributeCount === 0) throw new Error('Refusing to write an empty profile patch');
  assertNoExcludedKeys(patch);

  const before = currentUserById(userId);
  if (!before) {
    // Okta answered and said no such user: `failed`, not `unknown`.
    return { kind: 'failed', error: 'No user in this org has that id' };
  }

  applyProfilePatch(userId, patch as DemoProfilePatch);
  // Publish moved headcounts before returning, so the caller's re-read cannot
  // land between the patch and the rows that reflect it.
  await republishDemoGroups();

  const after = currentUserById(userId);
  if (!after) {
    // Unreachable while `applyProfilePatch` only merges, but collapsing this to
    // `failed` would tell an admin their edit did not happen when it did.
    return { kind: 'unknown', error: 'The update could not be confirmed' };
  }
  return { kind: 'saved', user: after };
}

/** Everyone in a group. */
export async function demoGetAllGroupMembers(groupId: string): Promise<OktaUser[]> {
  return demoMembersOf(groupId);
}

/** One group, in the narrow `OktaGroup` shape. */
export async function demoGetGroupById(groupId: string): Promise<OktaGroup | null> {
  return asOktaGroup(groupId);
}

/** How many members a group has. */
export async function demoGetGroupMemberCount(groupId: string): Promise<number> {
  return demoGroupMembers().get(groupId)?.length ?? 0;
}

/** Search users by name/email/login. */
export async function demoSearchUsers(query: string): Promise<FlatUser[]> {
  if (query.trim().length < 2) return [];
  return currentUsers()
    .filter((u) => matchesQuery(u, query))
    .slice(0, 20)
    .map(flatten);
}

/** One user, flattened. */
export async function demoGetUserById(userId: string): Promise<FlatUser | null> {
  const user = currentUserById(userId);
  return user ? flatten(user) : null;
}

/**
 * The org's user profile schema. The edit gate is deny-by-default, so an org
 * that answers `null` here has no editable attribute anywhere.
 */
export async function demoGetUserProfileSchema(): Promise<OktaUserProfileSchema> {
  return DEMO_USER_PROFILE_SCHEMA;
}

/** The whole validated user, profile included, as a profile editor needs it. */
export async function demoGetUserRaw(userId: string): Promise<OktaUser | null> {
  return currentUserById(userId) ?? null;
}

/** How many groups a user belongs to. */
export async function demoGetUserGroupMemberships(userId: string): Promise<number> {
  return demoUserGroups().get(userId)?.length ?? 0;
}

/** A user's last sign-in, or `null` when they have never signed in. */
export async function demoGetUserLastLogin(userId: string): Promise<Date | null> {
  const last = currentUserById(userId)?.lastLogin;
  return last ? new Date(last) : null;
}

/** Several users at once, keyed by id. */
export async function demoBatchGetUserDetails(userIds: string[]): Promise<Map<string, OktaUser>> {
  const out = new Map<string, OktaUser>();
  for (const id of userIds) {
    const user = currentUserById(id);
    if (user) out.set(id, user);
  }
  return out;
}

/**
 * A user's app assignments, derived from their groups' push mappings, so the
 * comparison scene's app diff is a real consequence of the group diff beside it.
 */
export async function demoGetUserApps(
  userId: string,
): Promise<{ apps: { id: string; label: string; groupId?: string }[]; complete: boolean }> {
  const groupIds = demoUserGroups().get(userId) ?? [];
  const apps = new Map<string, { id: string; label: string; groupId?: string }>();

  for (const groupId of groupIds) {
    const source = currentGroupsById().get(groupId)?.source;
    if (!source) continue;
    if (!apps.has(source.id)) {
      apps.set(source.id, { id: source.id, label: source.name ?? source.id, groupId });
    }
  }

  return { apps: [...apps.values()], complete: true };
}

/** The org's groups, raw. */
export async function demoGetAllGroups(): Promise<RawOktaGroup[]> {
  return [...currentGroups()];
}

/** Groups matching a search string. */
export async function demoSearchGroups(query: string): Promise<RawOktaGroup[]> {
  const q = query.toLowerCase();
  return currentGroups()
    .filter((g) => (g.profile?.name ?? '').toLowerCase().includes(q))
    .slice(0, 20);
}

/** Every rule that assigns into a group. */
export async function demoGetGroupRulesForGroup(groupId: string): Promise<typeof demoRules> {
  return demoRules.filter((r) => (r.actions?.assignUserToGroups?.groupIds ?? []).includes(groupId));
}

/**
 * How long a full scan takes on camera, in milliseconds. Long enough to read
 * the progress bar move, short enough to hold a shot.
 */
const SCAN_WALL_CLOCK_MS = 7000;

/**
 * Scan a set of users for enrolled MFA factors, the way the real operation does.
 *
 * Mirrors `useOktaApi`'s `scanGroupMfa`: same signature, same `Map` return,
 * same per-user summarization through `summarizeFactors`. It cannot drive
 * the ActivityBar through `coreApi.runOperation` (the scenes mock that facade),
 * so progress goes through the `__OKTA_DEMO__.progress` bridge into the same
 * `ProgressContext` the real bar reads.
 *
 * @param userIds - The members to scan, in the order the bar will count them.
 * @param onProgress - Optional per-item callback, matching the real operation's.
 * @returns Per-user results keyed by user id.
 */
export async function demoScanGroupMfa(
  userIds: string[],
  onProgress?: (current: number, total: number) => void,
): Promise<Map<string, MemberMfaResult>> {
  const total = userIds.length;
  const results = new Map<string, MemberMfaResult>();
  const progress = (globalThis as { __OKTA_DEMO__?: DemoControls }).__OKTA_DEMO__?.progress;

  progress?.start('MFA scan', `Scanning 0/${total} members`, total);

  // Pace by elapsed wall clock, not a fixed per-item sleep, so the scan still
  // lands on its mark when the machine is busy encoding video.
  const started = Date.now();
  for (const [i, userId] of userIds.entries()) {
    const completed = i + 1;
    results.set(userId, summarizeFactors(userId, demoFactorsFor(userId)));

    const due = started + (SCAN_WALL_CLOCK_MS * completed) / Math.max(total, 1);
    const wait = due - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));

    progress?.update(completed, total, `Scanned ${completed}/${total} members`);
    onProgress?.(completed, total);
  }

  progress?.complete();
  return results;
}
