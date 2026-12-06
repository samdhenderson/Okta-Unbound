/**
 * @module sidepanel/hooks/useGroupsLoader
 * @description Supplies the Groups tab's list from the background-owned org snapshot.
 *
 * @remarks
 * - This hook reads. The background walks groups and rules concurrently and streams them into
 *   IndexedDB; this hook maps what is there into `GroupSummary`s and repaints as more arrives,
 *   so a returning visit paints with no request at all.
 * - Rule attribution (`usedInRuleCount`, `hasRules`), push-group mappings from the `appGroups`
 *   collection, and source-app names from the `expand=app` embed are all joined here and cached
 *   nowhere: each is a function of collections that change on their own schedules.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { GroupSummary, OktaGroupRule, PushGroupMapping } from '../../shared/types';
import { detectConflicts, formatRuleForDisplay } from '../../shared/ruleUtils';
import { annotateGroupsWithRuleCounts } from '../../shared/rules/groupRuleIndex';
import { toGroupSummary, type RawOktaGroup } from '../components/groups/groupSummary';
import { useOrgSnapshot } from '../cache/useOrgSnapshot';
import { splitShardedId } from '../../shared/snapshot/types';
import type { OktaAppGroupAssignment, OktaAppListItem } from '../../shared/schemas/okta';
import { createLogger } from '../../shared/utils/logger';
import type { ReadFailure } from '../../shared/readFailure';

const log = createLogger('useGroupsLoader');

/** Inputs to {@link useGroupsLoader}. */
interface UseGroupsLoaderOptions {
  /** Connected Okta tab id; syncing is disabled while it is `null`. */
  targetTabId: number | null;
  /** Connected org origin, what the snapshot is scoped by. */
  oktaOrigin?: string | null;
  /** The shell's shared error setter (shows the banner on a load failure). */
  setError: Dispatch<SetStateAction<string | null>>;
  /** Switches the tab between live-search and cached-list modes. */
  setSearchMode: Dispatch<SetStateAction<'live' | 'cached'>>;
  /** Called after a successful load to clear live-search state. */
  onLoaded: () => void;
  /**
   * Whether the Groups tab is the visible one. The tab stays mounted while
   * hidden, and a hidden tab must not drive an org-wide walk.
   */
  enabled?: boolean;
}

/** What {@link useGroupsLoader} returns. */
export interface UseGroupsLoaderResult {
  /** The org's groups, rule-annotated, as far as the snapshot has them. */
  groups: GroupSummary[];
  /** `true` while a sync is in flight. */
  loading: boolean;
  /**
   * Whether the snapshot's last group walk finished. `false` means the list is a
   * genuine prefix of the org, not the whole of it.
   */
  complete: boolean;
  /** Epoch millis the groups were last fully walked, or `null`. */
  lastFullWalkAt: number | null;
  /** Why the last load the admin asked for failed, as a reason code, or `null`. */
  loadFailure: ReadFailure | null;
  /**
   * Ask the background to bring this org up to date.
   *
   * @param force - Skip the cheap delta/drift modes and walk the org in full;
   * what a user-pressed **Refresh** means. Leave it off for "get me the groups"
   * so the freshness ladder picks the cheapest honest mode.
   * @param options.silent - For a sync the user did not ask for (the tab's
   * activation top-up): a failure is logged, not bannered, and an existing banner
   * is left alone. A success repaints exactly as a loud load does.
   */
  loadAllGroups: (force?: boolean, options?: { silent?: boolean }) => Promise<void>;
}

/**
 * Read the org's groups from the snapshot, rule-annotated and ready for the list.
 */
