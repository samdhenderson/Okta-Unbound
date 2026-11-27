/**
 * @module sidepanel/components/apps/detail/useAppAccess
 * @description The Access pane's data: the org snapshot's groups, rules and
 * apps, plus the app's group assignments, joined by
 * {@link module:sidepanel/components/apps/detail/appAccess.buildAppAccess}.
 *
 * The group assignments come from the snapshot when it walked this app — its
 * `appGroups` collection covers the apps that push groups — and otherwise from
 * one live walk of `/api/v1/apps/{id}/groups` (one request per 200 groups),
 * cached under `cacheKeys.appGroupAssignments`. A snapshot answer is used only
 * when the collection finished and holds rows for this app: a push app with no
 * groups stores no rows, and nothing distinguishes it from an app never walked,
 * so that case reads live rather than claiming zero.
 *
 * The snapshot is read, never synced from here: the Apps list owns that sync.
 */
import { useMemo } from 'react';
import { useOrgSnapshot } from '../../../cache/useOrgSnapshot';
import { cacheKeys, TTL_SHORT } from '../../../cache/keys';
import { splitShardedId } from '../../../../shared/snapshot/types';
import type { GroupType, OktaGroupRule } from '../../../../shared/types';
import type { OktaAppGroupAssignment, OktaAppListItem } from '../../../../shared/schemas/okta';
import type { RawOktaGroup } from '../../groups/groupSummary';
import type { AppReadOutcome } from '../../../hooks/useOktaApi/appDetailOperations';
import { buildAppAccess, type AppAccessModel } from './appAccess';
import { useAppRead } from './useAppRead';

/** A snapshot group's type code, when it is one Okta defines. */
function groupTypeOf(group: RawOktaGroup | undefined): GroupType | null {
  const type = group?.type;
  return type === 'OKTA_GROUP' || type === 'APP_GROUP' || type === 'BUILT_IN' ? type : null;
}

/** The collections the Access answer needs before it can be stated. */
export const ACCESS_SOURCES_TOTAL = 4;

/** `enabled: false`: read the store and follow its broadcasts, but never sync. */
const READ_ONLY = { enabled: false } as const;

/** Where the Access answer stands. */
export type AppAccessState =
  /** Still reading: `read` of `total` sources are complete. */
  | { kind: 'syncing'; read: number; total: number }
  | { kind: 'ready'; model: AppAccessModel }
  /** Okta refused the live group-assignment read (403). */
  | { kind: 'refused' }
  /** The live group-assignment read failed. */
  | { kind: 'failed' };

/** Options for {@link useAppAccess}. */
export interface UseAppAccessOptions {
  /** The app, or `undefined` while no rung is open — every read is then idle. */
  appId: string | undefined;
  oktaOrigin: string | null | undefined;
  targetTabId: number | null;
  /** Whether the Apps tab is the visible one. */
  isActive: boolean;
  /** The live read, used only when the snapshot did not walk this app. */
  listAppGroupAssignments: (appId: string) => Promise<AppReadOutcome<OktaAppGroupAssignment[]>>;
  /** People with an individual assignment, once counted. */
  individualCount?: number;
}

/** What {@link useAppAccess} exposes. */
export interface UseAppAccessResult {
  state: AppAccessState;
  /** The assigned-group count, once the assignments are known — for the header. */
  groupCount?: number;
  /** Names a group id from the snapshot; `undefined` for a group it does not hold. */
  resolveGroupName: (groupId: string) => string | undefined;
  /**
   * A group's type code from the snapshot; `null` for a group it does not hold
   * or one Okta sent without a type — never defaulted.
   */
  resolveGroupType: (groupId: string) => GroupType | null;
  /** Re-read the live assignments, when that is where they came from. */
  reload: () => void;
}

/**
 * Join the snapshot and the app's group assignments into the Access answer.
 *
 * @param options - See {@link UseAppAccessOptions}.
 */
export function useAppAccess({
  appId,
  oktaOrigin,
  targetTabId,
  isActive,
  listAppGroupAssignments,
  individualCount,
}: UseAppAccessOptions): UseAppAccessResult {
  const groups = useOrgSnapshot<RawOktaGroup>('groups', oktaOrigin, targetTabId, READ_ONLY);
  const rules = useOrgSnapshot<OktaGroupRule>('rules', oktaOrigin, targetTabId, READ_ONLY);
  const apps = useOrgSnapshot<OktaAppListItem>('apps', oktaOrigin, targetTabId, READ_ONLY);
  const appGroups = useOrgSnapshot<OktaAppGroupAssignment>(
    'appGroups',
    oktaOrigin,
    targetTabId,
    READ_ONLY,
  );

  const snapshotRows = useMemo(() => {
    if (!appId) return [];
    return appGroups.records
      .filter((record) => splitShardedId(record.id)?.shardKey === appId)
      .map((record) => record.entity);
  }, [appGroups.records, appId]);
  const fromSnapshot = appGroups.complete && snapshotRows.length > 0;

  const live = useAppRead<OktaAppGroupAssignment[]>({
    cacheKey: appId && !fromSnapshot ? cacheKeys.appGroupAssignments(appId) : null,
    read: () => listAppGroupAssignments(appId ?? ''),
    // Waits for the store's first read, so a covered app never spends the request.
    ready: isActive && targetTabId !== null && !appGroups.isReading,
    ttl: TTL_SHORT,
  });

  const liveRows = live.state.kind === 'read' ? live.state.value : undefined;
  const assignments = fromSnapshot ? snapshotRows : liveRows;

  const groupsById = useMemo(() => {
    const byId = new Map<string, RawOktaGroup>();
    for (const group of groups.rows) if (group.id) byId.set(group.id, group);
    return byId;
  }, [groups.rows]);

  const appsById = useMemo(() => {
    const byId = new Map<string, OktaAppListItem>();
    for (const app of apps.rows) if (app.id) byId.set(app.id, app);
    return byId;
  }, [apps.rows]);

  const sourcesComplete = groups.complete && rules.complete && apps.complete;
  const model = useMemo(
    () =>
      appId && assignments && sourcesComplete
        ? buildAppAccess({
            appId,
            assignments,
            groupsById,
            rules: rules.rows,
            appsById,
            individualCount,
          })
        : undefined,
    [appId, assignments, sourcesComplete, groupsById, rules.rows, appsById, individualCount],
  );

  let state: AppAccessState;
  if (!fromSnapshot && live.state.kind === 'forbidden') state = { kind: 'refused' };
  else if (!fromSnapshot && live.state.kind === 'failed') state = { kind: 'failed' };
  else if (model) state = { kind: 'ready', model };
  else {
    const done = [groups.complete, rules.complete, apps.complete, assignments !== undefined];
    state = {
      kind: 'syncing',
      read: done.filter(Boolean).length,
      total: ACCESS_SOURCES_TOTAL,
    };
  }

  const resolveGroupName = useMemo(
    () => (groupId: string) => groupsById.get(groupId)?.profile?.name || undefined,
    [groupsById],
  );

  const resolveGroupType = useMemo(
    () => (groupId: string) => groupTypeOf(groupsById.get(groupId)),
    [groupsById],
  );

  return {
    state,
    resolveGroupType,
    groupCount: assignments ? new Set(assignments.map((row) => row.id)).size : undefined,
    resolveGroupName,
    reload: live.reload,
  };
}
