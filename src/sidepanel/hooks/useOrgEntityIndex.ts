/**
 * @module sidepanel/hooks/useOrgEntityIndex
 * @description The panel's one read of the background-owned org snapshot: an id to entity lookup
 * over groups, rules and apps, a local name search over the same rows, and the app-group
 * assignments the snapshot card joins against. Every answer here costs zero requests.
 *
 * @remarks
 * - The mount belongs to exactly one owner, {@link module:sidepanel/contexts/OrgEntityIndexContext}
 *   in `App`, which is the only caller of {@link useOrgEntityIndexSource}. Surfaces read the
 *   published value through `useOrgEntityIndex`.
 * - The IndexedDB reads are shared per `(origin, collection)` by
 *   {@link module:sidepanel/cache/snapshotReader}, so a second mount would not add reads, but it
 *   would rebuild the three id Maps for every repaint.
 * - `complete` is load-bearing: an interrupted walk leaves real rows behind, and an id not in
 *   them yet is indistinguishable from one that does not exist.
 *   {@link OrgEntityIndex.isAuthoritative} therefore gates every negative answer: a miss on an
 *   incomplete collection is `'unknown'`, and the caller spends a request. A positive hit needs
 *   no gate, because the row came from Okta either way.
 * - Users are not indexed. A user id always answers `'unknown'`.
 */
import { useCallback, useMemo } from 'react';
import { useOrgSnapshot, type UseOrgSnapshotResult } from '../cache/useOrgSnapshot';
import type { OktaIdKind } from '../../shared/utils/oktaId';
import type { GroupRuleStatus, OktaGroupRule } from '../../shared/types';
import { ruleStatusBadge } from '../../shared/ruleUtils';
import type { OktaAppGroupAssignment, OktaAppListItem } from '../../shared/schemas/okta';
import type { RawOktaGroup } from '../components/groups/groupSummary';

/** The collections this index covers. `user` is deliberately absent: `lookup` answers `'unknown'`. */
export type IndexedKind = Extract<OktaIdKind, 'group' | 'rule' | 'app'>;

/**
 * Whether a rule is actually running, as the secondary line of its jump-result row.
 *
 * Exhaustive over {@link GroupRuleStatus}, never a two-way ternary: a
 * ternary has no arm for `INVALID` and defaults a rule Okta can no longer evaluate
 * into *Active*. Every word comes from {@link ruleStatusBadge}, the one place that
 * names a rule's status (Active, Inactive, Broken; `docs/claims.md`).
 *
 * @param status - The rule's status exactly as Okta reported it.
 * @returns The secondary line for the rule's jump-result row.
 */
export function ruleSearchSecondary(status: GroupRuleStatus): string {
  switch (status) {
    case 'ACTIVE':
    case 'INACTIVE':
    case 'INVALID':
      return ruleStatusBadge(status).text;
  }
}

/** A resolved entity, flattened to what a jump result row needs. */
export interface IndexedEntity {
  /** Which collection the row came from. */
  kind: IndexedKind;
  /** The Okta id. */
  id: string;
  /** Display name: a group's profile name, a rule's name, an app's label. */
  name: string;
  /**
   * One extra fact worth showing, when the collection cheaply carries one: a
   * rule's `ACTIVE`/`INACTIVE` status, an app's sign-on mode. `undefined` when
   * the row has nothing useful to add.
   */
  secondary?: string;
  /**
   * An app row's Okta `name`, the app type key (`oidc_client`, `salesforce`),
   * which {@link name} hides behind the human label. Only `kind: 'app'` rows carry
   * it, and only when the snapshot row reported one. The Admin Console's app route
   * is `/admin/app/{appName}/instance/{id}`, which cannot be built from the id.
   */
  appName?: string;
}

/**
 * The answer to a local lookup.
 *
 * `'unknown'` is a third state on purpose: it separates "this org has no such
 * entity" from "this snapshot cannot say", and only the first is safe to show a
 * reader.
 */
export type LocalLookup =
  { status: 'hit'; entity: IndexedEntity } | { status: 'miss' } | { status: 'unknown' };

