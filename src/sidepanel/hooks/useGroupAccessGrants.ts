/**
 * @module sidepanel/hooks/useGroupAccessGrants
 * @description Loads what membership in a group actually grants: the apps it is
 * assigned to, and the admin roles it carries for every member.
 *
 * Two requests per open — `GET /api/v1/groups/{id}/apps?limit=200` and
 * `GET /api/v1/groups/{id}/roles` — gated on `isActive` via {@link useOwedLoad}
 * so a hidden tab issues no API traffic. Read-only.
 *
 * The two axes fail differently. An apps failure is a real error
 * (`appsStatus: 'error'`). A roles failure is usually a `403` for a
 * non-super-admin session, so it degrades to `rolesStatus: 'unavailable'` and
 * the caller hides the subsection — distinct from `'available'` with an empty
 * list, which is a confirmed "this group carries no admin role".
 */

import { useCallback, useRef, useState } from 'react';
import { z } from 'zod';
import { useOwedLoad } from './useOwedLoad';
import { useOktaApi } from './useOktaApi';
import { fetchAllPages, OKTA_PAGE_SIZE } from '../../shared/utils/oktaPagination';
import { oktaAppListItemSchema } from '../../shared/schemas/okta';
import { createLogger } from '../../shared/utils/logger';
import type { SourceStatus } from './useGroupSource';

const log = createLogger('useGroupAccessGrants');

/**
 * One app this group is assigned to, reduced to what the view shows.
 *
 * Validated leniently against {@link oktaAppListItemSchema} — only `id` is
 * required — so an app row missing every optional field still renders (with an
 * id-derived fallback label) instead of vanishing.
 */
export interface AppGrant {
  /** Okta app id, used for the {@link EntityLink} deep link into the Apps tab. */
  id: string;
  /** Display label. */
  label: string;
  /**
   * The app's Okta `name` — the app *type* key (`oidc_client`, `salesforce`),
   * not the display label. The Admin Console's app route is
   * `/admin/app/{name}/instance/{id}`, so the id alone cannot open the app.
   * Absent means the org reported no name and the link is withheld.
   */
  name?: string;
  /**
   * Okta lifecycle status (`ACTIVE`, `INACTIVE`, …), when the row reported one.
   * Absent is genuinely unknown — render nothing, not an "Unknown" badge.
   */
  status?: string;
  /** Sign-on mode, when the row reported one. Same optionality contract as {@link status}. */
  signOnMode?: string;
  /** When Okta last updated the app, when the row reported a parseable date. */
  lastUpdated?: Date;
}

/**
 * One admin role granted to every member of this group.
 *
 * Carries no resource scope: `GET /api/v1/groups/{id}/roles` reports the role
 * type but not which apps or groups it applies to. Render this as "a role is
 * granted", never as a fully-resolved permission.
 */
export interface RoleGrant {
  /** Okta role assignment id. Not a navigable entity — roles have no detail view. */
  id: string;
  /** Role type label (e.g. "Application Administrator"). */
  label: string;
}

/**
 * Whether the admin-roles read could be completed.
 *
 * - `'loading'` — the request is in flight.
 * - `'available'` — the read succeeded; `roles` is the confirmed (possibly
 *   empty) list.
 * - `'unavailable'` — the read failed (most commonly a `403`). `roles` is `[]`,
 *   which is **not** the same claim as `'available'` with an empty list.
 */
export type RolesReadStatus = 'loading' | 'available' | 'unavailable';

/**
 * Lenient row schema for `GET /api/v1/groups/{id}/roles`: only `id` is
 * required, and unknown fields pass through.
 */
const oktaGroupRoleRowSchema = z
  .object({
    id: z.string(),
    label: z.string().optional(),
    type: z.string().optional(),
  })
  .passthrough();

/** Return shape of {@link useGroupAccessGrants}. */
export interface UseGroupAccessGrantsReturn {
  /** Apps this group is assigned to. */
  apps: AppGrant[];
  /** Status of the app-assignment read. */
  appsStatus: SourceStatus;
  /** Error message when the app-assignment read failed. */
  appsError: string | null;
  /** Admin roles granted to every member of this group. */
  roles: RoleGrant[];
  /** Whether the admin-roles read could be completed. See {@link RolesReadStatus}. */
  rolesStatus: RolesReadStatus;
  /**
   * Re-run both reads for the group currently held, ignoring the once-per-input
   * latch that governs the automatic load. The only re-run this hook exposes;
   * nothing re-runs on its own. Both axes return to their loading status
   * immediately.
   */
  reload: () => void;
}

