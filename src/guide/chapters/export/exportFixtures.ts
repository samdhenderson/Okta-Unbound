/**
 * @module guide/chapters/export/exportFixtures
 * @description The demo-org fixtures the Export chapter's frames are fed: the Users builder
 * fields, the scope draft and what it compiles to, the matching rows, the group picker's
 * options, the ticked groups, and the default column set.
 * @see docs/guide.md
 */
import { compileDraft, type FilterDraft } from '../../../sidepanel/export/filter/compile';
import { toGroupSummary } from '../../../sidepanel/components/groups/groupSummary';
import { usersDescriptor } from '../../../sidepanel/export/descriptors/users';
import { groupMembershipsDescriptor } from '../../../sidepanel/export/descriptors/groupMemberships';
import type { EntityContextOption } from '../../../sidepanel/export/types';
import type { GroupSummary } from '../../../shared/types';
import { demoUsers } from '../../../sidepanel/demo/users';
import { DEMO_HERO_GROUP_ID, currentGroups } from '../../../sidepanel/demo/snapshot';

/** The Users descriptor's builder fields, narrowed off the union they live in. */
export const usersFilter =
  usersDescriptor.filter.kind === 'search' || usersDescriptor.filter.kind === 'filter'
    ? usersDescriptor.filter
    : null;
export const userFields = usersFilter?.fields ?? [];

/** The Group Memberships picker copy, narrowed the same way. */
export const groupContext =
  groupMembershipsDescriptor.context.kind === 'search-to-select'
    ? groupMembershipsDescriptor.context
    : null;

/** The conditions the Users scene holds: a small department, so the preview fits a frame. */
export const SCOPE_DRAFT: FilterDraft = {
  join: 'and',
  conditions: [
    { id: 'status', path: 'status', op: 'eq', value: 'ACTIVE' },
    { id: 'department', path: 'profile.department', op: 'eq', value: 'Legal' },
  ],
};

/** What those conditions compile to. No date operator, so the clock does not matter. */
export const FILTER = compileDraft(userFields, SCOPE_DRAFT, new Date(0)).expression;

/** The builder's handlers in a frame: the rows are a fixture and do not change. */
export const frameBuilder = {
  issues: [],
  mode: 'builder' as const,
  rawText: '',
  refusal: null,
  profile: null,
  rejection: null,
  advancedOpen: false,
  onAdvancedOpenChange: () => {},
  onAdd: () => {},
  onChange: () => {},
  onRemove: () => {},
  onJoin: () => {},
  onRawText: () => {},
  onRestoreConditions: () => {},
};

/** The rows that filter matches in the demo org, so the count and the preview agree. */
export const matchingUsers = demoUsers.filter(
  (u) => u.status === 'ACTIVE' && u.profile.department === 'Legal',
);

/** The whole-org Users walk pages 200 at a time; the first page holds the whole match. */
export const matchCount = {
  count: matchingUsers.length,
  hasMore: matchingUsers.length > Number(usersDescriptor.defaultQuery.limit),
};

/** Demo groups as the context picker offers them: name first, type underneath. */
const groupOptions: EntityContextOption[] = currentGroups().map((group) => ({
  id: group.id,
  label: group.profile?.name ?? group.id,
  sublabel: group.type,
}));

/** The group the scope scene has already picked: the demo org's hero group. */
export const pickedGroup = groupOptions.find((option) => option.id === DEMO_HERO_GROUP_ID) ?? null;

/** A local type-ahead over the demo groups. Nothing is fetched. */
export const searchGroups = (query: string): Promise<EntityContextOption[]> => {
  const needle = query.trim().toLowerCase();
  return Promise.resolve(
    needle ? groupOptions.filter((option) => option.label.toLowerCase().includes(needle)) : [],
  );
};

/** Three groups ticked in the basket, for the Groups tab's selection strip. */
export const tickedGroups: GroupSummary[] = currentGroups()
  .filter((group) => group.type === 'OKTA_GROUP')
  .slice(0, 3)
  .map(toGroupSummary);

/** How many rows the groups list is showing behind the strip, from the same fixture. */
export const listedGroupCount = currentGroups().length;

export const defaultColumns = new Set(
  usersDescriptor.columnCatalog
    .filter((column) => column.defaultEnabled)
    .map((column) => column.id),
);

export const noop = () => {};
