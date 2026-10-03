/**
 * @module sidepanel/ask/engines/reads
 * @description The reads Ask's engines share, each cache-first against the key
 * the rest of the panel already fills, so an answer about a user the Users tab
 * just showed costs nothing.
 *
 * Every read here either returns a **complete** list or says it did not: a
 * set difference over a short list reports a spurious "only the other one has
 * this", so no engine may treat a partial read as a whole one.
 */
import { getOrFetch, invalidate, peek } from '../../cache/entityCache';
import { cacheKeys, TTL_LONG } from '../../cache/keys';
import { getUserGroupsRequest } from '../../hooks/getUserGroupsRequest';
import type { UserAppsResult } from '../../hooks/useOktaApi/userOperations';
import { z } from 'zod';
import {
  extractAppAssignmentScope,
  extractAppGrantGroupId,
  oktaAppGroupAssignmentSchema,
  oktaAppUserSchema,
  oktaGroupSchema,
  parseOktaList,
  type OktaUserProfileSchema,
} from '../../../shared/schemas/okta';
import { fetchAllPages, OKTA_PAGE_SIZE } from '../../../shared/utils/oktaPagination';
import { createLogger } from '../../../shared/utils/logger';
import type { GroupMembership, GroupType, OktaUser } from '../../../shared/types';
import type { CostFacts } from '../registry';
import type { EntityRef } from '../slots';
import type { AskApi } from './types';

const log = createLogger('askReads');

/** A group as Ask names it. */
const groupRef = (id: string, name: string): EntityRef => ({ kind: 'group', id, name });

/**
 * Every group a user belongs to.
 *
 * Served from the Users tab's analysed memberships when they are fresh;
 * otherwise one walk of `/users/{id}/groups`. The walk is not written back
 * under that key: it holds the *analysed* list, and a raw one there would
 * strip the attribution every other reader expects.
 *
 * @returns The groups, or `null` when the walk failed or a row did not
 * validate — a list missing a row is not a list of the user's groups.
 */
export async function readUserGroups(api: AskApi, userId: string): Promise<EntityRef[] | null> {
  const cached = peek<GroupMembership[]>(cacheKeys.userMemberships(userId));
  if (cached) return cached.map((m) => groupRef(m.group.id, m.group.profile.name));

  const response = await getUserGroupsRequest(api.makeApiRequest, userId);
  if (!response.success || !response.data) return null;
  const raw = response.data.map((membership) => membership.group);
  const groups = parseOktaList(oktaGroupSchema, raw, 'GET /api/v1/users/{id}/groups');
  if (groups.length !== raw.length) return null;
  return groups.map((group) => groupRef(group.id, group.profile.name));
}

/**
 * Every app a user is assigned, with how Okta says each was granted.
 *
 * Shares the Apps pane's cache entry. An incomplete walk is returned (its rows
 * are real) but dropped from the cache, so the next ask re-reads rather than
 * serving a short list for the whole TTL.
 */
export async function readUserApps(api: AskApi, userId: string): Promise<UserAppsResult> {
  const key = cacheKeys.userApps(userId);
  const result = await getOrFetch(key, () => api.getUserApps(userId));
  if (!result.complete) invalidate(key);
  return result;
}

/** What Okta says about one user's assignment to one app. */
export type AppUserRead =
  /** Okta holds an assignment, with the scope and granting group it reports. */
  | { kind: 'assigned'; scope: 'USER' | 'GROUP' | undefined; grantGroupId: string | undefined }
  /** Okta answered 404: the user has no assignment to the app. */
  | { kind: 'unassigned' }
  /** The read failed or the record did not validate; nothing is known. */
  | { kind: 'failed' };

/**
 * One user's assignment to one app, read by id
 * (`GET /api/v1/apps/{appId}/users/{userId}`) — one request, and the scope Okta
 * reports for exactly this pair rather than a search of the user's whole app list.
 *
 * Never cached: it is the fact the question turns on, and a stale one is a wrong
 * answer.
 */
export async function readAppUser(
  api: AskApi,
  appId: string,
  userId: string,
): Promise<AppUserRead> {
  const response = await api.makeApiRequest(
    `/api/v1/apps/${encodeURIComponent(appId)}/users/${encodeURIComponent(userId)}`,
    { reason: 'Read a user’s assignment to an app' },
  );
  if (!response.success) {
    if (response.status === 404) return { kind: 'unassigned' };
    log.warn('App-user read failed', { code: 'app_user_failed', appId, status: response.status });
    return { kind: 'failed' };
  }
  const parsed = oktaAppUserSchema.safeParse(response.data);
  // The record must be this user's: an id that disagrees is not an answer about them.
  if (!parsed.success || parsed.data.id !== userId) {
    log.warn('App-user record did not validate', { code: 'app_user_invalid', appId });
    return { kind: 'failed' };
  }
  const embedded = { user: response.data };
  return {
    kind: 'assigned',
    scope: extractAppAssignmentScope(embedded),
    grantGroupId: extractAppGrantGroupId(embedded),
  };
}