/** What {@link useOrgEntityIndex} exposes. */
export interface OrgEntityIndex {
  /**
   * Resolve an id locally.
   *
   * @param kind - Which collection to look in. `user` is not indexed and always
   * answers `'unknown'`.
   * @param id - The Okta id.
   * @returns A hit, a supported miss, or `'unknown'` when the snapshot is not
   * authoritative enough to deny the id exists.
   */
  lookup: (kind: OktaIdKind, id: string) => LocalLookup;
  /**
   * Search one collection by name, locally.
   *
   * Scans the same flattened {@link IndexedEntity} rows {@link lookup} returns, so
   * a row found by name and one found by id carry the same fallbacks. Returns rows
   * and nothing else: it cannot report absence, because a collection whose walk
   * never finished still matches what it has; see {@link isAuthoritative}.
   *
   * @param kind - Which collection to scan.
   * @param query - Case-insensitive substring of the entity's name. Blank
   * returns `[]` rather than the whole org.
   * @param limit - Most rows to return. Defaults to 20, matching what Okta's own
   * type-ahead searches cap at, so a local section and a live one are the same size.
   */
  searchByName: (kind: IndexedKind, query: string, limit?: number) => IndexedEntity[];
  /**
   * Whether a collection's last walk finished, so a miss in it means "absent"
   * rather than "not fetched yet".
   */
  isAuthoritative: (kind: IndexedKind) => boolean;
  /**
   * The org every row here belongs to, or `null` when no org is connected. A
   * consumer holding its own origin compares against this before answering from
   * the index, so a panel mid-switch never answers one org's question from
   * another org's rows.
   */
  origin: string | null;
  /** The raw snapshot handles, for consumers that need counts or freshness. */
  groups: UseOrgSnapshotResult<RawOktaGroup>;
  rules: UseOrgSnapshotResult<OktaGroupRule>;
  apps: UseOrgSnapshotResult<OktaAppListItem>;
  /**
   * App-group assignments, keyed `${appId}::${groupId}`. Read through
   * {@link UseOrgSnapshotResult.records}, never `rows`: Okta returns only the
   * group's id on an assignment, so which app it belongs to exists in the key
   * alone.
   */
  appGroups: UseOrgSnapshotResult<OktaAppGroupAssignment>;
}

/** Options for {@link useOrgEntityIndexSource}. */
export interface UseOrgEntityIndexSourceOptions {
  /** Connected org origin; `null` reads nothing rather than another org's rows. */
  oktaOrigin: string | null | undefined;
  /** Live Okta tab the background routes through; `null` disables syncing. */
  targetTabId: number | null;
  /**
   * When `false` the store is still read and broadcasts still tracked, but no
   * sync is issued, because a hidden tab must not drive org-wide traffic.
   */
  enabled?: boolean;
}

/**
 * Most rows {@link OrgEntityIndex.searchByName} returns when the caller does not
 * say. 20, the same cap Okta's own `q=` type-ahead searches use, so a local
 * section and a live one in the same list are the same length.
 */
const DEFAULT_NAME_SEARCH_LIMIT = 20;

/** Reads a group's display name, falling back to its id rather than to blank. */
function groupName(group: RawOktaGroup): string {
  return group.profile?.name || group.id;
}

/** Reads an app's display label, preferring the human label over the API name. */
function appName(app: OktaAppListItem): string {
  return app.label || app.name || app.id;
}

/**
 * Index one org's groups, rules and apps from the local snapshot.
 *
 * Call this from `OrgEntityIndexProvider` and nowhere else: it is the mount: four
 * `useOrgSnapshot` subscriptions and the id Maps derived from them. Surfaces read the
 * provider's published value with `useOrgEntityIndex`; see
 * {@link module:sidepanel/contexts/OrgEntityIndexContext}.
 *
 * @param options - See {@link UseOrgEntityIndexSourceOptions}.
 * @returns See {@link OrgEntityIndex}.
 *
 * @example
 * ```tsx
 * // In the provider, once per panel:
 * const index = useOrgEntityIndexSource({ oktaOrigin, targetTabId, enabled });
 * // In a surface:
 * const index = useOrgEntityIndex();
 * const found = index.lookup('group', '00gFAKE0000000000001');
 * if (found.status === 'hit') showRow(found.entity);          // zero requests
 * else if (found.status !== 'miss') await fetchFromOkta();    // 'unknown'
 * ```
 */
