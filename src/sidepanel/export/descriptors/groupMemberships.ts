/**
 * @module sidepanel/export/descriptors/groupMemberships
 * @description The Group Memberships export descriptor: the members of a chosen group.
 *
 * @remarks
 * - A `search-to-select` descriptor. The admin first picks a group, which the Export tab
 *   resolves through `deps.searchGroups` because its context `label` is `'Group'`. The
 *   engine then lists that group's users.
 * - Members are users, so the descriptor reuses the shared `userColumns` catalog and the
 *   lenient `exportUserSchema`.
 * - The selection-scoped sibling walks every group ticked in the basket at once, over the
 *   same columns.
 */

import type { EntityExport, ExportColumn } from '../types';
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
 * The members of every ticked group, in one file. A `rows: 'list'` selection export. Each
 * tick is a paginated member walk over the scheduler path, not a single-entity read.
 *
 * @remarks
 * - Rows are de-duplicated by user id. The catalog has no group column, so a person in two
 *   ticked groups would otherwise show as two identical rows, which reads as a defect.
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

/** A member row that carries the ticked group it was read under. */
export type ExportMembership = ExportUser & {
  /** The group's Okta id. */
  groupId: string;
  /** The group's display name, as it read when ticked. */
  groupName: string;
};

/** The two group columns that lead a one-row-per-membership file. */
const membershipGroupColumns: ExportColumn<ExportMembership>[] = [
  {
    id: 'groupId',
    label: 'Group ID',
    group: 'base',
    defaultEnabled: true,
    accessor: (m) => m.groupId,
  },
  {
    id: 'groupName',
    label: 'Group Name',
    group: 'base',
    defaultEnabled: true,
    accessor: (m) => m.groupName,
  },
];

/**
 * One row per membership of every ticked group: each member row carries its group's id and
 * name, so a person in two ticked groups is two rows, one per group. It runs on the engine's
 * escaped, scheduler-routed path.
 */
export const selectedGroupMembershipRowsDescriptor: EntityExport<ExportMembership> = {
  id: 'group-membership-rows-selected',
  displayName: 'Selected Group Memberships, one row each',
  icon: 'users',
  description:
    'Every membership of every group ticked in the selection basket: one row per group and member, with the group named.',
  context: {
    kind: 'from-selection',
    kinds: ['group'],
    label: 'groups',
    rows: 'list',
    endpoint: (ref) => `/api/v1/groups/${encodeURIComponent(ref.id)}/users`,
    query: { limit: 200 },
    withParent: (member, group) => ({ ...member, groupId: group.id, groupName: group.name }),
    identity: (m) => `${m.groupId}:${m.id}`,
  },
  defaultQuery: {},
  // The fetched rows are members; the group fields are added by `withParent`.
  schema: exportUserSchema as unknown as EntityExport<ExportMembership>['schema'],
  filter: { kind: 'none' },
  linkify: { idColumnId: 'id', target: (m) => ({ type: 'user', id: m.id }) },
  columnCatalog: [...membershipGroupColumns, ...(userColumns as ExportColumn<ExportMembership>[])],
};

export default [
  groupMembershipsDescriptor,
  selectedGroupMembershipsDescriptor,
  selectedGroupMembershipRowsDescriptor,
];
