/**
 * @module sidepanel/export/descriptors/groupMemberships
 * @description The Group Memberships export descriptor — members of a chosen group.
 *
 * A `search-to-select` descriptor: the admin first picks a group (resolved by the
 * Export tab via `deps.searchGroups`, since its context `label` is `'Group'`), then
 * the engine lists that group's users. Members are users, so this descriptor reuses
 * the shared {@link userColumns} catalog and the lenient {@link exportUserSchema}.
 *
 * Its selection-scoped sibling does the same walk for every group ticked in the
 * basket at once, over the same columns.
 */

import type { EntityExport } from '../types';
import { userColumns, exportUserSchema, type ExportUser } from '../columns/userColumns';

/** Members of a chosen group, with user identity + profile columns and per-row deep links. */
export const groupMembershipsDescriptor: EntityExport<ExportUser> = {
  id: 'group-memberships',
  displayName: 'Group Memberships',
  icon: 'users',
  description: 'Members of a chosen group, with user identity + profile columns.',
  context: {
    kind: 'search-to-select',
    label: 'Group',
    placeholder: 'Search groups by name…',
    endpoint: (groupId) => `/api/v1/groups/${encodeURIComponent(groupId)}/users`,
  },
  defaultQuery: { limit: 200 },
  schema: exportUserSchema,
  filter: { kind: 'none' },
  linkify: { idColumnId: 'id', target: (u) => ({ type: 'user', id: u.id }) },
  columnCatalog: userColumns,
};

/**
 * The members of every ticked group, in one file. A `rows: 'list'` selection
 * export: each tick is a paginated member walk over the scheduler path rather
 * than a single-entity read.
 *
 * De-duplicated by user id, because the catalog carries no group column — a
 * person in two ticked groups would otherwise appear as two rows identical in
 * every cell, which reads as a defect rather than as membership of two groups.
 */
export const selectedGroupMembershipsDescriptor: EntityExport<ExportUser> = {
  id: 'group-memberships-selected',
  displayName: 'Selected Group Memberships',
  icon: 'users',
  description: 'Members of every group ticked in the selection basket, de-duplicated by user.',
  context: {
    kind: 'from-selection',
    kinds: ['group'],
    label: 'groups',
    rows: 'list',
    endpoint: (ref) => `/api/v1/groups/${encodeURIComponent(ref.id)}/users`,
    query: { limit: 200 },
    identity: (u) => u.id,
  },
  defaultQuery: {},
  schema: exportUserSchema,
  filter: { kind: 'none' },
  linkify: { idColumnId: 'id', target: (u) => ({ type: 'user', id: u.id }) },
  columnCatalog: userColumns,
};

export default [groupMembershipsDescriptor, selectedGroupMembershipsDescriptor];