/** Reduce a validated app-list row to what the view renders. */
function toAppGrant(app: {
  id: string;
  label?: string;
  name?: string;
  status?: string;
  signOnMode?: string;
  lastUpdated?: string | null;
}): AppGrant {
  // An unparseable timestamp is dropped, never surfaced as `Invalid Date`.
  const lastUpdated = app.lastUpdated ? new Date(app.lastUpdated) : undefined;
  return {
    id: app.id,
    label: app.label ?? app.name ?? app.id,
    name: app.name,
    status: app.status,
    signOnMode: app.signOnMode,
    lastUpdated: lastUpdated && !Number.isNaN(lastUpdated.getTime()) ? lastUpdated : undefined,
  };
}

/** Reduce a validated role row to what the view renders. */
function toRoleGrant(role: { id: string; label?: string; type?: string }): RoleGrant {
  return { id: role.id, label: role.label ?? role.type ?? 'Admin role' };
}

/**
 * Resolve what membership in a group grants: the apps it is assigned to, plus
 * any admin roles it carries.
 *
 * @param groupId - Group to look up.
 * @param targetTabId - Connected Okta tab id (the load no-ops when absent).
 * @param enabled - Whether the hosting tab is the visible one. The Group Detail
 *   view stays mounted while another top-level tab is selected, and a new
 *   `targetTabId` re-arms the load — so while this is `false` the load is
 *   **deferred, not dropped**, and runs once the view is on screen again.
 *   Defaults to `true`.
 * @returns The apps and roles axes, each with its own status — see
 *   {@link UseGroupAccessGrantsReturn}.
 */
export function useGroupAccessGrants(
  groupId: string,
  targetTabId?: number,
  enabled = true,
): UseGroupAccessGrantsReturn {
  const api = useOktaApi({ targetTabId: targetTabId ?? null });
  const { makeApiRequest } = api;

  const [apps, setApps] = useState<AppGrant[]>([]);
  const [appsStatus, setAppsStatus] = useState<SourceStatus>('loading');
  const [appsError, setAppsError] = useState<string | null>(null);

  const [roles, setRoles] = useState<RoleGrant[]>([]);
  const [rolesStatus, setRolesStatus] = useState<RolesReadStatus>('loading');

  // Guards a stale load (the view switched groups mid-flight) from writing state.
  const runIdRef = useRef(0);

  // Reset to the loading state during render when the group changes — the React
  // derive-state-from-props pattern, so the caller never paints one group's grants
  // under another group's heading. Doing it in an effect would both flash the
  // stale list and trip `react-hooks/set-state-in-effect`.
  const [lastGroupId, setLastGroupId] = useState(groupId);
  if (groupId !== lastGroupId) {
    setLastGroupId(groupId);
    setApps([]);
    setAppsStatus('loading');
    setAppsError(null);
    setRoles([]);
    setRolesStatus('loading');
  }

  /**
   * Issue both reads for `groupId`. Shared by the owed automatic load and by
   * {@link UseGroupAccessGrantsReturn.reload}, so the manual path can never
   * drift from the automatic one.
   */
  const load = useCallback(() => {
    const runId = ++runIdRef.current;
    setAppsStatus('loading');
    setAppsError(null);
    setRolesStatus('loading');

    fetchAllPages(
      (url) => makeApiRequest(url, { reason: 'Load group app assignments' }),
      `/api/v1/groups/${encodeURIComponent(groupId)}/apps?limit=${OKTA_PAGE_SIZE}`,
      {
        schema: oktaAppListItemSchema,
        context: 'GET /api/v1/groups/{id}/apps',
      },
    )
      .then((items) => {
        if (runId !== runIdRef.current) return;
        setApps(items.map(toAppGrant));
        setAppsStatus('done');
      })
      .catch((err) => {
        if (runId !== runIdRef.current) return;
        log.error('Failed to load group app assignments:', err);
        setAppsError(err instanceof Error ? err.message : 'Failed to load app assignments');
        setAppsStatus('error');
      });

    fetchAllPages(
      (url) => makeApiRequest(url, { reason: 'Load group admin roles' }),
      `/api/v1/groups/${encodeURIComponent(groupId)}/roles`,
      {
        schema: oktaGroupRoleRowSchema,
        context: 'GET /api/v1/groups/{id}/roles',
      },
    )
      .then((items) => {
        if (runId !== runIdRef.current) return;
        setRoles(items.map(toRoleGrant));
        setRolesStatus('available');
      })
      .catch((err) => {
        if (runId !== runIdRef.current) return;
        // A 403 here is expected for a non-super-admin session, so this logs at
        // debug and degrades to hidden. Identifier only — never the response body.
        log.debug('Group admin-roles read unavailable (degrading to hidden)', {
          groupId,
          message: err instanceof Error ? err.message : String(err),
        });
        setRoles([]);
        setRolesStatus('unavailable');
      });
  }, [groupId, makeApiRequest]);

  // A load is owed whenever the group or the API target changes, and is paid the
  // next time the view is visible.
  useOwedLoad(targetTabId == null ? groupId : `${targetTabId}:${groupId}`, enabled, load);

  return { apps, appsStatus, appsError, roles, rolesStatus, reload: load };
}
