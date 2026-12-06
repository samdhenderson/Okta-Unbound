/**
 * @module sidepanel/components/groups/groupFilters
 * @description Pure filter and sort helpers for the cached-mode groups list: the bucket
 * predicates, the sort comparator, the combined {@link filterAndSortGroups} pipeline and the
 * {@link computeActiveFilterCount} badge helper. All are side-effect free.
 */
import type { GroupSummary } from '../../../shared/types';
import { parseRegexQuery } from '../../../shared/utils/regexQuery';
import { groupTypeWord } from './groupIdentity';

// Re-exported for consumers that reach for it through this module.
export { parseRegexQuery } from '../../../shared/utils/regexQuery';

/**
 * Field the groups list can be sorted by.
 *
 * `lastUpdated` moves on a rename; `lastMembershipUpdated` moves when the roster
 * changes. Sorting happens locally because Okta accepts `sortBy` only alongside
 * `search`, and group `search` has no ordering operators.
 */
export type SortField = 'name' | 'memberCount' | 'lastUpdated' | 'lastMembershipUpdated';
/** Push-status filter (`''` = all). */
export type PushFilter = '' | 'pushed' | 'not_pushed';
/**
 * Rule-attribution filter (`''` = all).
 *
 * `unruled` means no rule assigns anyone to the group, so its membership is
 * maintained by hand. It does **not** mean unused: Workflows, SCIM, and direct
 * API calls all add members without a group rule and are invisible from here.
 */
export type RuleFilter = '' | 'ruled' | 'unruled';

/** The full cached-mode filter/sort state driving {@link filterAndSortGroups}. */
export interface GroupFilterState {
  searchQuery: string;
  typeFilter: string;
  sizeFilter: string;
  pushFilter: PushFilter;
  pushAppFilter: Set<string>;
  ruleFilter: RuleFilter;
  sortBy: SortField;
  sortDesc: boolean;
}

/**
 * Whether a group matches the search query, across name / description / id.
 *
 * A slash-wrapped query (`/pattern/flags`) is matched as a regex; anything else is
 * a case-insensitive substring match. An empty query matches everything.
 *
 * @param group - The group to test.
 * @param query - The raw search text.
 * @returns `true` if the group matches.
 */
export function matchesSearchQuery(group: GroupSummary, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const regex = parseRegexQuery(trimmed);
  if (regex) {
    return (
      regex.test(group.name) ||
      (group.description ? regex.test(group.description) : false) ||
      regex.test(group.id)
    );
  }

  const q = trimmed.toLowerCase();
  return (
    group.name.toLowerCase().includes(q) ||
    (group.description?.toLowerCase().includes(q) ?? false) ||
    group.id.toLowerCase().includes(q)
  );
}

/**
 * Member-count bucket predicate. `default` (unrecognised filter) matches everything.
 *
 * An unread count (`null`) matches no bucket, not even `empty`. Placing it in any
 * bucket would assert a size the app never read (`docs/claims.md`, absent is not
 * zero); it stays visible only while no size filter is set.
 */
export function matchesSizeFilter(memberCount: number | null, sizeFilter: string): boolean {
  if (memberCount === null) return !sizeFilter;
  switch (sizeFilter) {
    case 'empty':
      return memberCount === 0;
    case 'small':
      return memberCount > 0 && memberCount < 50;
    case 'medium':
      return memberCount >= 50 && memberCount < 200;
    case 'large':
      return memberCount >= 200 && memberCount < 1000;
    case 'xlarge':
      return memberCount >= 1000;
    default:
      return true;
  }
}

/**
 * Undirected comparator for the sort field. Callers apply the sort direction.
 * `lastUpdated` sorts a missing date LAST in ascending order (returns 1/-1 for the
 * absent side regardless of the other's value); an unread `memberCount` does the
 * same, and {@link filterAndSortGroups} keeps it last in either direction.
 */
