/**
 * @module sidepanel/hooks/groupAdminRoles
 * @description The one read of a group's admin roles, `GET /api/v1/groups/{id}/roles`,
 * shared by the group detail's access section (`useGroupAccessGrants`) and the rule
 * builder's admin-target preflight.
 *
 * @remarks
 * - Both callers use this one read, so the two never validate the response differently.
 * - Rows are validated leniently: only `id` is required and unknown fields pass through.
 * - A failed read throws `PaginatedFetchError`, whose `status` tells a `403` (the session
 *   may not read roles) from any other failure.
 * - Nothing here logs.
 */
import { z } from 'zod';
import { fetchAllPages } from '../../shared/utils/oktaPagination';
import type { RequestResult } from '../../shared/scheduler/types';
import type { MakeApiRequestOptions } from './useOktaApi/core';

/**
 * One admin role granted to every member of a group.
 *
 * @remarks
 * - Carries no resource scope: `GET /api/v1/groups/{id}/roles` reports the role type but
 *   not which apps or groups it applies to.
 * - Render this as "a role is granted", never as a fully-resolved permission.
 */
export interface RoleGrant {
  /** Okta role assignment id. Roles are not a navigable entity: they have no detail view. */
  id: string;
  /** Role type label (e.g. "Application Administrator"). */
  label: string;
}

/** Lenient row schema for `GET /api/v1/groups/{id}/roles`. */
const oktaGroupRoleRowSchema = z
  .object({
    id: z.string(),
    label: z.string().optional(),
    type: z.string().optional(),
  })
  .passthrough();

/** Reduce a validated role row to what a view renders. */
function toRoleGrant(role: { id: string; label?: string; type?: string }): RoleGrant {
  return { id: role.id, label: role.label ?? role.type ?? 'Admin role' };
}

/**
 * Read the admin roles a group grants its members.
 *
 * @param makeApiRequest - The panel's scheduled request function.
 * @param groupId - The group to read.
 * @param reason - The request's label in the request log.
 * @returns The confirmed (possibly empty) role list.
 * @throws `PaginatedFetchError` when Okta refuses or fails the read.
 */
export function readGroupAdminRoles(
  makeApiRequest: (endpoint: string, options: MakeApiRequestOptions) => Promise<RequestResult>,
  groupId: string,
  reason: string,
): Promise<RoleGrant[]> {
  return fetchAllPages(
    (url) => makeApiRequest(url, { reason }),
    `/api/v1/groups/${encodeURIComponent(groupId)}/roles`,
    { schema: oktaGroupRoleRowSchema, context: 'GET /api/v1/groups/{id}/roles' },
  ).then((rows) => rows.map(toRoleGrant));
}