export function useGroupsLoader({
  targetTabId,
  oktaOrigin,
  setError,
  setSearchMode,
  onLoaded,
  enabled = true,
}: UseGroupsLoaderOptions): UseGroupsLoaderResult {
  const groupSnapshot = useOrgSnapshot<RawOktaGroup>('groups', oktaOrigin, targetTabId, {
    enabled,
  });
  const ruleSnapshot = useOrgSnapshot<OktaGroupRule>('rules', oktaOrigin, targetTabId, {
    enabled,
  });
  const appSnapshot = useOrgSnapshot<OktaAppListItem>('apps', oktaOrigin, targetTabId, {
    enabled,
  });
  const appGroupSnapshot = useOrgSnapshot<OktaAppGroupAssignment>(
    'appGroups',
    oktaOrigin,
    targetTabId,
    { enabled },
  );

  const { rows: rawGroups } = groupSnapshot;
  const { rows: rawRules } = ruleSnapshot;
  const { rows: rawApps } = appSnapshot;
  // Records, not rows: which app an assignment belongs to lives in the storage
  // key, because Okta returns only the assigned group's id on an assignment.
  const { records: assignmentRecords } = appGroupSnapshot;

  /** App id → the label to show for it. */
  const appNames = useMemo(() => {
    const byId = new Map<string, string>();
    for (const app of rawApps) {
      const label = app.label || app.name;
      if (app.id && label) byId.set(app.id, label);
    }
    return byId;
  }, [rawApps]);

  /** Group id → the push mappings targeting it. */
  const mappingsByGroup = useMemo(() => {
    const byGroup = new Map<string, PushGroupMapping[]>();
    for (const record of assignmentRecords) {
      const key = splitShardedId(record.id);
      if (!key) continue;
      const appId = key.shardKey;
      const assignment = record.entity;
      // The `_links` href is the authoritative group reference; the key's half is
      // the fallback, and the two agree in every response Okta actually sends.
      const linked = assignment._links?.group?.href?.split('/').pop();
      const groupId = linked || key.entityId;
      if (!groupId) continue;

      const mappings = byGroup.get(groupId) ?? [];
      mappings.push({
        mappingId: assignment.id || `${appId}_${groupId}`,
        sourceUserGroupId: groupId,
        targetGroupName: assignment.profile?.name || assignment.profile?.groupName || '',
        priority: assignment.priority,
        appId,
        appName: appNames.get(appId),
      });
      byGroup.set(groupId, mappings);
    }
    return byGroup;
  }, [appNames, assignmentRecords]);

  // Keyed on the rules alone: `detectConflicts` is quadratic in the rule count,
  // and a streamed groups page must not pay it again for rules that did not move.
  // `formatRuleForDisplay` is passed no `currentGroupId`: these rules are
  // org-wide, so baking one group's `affectsCurrentGroup` flag into them would
  // be wrong for every other row.
  const displayRules = useMemo(() => {
    if (rawRules.length === 0) return null;
    const conflicts = detectConflicts(rawRules);
    return rawRules.map((rule) => formatRuleForDisplay(rule, undefined, conflicts));
  }, [rawRules]);

  const baseSummaries = useMemo(() => rawGroups.map(toGroupSummary), [rawGroups]);

  const groups = useMemo(() => {
    const summaries = displayRules
      ? annotateGroupsWithRuleCounts(baseSummaries, displayRules)
      : baseSummaries;
    if (mappingsByGroup.size === 0 && appNames.size === 0) return summaries;

    return summaries.map((group) => {
      const mappings = mappingsByGroup.get(group.id);
      const updates: Partial<GroupSummary> = {};
      if (mappings && mappings.length > 0) updates.pushMappings = mappings;
      // The group walk's `expand=app` embed usually names the source app already;
      // the inventory answers for the rows where it did not, at no request cost.
      if (!group.sourceAppName && group.sourceAppId) {
        const appName = appNames.get(group.sourceAppId);
        if (appName && appName !== group.sourceAppId) updates.sourceAppName = appName;
      }
      return Object.keys(updates).length > 0 ? { ...group, ...updates } : group;
    });
  }, [appNames, baseSummaries, displayRules, mappingsByGroup]);

  const { sync: syncGroups } = groupSnapshot;
  // Whether the last *user-asked* load failed. A silent top-up's failure is logged,
  // not shown, so the snapshot's own `failure` is gated on this.
  const [loadFailed, setLoadFailed] = useState(false);

  const loadAllGroups = useCallback(
    async (force: boolean = false, { silent = false }: { silent?: boolean } = {}) => {
      // A silent sync neither clears a banner the user is reading nor raises one
      // for work they never asked for; the next activation retries it.
      if (!silent) {
        setError(null);
        setLoadFailed(false);
      }
      // One request syncs the whole org, so only the groups hook issues it; the
      // rules hook repaints off the same walk's broadcast. Unforced by default —
      // "Load All Groups" and the empty-state CTA mean "get me the groups", so
      // the delta and drift modes stay reachable. Only Refresh forces.
      const failure = await syncGroups(force);
      if (failure) {
        // A reason code only — the failure text can carry an endpoint.
        if (silent) log.warn('Background groups sync failed', { code: 'groups_topup_failed' });
        else {
          setError(failure);
          setLoadFailed(true);
        }
        return;
      }
      setSearchMode('cached');
      onLoaded();
    },
    [onLoaded, setError, setSearchMode, syncGroups],
  );

  // A seeded snapshot is a cached list, so the tab shows it rather than sitting
  // in live-search mode with real rows already in hand.
  const hasRows = rawGroups.length > 0;
  useEffect(() => {
    if (hasRows) setSearchMode('cached');
  }, [hasRows, setSearchMode]);

  return {
    groups,
    loading: groupSnapshot.isSyncing || groupSnapshot.isReading,
    complete: groupSnapshot.complete,
    lastFullWalkAt: groupSnapshot.lastFullWalkAt,
    loadAllGroups,
    loadFailure: loadFailed ? groupSnapshot.failure : null,
  };
}
