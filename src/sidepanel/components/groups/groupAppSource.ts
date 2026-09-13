/**
 * @module sidepanel/components/groups/groupAppSource
 * @description Pure derivation of the Access tab's app rows: one display model
 * per assigned app.
 *
 * No React and no I/O, so scrolling this list cannot start work. Everything a
 * row shows comes from the app-assignment walk `useGroupAccessGrants` already
 * paid for, plus the push mappings the group load enriched.
 *
 * **Absent is not a value.** Every field past the id is optional in the schema
 * by design, so a row states a fact only when it has one: no status means no
 * badge, not an "Unknown" badge.
 *
 * **Push stays three-state.** {@link GroupAppPush} keeps `unknown` (the group
 * load's push enrichment never ran) apart from `not-pushed` (a loaded fact); an
 * `unknown` row says nothing about push at all.
 *
 * `GroupPushSection` is not replaced by this. A group can be pushed to an app it
 * is not assigned to, so that app never appears in this list — the join here is
 * an annotation on the apps that do appear; the section remains the complete
 * account.
 */
import { appStatusVariant, type AppStatusVariant } from '../apps/appFilters';
import type { AppGrant } from '../../hooks/useGroupAccessGrants';
import type { PushGroupMapping } from '../../../shared/types';

/**
 * Whether this group's membership is pushed out to the app. Three states, not a
 * boolean: `unknown` is the push enrichment not having run, and must never
 * render as "no".
 */
export type GroupAppPush =
  | { state: 'unknown' }
  | { state: 'not-pushed' }
  | {
      state: 'pushed';
      /**
       * The group the push writes into. Always carried, but Okta can return it
       * empty — a consumer must treat an empty string as "not named" rather than
       * rendering "Writes into .".
       */
      targetGroupName: string;
      /** Okta's assignment priority. A priority, never a state — see `GroupPushSection`. */
      priority?: number;
    };

/** One rendered row of the Access tab's assigned-app list. */
export interface GroupAppRowModel {
  /** Okta app id. */
  id: string;
  /** Display label. */
  label: string;
  /**
   * The app's Okta `name` — the app type key the Admin Console route is built
   * from. Absent ⇒ the row's "Open in Okta" link is withheld.
   */
  name?: string;
  /** Okta lifecycle status, when the row reported one. Absent ⇒ no badge. */
  status?: string;
  /** Badge variant for {@link status}, from the shared app-status mapping. */
  statusVariant: AppStatusVariant;
  /** Sign-on mode, when the row reported one. Absent ⇒ the line is omitted. */
  signOnMode?: string;
  /** When Okta last updated the app, when the row reported it. */
  lastUpdated?: Date;
  /** Whether this group's membership is pushed to the app. */
  push: GroupAppPush;
}

/**
 * Build the Access tab's app rows.
 *
 * @param apps - The group's app assignments, as walked by `useGroupAccessGrants`.
 * @param pushMappings - The group's push mappings. **`undefined` means the
 * enrichment did not run** and every row's push state is `unknown`; an empty
 * array is the loaded fact that this group is pushed nowhere.
 * @returns One model per app, in the order the assignments arrived. Pure.
 */
export function toGroupAppRows(
  apps: readonly AppGrant[],
  pushMappings: readonly PushGroupMapping[] | undefined,
): GroupAppRowModel[] {
  // Built once rather than scanned per row: a group assigned to 200 apps and
  // pushed to 50 of them would otherwise be 10,000 comparisons.
  const byAppId = new Map<string, PushGroupMapping>();
  for (const mapping of pushMappings ?? []) {
    if (!byAppId.has(mapping.appId)) byAppId.set(mapping.appId, mapping);
  }

  return apps.map((app) => ({
    id: app.id,
    label: app.label,
    name: app.name,
    status: app.status,
    statusVariant: appStatusVariant(app.status),
    signOnMode: app.signOnMode,
    lastUpdated: app.lastUpdated,
    push: pushStateFor(app.id, pushMappings, byAppId),
  }));
}

/**
 * One app's push state.
 *
 * @param pushMappings - The raw mappings, whose `undefined`-ness is what
 * separates "unknown" from "no".
 */
function pushStateFor(
  appId: string,
  pushMappings: readonly PushGroupMapping[] | undefined,
  byAppId: ReadonlyMap<string, PushGroupMapping>,
): GroupAppPush {
  if (pushMappings === undefined) return { state: 'unknown' };
  const mapping = byAppId.get(appId);
  if (!mapping) return { state: 'not-pushed' };
  return {
    state: 'pushed',
    targetGroupName: mapping.targetGroupName,
    priority: mapping.priority,
  };
}