export function compareGroupsBy(a: GroupSummary, b: GroupSummary, sortBy: SortField): number {
  switch (sortBy) {
    case 'name':
      return a.name.localeCompare(b.name);
    case 'memberCount':
      if (a.memberCount === null) return b.memberCount === null ? 0 : 1;
      if (b.memberCount === null) return -1;
      return a.memberCount - b.memberCount;
    case 'lastUpdated':
      if (!a.lastUpdated) return 1;
      if (!b.lastUpdated) return -1;
      return a.lastUpdated.getTime() - b.lastUpdated.getTime();
    case 'lastMembershipUpdated':
      if (!a.lastMembershipUpdated) return 1;
      if (!b.lastMembershipUpdated) return -1;
      return a.lastMembershipUpdated.getTime() - b.lastMembershipUpdated.getTime();
    default:
      return 0;
  }
}

/**
 * The cached-mode filter + sort pipeline: copies the input (never mutates it),
 * applies the five axes conjunctively, then sorts in place on the copy.
 */
export function filterAndSortGroups(
  groups: GroupSummary[],
  state: GroupFilterState,
): GroupSummary[] {
  let filtered = [...groups];

  if (state.searchQuery.trim()) {
    filtered = filtered.filter((g) => matchesSearchQuery(g, state.searchQuery));
  }

  if (state.typeFilter) {
    filtered = filtered.filter((g) => g.type === state.typeFilter);
  }

  if (state.sizeFilter) {
    filtered = filtered.filter((g) => matchesSizeFilter(g.memberCount, state.sizeFilter));
  }

  if (state.pushFilter) {
    filtered = filtered.filter((g) => {
      const hasPush = g.pushMappings && g.pushMappings.length > 0;
      return state.pushFilter === 'pushed' ? hasPush : !hasPush;
    });
  }

  if (state.pushAppFilter.size > 0) {
    filtered = filtered.filter((g) => {
      if (!g.pushMappings || g.pushMappings.length === 0) return false;
      return g.pushMappings.some((m) => state.pushAppFilter.has(m.appId));
    });
  }

  if (state.ruleFilter) {
    // `hasRules` counts rules that ASSIGN users to the group, not rules that
    // merely mention it in a condition (`usedInRuleCount`). A group used to
    // decide someone else's rule still has nothing filling it.
    filtered = filtered.filter((g) => (state.ruleFilter === 'ruled' ? g.hasRules : !g.hasRules));
  }

  filtered.sort((a, b) => {
    // An unread count is no size at all, so it sorts after every read one in both
    // directions rather than flipping to the top of a descending sort.
    if (state.sortBy === 'memberCount') {
      const unread = Number(a.memberCount === null) - Number(b.memberCount === null);
      if (unread !== 0) return unread;
    }
    const cmp = compareGroupsBy(a, b, state.sortBy);
    return state.sortDesc ? -cmp : cmp;
  });

  return filtered;
}

/**
 * Badge count for the Filters toggle: the 4 scalar filters (counted via
 * `.filter(Boolean)`) plus 1 if any push-target app is selected. `searchQuery` is
 * deliberately NOT counted. Do not "harmonize" this with `handleClearFilters`,
 * which DOES clear the search query.
 */
export function computeActiveFilterCount(
  state: Pick<
    GroupFilterState,
    'typeFilter' | 'sizeFilter' | 'pushFilter' | 'pushAppFilter' | 'ruleFilter'
  >,
): number {
  return (
    [state.typeFilter, state.sizeFilter, state.pushFilter, state.ruleFilter].filter(Boolean)
      .length + (state.pushAppFilter.size > 0 ? 1 : 0)
  );
}

/**
 * How many of the filter panel's axes the reader has moved off their default:
 * the number on the strip's `FilterToggle` badge. The five filter axes, plus one
 * for a non-default sort: a reader who left `Size, descending` on has a list
 * whose order they cannot otherwise explain with the panel shut
 * (`docs/component-primitives.md`). `name` ascending is the list's default order.
 *
 * @param state - The rung's filter and sort state.
 * @returns The badge count, 0–6.
 */
export function countDisclosedGroupAxes(
  state: Pick<
    GroupFilterState,
    | 'typeFilter'
    | 'sizeFilter'
    | 'pushFilter'
    | 'pushAppFilter'
    | 'ruleFilter'
    | 'sortBy'
    | 'sortDesc'
  >,
): number {
  return computeActiveFilterCount(state) + (state.sortBy !== 'name' || state.sortDesc ? 1 : 0);
}

/** One pill an axis offers: the stored value and the words it is shown in. */
export interface GroupFilterOption<T extends string> {
  /** The value the filter state stores (`''` is the axis's `All`). */
  value: T;
  /** The pill's words, also the chip's once the axis is applied. */
  label: string;
}