/** Whether a read is already in memory and fresh — what the cost quote leaves out. */
const isUserGroupsWarm = (userId: string) => peek(cacheKeys.userMemberships(userId)) !== null;

/** See {@link isUserGroupsWarm}. */
const isUserAppsWarm = (userId: string) => peek(cacheKeys.userApps(userId)) !== null;

/** A group an app is assigned to, with what decides how it gets members. */
export interface GrantingGroup {
  /** The group. */
  ref: EntityRef;
  /** Okta's group type; an `APP_GROUP` is fed by its source app, never by a rule. */
  type: GroupType | undefined;
}

/** An app-group row with its embedded group, as `expand=group` returns it. */
const grantingRowSchema = oktaAppGroupAssignmentSchema.and(
  z.object({ _embedded: z.object({ group: oktaGroupSchema }) }),
);

/**
 * Every group an app is assigned to, named and typed in one walk
 * (`expand=group`), cache-first.
 *
 * @returns The groups, or `null` when the walk failed or a row arrived without
 * a valid embedded group — a list short by one is not the app's groups, and a
 * group is never shown by id in a name's place.
 */
export async function readAppGrantingGroups(
  api: AskApi,
  appId: string,
): Promise<GrantingGroup[] | null> {
  const key = cacheKeys.appGrantingGroups(appId);
  const groups = await getOrFetch<GrantingGroup[] | null>(
    key,
    async () => {
      let raw = 0;
      try {
        const rows = await fetchAllPages(
          async (url) => {
            const response = await api.makeApiRequest(url, {
              reason: 'Load the groups an app is assigned to',
            });
            if (response.success && Array.isArray(response.data)) raw += response.data.length;
            return response;
          },
          `/api/v1/apps/${encodeURIComponent(appId)}/groups?limit=${OKTA_PAGE_SIZE}&expand=group`,
          {
            schema: grantingRowSchema,
            context: 'GET /api/v1/apps/{id}/groups?expand=group',
            preserveParams: ['expand'],
          },
        );
        if (rows.length !== raw) return null;
        return rows.map((row) => ({
          ref: groupRef(row._embedded.group.id, row._embedded.group.profile.name),
          type: row._embedded.group.type,
        }));
      } catch {
        // Identifier and outcome only — never a group name or a response body.
        log.warn('App granting-group walk failed', { code: 'app_groups_failed', appId });
        return null;
      }
    },
    { ttl: TTL_LONG },
  );
  if (groups === null) invalidate(key);
  return groups;
}

/**
 * A group's whole roster, shared with the Groups tab under
 * {@link cacheKeys.groupMembers}, so a group whose Insights were just read costs
 * nothing. A walk that failed or was stopped is `null` and is never cached.
 *
 * @param planId - The operation this walk runs inside, so it shows as one row.
 */
export async function readGroupRoster(
  api: AskApi,
  groupId: string,
  planId?: string,
): Promise<OktaUser[] | null> {
  try {
    return await getOrFetch<OktaUser[]>(cacheKeys.groupMembers(groupId), () =>
      api.getAllGroupMembers(groupId, { planId }),
    );
  } catch {
    log.warn('Group roster walk failed', { code: 'group_roster_failed', groupId });
    return null;
  }
}

/**
 * The org's user-profile schema, shared with the Users tab's Profile pane under
 * {@link cacheKeys.userSchema}. A failed read is `null` and is not cached.
 */
export async function readUserSchema(
  api: AskApi,
  oktaOrigin: string | null | undefined,
): Promise<OktaUserProfileSchema | null> {
  const key = cacheKeys.userSchema(oktaOrigin);
  const schema = await getOrFetch<OktaUserProfileSchema | null>(
    key,
    () => api.getUserProfileSchema(),
    { ttl: TTL_LONG },
  );
  if (schema === null) invalidate(key);
  return schema;
}

/**
 * The cost quote's view of the cache: which reads a run would skip.
 *
 * @param oktaOrigin - Scopes the org-wide schema entry.
 */
export function cacheCostFacts(oktaOrigin: string | null | undefined): CostFacts {
  return {
    isWarm(read) {
      switch (read.kind) {
        case 'user-groups':
          return isUserGroupsWarm(read.userId);
        case 'user-apps':
          return isUserAppsWarm(read.userId);
        case 'app-groups':
          return peek(cacheKeys.appGrantingGroups(read.appId)) !== null;
        case 'group-members':
          return peek(cacheKeys.groupMembers(read.groupId)) !== null;
        case 'group-rules':
          return peek(cacheKeys.ruleInventory(oktaOrigin)) !== null;
        case 'user-schema':
          return peek(cacheKeys.userSchema(oktaOrigin)) !== null;
      }
    },
    // No member count is held anywhere the quote can read synchronously yet, so
    // a roster is quoted as a named walk rather than a page count.
    memberCount: () => null,
  };
}
