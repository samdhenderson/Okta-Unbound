/**
 * @module sidepanel/listViewRequest
 * @description The cross-tab "open that list, already filtered" contract.
 *
 * Mirrors `ExportRequest`: {@link App} holds one nullable request in state, routes
 * it to the owning tab as a prop, and the tab clears it through `onConsumed` once
 * applied. A request is a one-shot instruction, not a mode.
 *
 * Each view names an axis that already exists in that tab's own filter module;
 * this module holds no filter logic of its own, so the destination decides what
 * its filter means.
 */

/**
 * A pre-filtered view of the Groups list.
 *
 * - `empty` — `sizeFilter: 'empty'`, groups with no members.
 * - `no-rules` — `ruleFilter: 'unruled'`, groups no rule assigns anyone to.
 * - `empty-no-rules` — both at once: nothing in the group, and nothing on its way
 *   in. Its own view, so the Home card's finding and the list it opens count the
 *   same set; the single-axis views are what the Groups tab's filter pills produce.
 */
export type GroupsListView = 'empty' | 'no-rules' | 'empty-no-rules';

/**
 * A pre-filtered view of the Applications list.
 *
 * - `inactive` — `statusFilter: 'INACTIVE'`, apps Okta does not report as active.
 * - `pushes-nothing` — `groupsFilter: 'no-groups'`, Group Push apps with no
 *   stored group assignment. Narrower than "no groups assigned" on purpose; see
 *   `apps/appFilters.AppGroupsFilter`.
 */
export type AppsListView = 'inactive' | 'pushes-nothing';

/**
 * A pre-filtered view of the Rules list.
 *
 * - `paused` — `activeFilter: 'paused'`, rules whose status is `INACTIVE`.
 */
export type RulesListView = 'paused';

/**
 * Which view type belongs to which tab. A map rather than three union members so
 * {@link viewFor} can index it and the compiler knows `tab: 'groups'` narrows to
 * `GroupsListView`.
 */
interface ListViewByTab {
  groups: GroupsListView;
  apps: AppsListView;
  rules: RulesListView;
}

/** Which tabs accept a pre-filtered view. */
export type ListViewTab = keyof ListViewByTab;

/** A request to open one tab's list with one filter already applied. */
export type ListViewRequest = {
  [K in ListViewTab]: { tab: K; view: ListViewByTab[K] };
}[ListViewTab];

/**
 * Narrow a request to one tab's view, or `null` when it targets another tab, so
 * `App` can hand every list tab the same expression.
 *
 * @example
 * ```ts
 * <GroupsTab listView={viewFor(listViewRequest, 'groups')} … />
 * ```
 */
export function viewFor<T extends ListViewTab>(
  request: ListViewRequest | null | undefined,
  tab: T,
): ListViewByTab[T] | null {
  if (!request || request.tab !== tab) return null;
  // Sound by construction: the union pairs each `tab` with exactly that tab's view
  // type and the guard above fixed `tab`. TypeScript cannot narrow a union through
  // a generic parameter, so the assertion lives here rather than at each call site.
  return request.view as ListViewByTab[T];
}