/** The `Group Type` axis. The labels are the type words every surface uses (`docs/claims.md`). */
export const GROUP_TYPE_OPTIONS: ReadonlyArray<GroupFilterOption<string>> = [
  { value: '', label: 'All' },
  { value: 'OKTA_GROUP', label: groupTypeWord('OKTA_GROUP') },
  { value: 'APP_GROUP', label: groupTypeWord('APP_GROUP') },
  { value: 'BUILT_IN', label: groupTypeWord('BUILT_IN') },
];

/** The `Group Size` axis. */
export const GROUP_SIZE_OPTIONS: ReadonlyArray<GroupFilterOption<string>> = [
  { value: '', label: 'All' },
  { value: 'empty', label: 'Empty' },
  { value: 'small', label: '1-50' },
  { value: 'medium', label: '50-200' },
  { value: 'large', label: '200-1K' },
  { value: 'xlarge', label: '1K+' },
];

/** The `Rules` axis. */
export const GROUP_RULE_OPTIONS: ReadonlyArray<GroupFilterOption<RuleFilter>> = [
  { value: '', label: 'All' },
  { value: 'ruled', label: 'Fed by a rule' },
  { value: 'unruled', label: 'No rules' },
];

/** The `Push Status` axis. */
export const GROUP_PUSH_OPTIONS: ReadonlyArray<GroupFilterOption<PushFilter>> = [
  { value: '', label: 'All' },
  { value: 'pushed', label: 'Pushed' },
  { value: 'not_pushed', label: 'Not pushed' },
];

/** The pill's words for a stored value, or `undefined` when no pill offers it. */
const labelOf = <T extends string>(
  options: ReadonlyArray<GroupFilterOption<T>>,
  value: T,
): string | undefined => options.find((option) => option.value === value)?.label;

/** Which axis an applied chip clears. */
export type GroupChipAxis = 'type' | 'size' | 'push' | 'rule' | 'pushApps';

/** One applied axis, as the chip row above an open panel names it. */
export interface GroupFilterChip {
  /** The axis the chip's remove control clears. */
  axis: GroupChipAxis;
  /** The chip's words: the axis, then the pill that set it. */
  label: string;
}

/**
 * The chips for every applied axis, in the panel's order. Each says what its pill
 * said (`Type: Okta`, `Size: 1-50`, `Push: Not pushed`) and never the stored
 * value (`OKTA_GROUP`, `small`, `not_pushed`). A value no pill offers (a stale
 * state) gets no chip rather than a raw one; the badge still counts its axis.
 *
 * @param state - The filter state.
 * @param pushApps - The push-target apps the panel offers, to name the picked ones.
 * @returns The chips, empty when nothing is applied.
 */
export function groupFilterChips(
  state: Pick<
    GroupFilterState,
    'typeFilter' | 'sizeFilter' | 'pushFilter' | 'pushAppFilter' | 'ruleFilter'
  >,
  pushApps: ReadonlyArray<{ id: string; name: string }>,
): GroupFilterChip[] {
  const chips: GroupFilterChip[] = [];
  const type = state.typeFilter && labelOf(GROUP_TYPE_OPTIONS, state.typeFilter);
  if (type) chips.push({ axis: 'type', label: `Type: ${type}` });
  const size = state.sizeFilter && labelOf(GROUP_SIZE_OPTIONS, state.sizeFilter);
  if (size) chips.push({ axis: 'size', label: `Size: ${size}` });
  const push = state.pushFilter && labelOf(GROUP_PUSH_OPTIONS, state.pushFilter);
  if (push) chips.push({ axis: 'push', label: `Push: ${push}` });
  const rule = state.ruleFilter && labelOf(GROUP_RULE_OPTIONS, state.ruleFilter);
  if (rule) chips.push({ axis: 'rule', label: `Rules: ${rule}` });
  // A picked app the panel no longer offers keeps its id, as before: it is still
  // filtering the list, and an id names it where a guess would not.
  const names = [...state.pushAppFilter].map(
    (id) => pushApps.find((app) => app.id === id)?.name ?? id,
  );
  if (names.length > 0) chips.push({ axis: 'pushApps', label: `Apps: ${names.join(', ')}` });
  return chips;
}
