/**
 * @module sidepanel/components/groups/detail/GroupAccessSection
 * @description What membership in this group actually buys: the apps the group is assigned
 * to, plus any admin roles it grants to every member.
 *
 * @remarks
 * - Presentational: the caller owns
 *   {@link sidepanel/hooks/useGroupAccessGrants.useGroupAccessGrants} and passes its state
 *   through, so this can be storied in every state without a network.
 * - Roles carry a caveat, never a bare claim. `GET /api/v1/groups/{id}/roles` reports the
 *   role *type* but not which apps or groups it is scoped to, so each role renders as a
 *   {@link Badge} labelled "role assigned (scope not shown)" rather than as a resolved
 *   permission.
 * - Apps are {@link GroupAppRow} disclosures fed by the pure
 *   {@link module:sidepanel/components/groups/groupAppSource}, at no extra request: the
 *   app-assignment read already carries status, sign-on mode and timestamps.
 * - Push mappings are joined in as an annotation. {@link GroupPushSection} stays
 *   authoritative, because a group can be pushed to an app it is not assigned to.
 * - "Unavailable" is not "no roles". The roles read commonly `403`s for a non-super-admin
 *   session, so `'unavailable'` hides the subsection entirely. That is distinct from
 *   `'available'` with an empty list, a confirmed "this group carries no admin role", which
 *   renders as explicit text.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Badge, DetailSection, EmptyState, LoadingSpinner, ReadFailureAlert } from '../../shared';
import type { ReadFailure } from '../../../../shared/readFailure';
import GroupAppRow from './GroupAppRow';
import { toGroupAppRows } from '../groupAppSource';
import type { AppGrant, RoleGrant, RolesReadStatus } from '../../../hooks/useGroupAccessGrants';
import type { SourceStatus } from '../../../hooks/useGroupSource';
import type { PushGroupMapping } from '../../../../shared/types';

/** Props for {@link GroupAccessSection}. */
interface GroupAccessSectionProps {
  /** Apps this group is assigned to. */
  apps: AppGrant[];
  /** Status of the app-assignment read. */
  appsStatus: SourceStatus;
  /** Why the app-assignment read failed, or `null`. */
  appsFailure: ReadFailure | null;
  /** The section's own reload, offered as Retry when the failure is retryable. */
  onRetry?: () => void;
  /** Admin roles granted to every member of this group. */
  roles: RoleGrant[];
  /**
   * Whether the admin-roles read could be completed. `'unavailable'` hides the
   * roles subsection; it is not the same as a confirmed empty list. See the
   * module doc.
   */
  rolesStatus: RolesReadStatus;
  /**
   * The group's push mappings, joined onto the app rows. **`undefined` means the
   * enrichment did not run** and no row says anything about push; an empty array
   * is the loaded fact that this group is pushed nowhere.
   */
  pushMappings?: PushGroupMapping[];
  /** Okta org origin for per-app Admin Console links (null when unknown). */
  oktaOrigin?: string | null;
}

/** Tooltip explaining why a role's resource scope is never shown. */
const ROLE_SCOPE_CAVEAT =
  "Okta's group-roles listing reports the role type but not which apps or groups it applies to, so this is not the full grant.";

/** One granted role: its type label plus a caveat badge, never the label alone. */
const RoleRow: React.FC<{ role: RoleGrant }> = ({ role }) => (
  <li className="flex items-center justify-between gap-2">
    <span className="text-sm text-neutral-700">{role.label}</span>
    <Badge variant="neutral" title={ROLE_SCOPE_CAVEAT}>
      role assigned (scope not shown)
    </Badge>
  </li>
);

/**
 * Renders what membership in this group actually grants: the apps it is
 * assigned to, plus any admin roles it carries.
 */
const GroupAccessSection: React.FC<GroupAccessSectionProps> = ({
  apps,
  appsStatus,
  appsFailure,
  onRetry,
  roles,
  rolesStatus,
  pushMappings,
  oktaOrigin,
}) => {
  const rows = useMemo(() => toGroupAppRows(apps, pushMappings), [apps, pushMappings]);

  /* Open rows live here rather than in each row, so a re-render of the section
     cannot close one. */
  const [openAppIds, setOpenAppIds] = useState<ReadonlySet<string>>(() => new Set());
  const toggleRow = useCallback((appId: string) => {
    setOpenAppIds((previous) => {
      const next = new Set(previous);
      if (!next.delete(appId)) next.add(appId);
      return next;
    });
  }, []);

  const loading = appsStatus === 'loading' || rolesStatus === 'loading';
  // A *confirmed* zero: the roles read succeeded and came back empty.
  // `'unavailable'` must never satisfy this — that is "couldn't read".
  const confirmedNoRoles = rolesStatus === 'available' && roles.length === 0;
  const genuinelyEmpty = !loading && appsStatus === 'done' && apps.length === 0 && confirmedNoRoles;

  return (
    <DetailSection
      title="Grants access to"
      description="What membership in this group actually gives a member."
    >
      {loading ? (
        <LoadingSpinner size="sm" message="Loading access grants…" centered />
      ) : appsStatus === 'error' ? (
        <ReadFailureAlert
          subject="The app assignments did not load."
          failure={appsFailure ?? { code: 'unreported' }}
          onRetry={onRetry}
        />
      ) : genuinelyEmpty ? (
        <EmptyState
          icon="shield"
          title="No access granted"
          description="This group is not assigned to any app and carries no admin role."
        />
      ) : (
        <div className="space-y-4">
          <div>
            <h3 className="text-xs font-medium text-neutral-600">
              Assigned apps{apps.length > 0 && ` (${apps.length})`}
            </h3>
            {rows.length === 0 ? (
              <p className="mt-1.5 text-sm text-neutral-500">Not assigned to any app.</p>
            ) : (
              <ul className="mt-1.5 space-y-1.5">
                {rows.map((row) => (
                  <GroupAppRow
                    key={row.id}
                    row={row}
                    expanded={openAppIds.has(row.id)}
                    onToggle={toggleRow}
                    oktaOrigin={oktaOrigin}
                  />
                ))}
              </ul>
            )}
          </div>

          {rolesStatus === 'available' && (
            <div>
              <h3 className="text-xs font-medium text-neutral-600">
                Admin roles{roles.length > 0 && ` (${roles.length})`}
              </h3>
              {roles.length === 0 ? (
                <p className="mt-1.5 text-sm text-neutral-500">No admin role granted.</p>
              ) : (
                <ul className="mt-1.5 space-y-1.5">
                  {roles.map((role) => (
                    <RoleRow key={role.id} role={role} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </DetailSection>
  );
};

export default GroupAccessSection;