export function useOrgEntityIndexSource({
  oktaOrigin,
  targetTabId,
  enabled = true,
}: UseOrgEntityIndexSourceOptions): OrgEntityIndex {
  const groups = useOrgSnapshot<RawOktaGroup>('groups', oktaOrigin, targetTabId, { enabled });
  const rules = useOrgSnapshot<OktaGroupRule>('rules', oktaOrigin, targetTabId, { enabled });
  const apps = useOrgSnapshot<OktaAppListItem>('apps', oktaOrigin, targetTabId, { enabled });
  const appGroups = useOrgSnapshot<OktaAppGroupAssignment>('appGroups', oktaOrigin, targetTabId, {
    enabled,
  });

  // One pass per collection per change, rather than a linear scan per keystroke.
  // The jump bar resolves on Enter, so this is not hot — but the Maps are also
  // what the report launchers will join over, and a scan there would be.
  const groupsById = useMemo(() => {
    const byId = new Map<string, IndexedEntity>();
    for (const group of groups.rows) {
      if (group.id) byId.set(group.id, { kind: 'group', id: group.id, name: groupName(group) });
    }
    return byId;
  }, [groups.rows]);

  const rulesById = useMemo(() => {
    const byId = new Map<string, IndexedEntity>();
    for (const rule of rules.rows) {
      if (!rule.id) continue;
      byId.set(rule.id, {
        kind: 'rule',
        id: rule.id,
        name: rule.name || rule.id,
        secondary: ruleSearchSecondary(rule.status),
      });
    }
    return byId;
  }, [rules.rows]);

  const appsById = useMemo(() => {
    const byId = new Map<string, IndexedEntity>();
    for (const app of apps.rows) {
      if (app.id)
        byId.set(app.id, { kind: 'app', id: app.id, name: appName(app), appName: app.name });
    }
    return byId;
  }, [apps.rows]);

  const isAuthoritative = useCallback(
    (kind: IndexedKind): boolean => {
      switch (kind) {
        case 'group':
          return groups.complete;
        case 'rule':
          return rules.complete;
        case 'app':
          return apps.complete;
      }
    },
    [groups.complete, rules.complete, apps.complete],
  );

  const searchByName = useCallback(
    (kind: IndexedKind, query: string, limit: number = DEFAULT_NAME_SEARCH_LIMIT) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return [];
      const byId = kind === 'group' ? groupsById : kind === 'rule' ? rulesById : appsById;
      const found: IndexedEntity[] = [];
      for (const entity of byId.values()) {
        if (!entity.name.toLowerCase().includes(needle)) continue;
        found.push(entity);
        if (found.length >= limit) break;
      }
      return found;
    },
    [groupsById, rulesById, appsById],
  );

  const lookup = useCallback(
    (kind: OktaIdKind, id: string): LocalLookup => {
      // Users are not in the snapshot — the largest and most personal collection
      // stays out of local storage — so a user id is always 'unknown' here and
      // always costs one request, stated rather than returned as a miss.
      if (kind === 'user') return { status: 'unknown' };

      const byId = kind === 'group' ? groupsById : kind === 'rule' ? rulesById : appsById;
      const entity = byId.get(id.trim());
      if (entity) return { status: 'hit', entity };
      return isAuthoritative(kind) ? { status: 'miss' } : { status: 'unknown' };
    },
    [groupsById, rulesById, appsById, isAuthoritative],
  );

  // Memoized because the published value is shared: four consumer hooks memoize on
  // the index object, so a fresh literal per provider render would re-derive in all
  // four for every unrelated re-render of the shell.
  const origin = oktaOrigin ?? null;
  return useMemo(
    () => ({ lookup, searchByName, isAuthoritative, origin, groups, rules, apps, appGroups }),
    [lookup, searchByName, isAuthoritative, origin, groups, rules, apps, appGroups],
  );
}
