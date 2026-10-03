/**
 * @module sidepanel/export/descriptors/users
 * @description The Users export descriptor — the reference whole-org descriptor.
 *
 * Exports every user in the org (optionally narrowed by a raw SCIM `search`
 * expression) with base identity + profile columns. Serves as the worked example
 * every other descriptor follows.
 *
 * Its selection-scoped sibling exports exactly the users ticked in the basket,
 * over the same columns — the row set is scoped, the catalog is not.
 */

import type { EntityExport } from '../types';
import { userColumns, exportUserSchema, type ExportUser } from '../columns/userColumns';

/** Whole-org Users export with a raw `search` filter and per-row deep links. */
export const usersDescriptor: EntityExport<ExportUser> = {
  id: 'users',
  displayName: 'Users',
  icon: 'user',
  description: 'All users in the org with identity and profile attributes.',
  context: { kind: 'whole-org' },
  endpoint: '/api/v1/users',
  defaultQuery: { limit: 200 },
  schema: exportUserSchema,
  filter: {
    kind: 'search',
    placeholder: 'status eq "ACTIVE" and profile.department eq "Sales"',
    help: 'Optional Okta `search` expression (SCIM). Leave blank to export all users.',
  },
  linkify: { idColumnId: 'id', target: (u) => ({ type: 'user', id: u.id }) },
  columnCatalog: userColumns,
};

/**
 * The ticked users, and only those. One `GET /api/v1/users/{id}` per tick over
 * the scheduler path — there is no list endpoint that takes a set of ids, and a
 * whole-org walk filtered down client-side would read the org to publish a
 * cohort. A ticked user who has since been deleted 404s and is **counted** as
 * missing rather than dropped (see
 * {@link module:sidepanel/export/fromSelection.collectSelectionRows}).
 *
 * No filter box: a filter could only remove rows the reader explicitly ticked.
 */
export const selectedUsersDescriptor: EntityExport<ExportUser> = {
  id: 'users-selected',
  displayName: 'Selected Users',
  icon: 'user',
  description: 'The users ticked in the selection basket, with the same columns as Users.',
  context: {
    kind: 'from-selection',
    kinds: ['user'],
    label: 'users',
    rows: 'entity',
    endpoint: (ref) => `/api/v1/users/${encodeURIComponent(ref.id)}`,
    identity: (u) => u.id,
  },
  defaultQuery: {},
  schema: exportUserSchema,
  filter: { kind: 'none' },
  linkify: { idColumnId: 'id', target: (u) => ({ type: 'user', id: u.id }) },
  columnCatalog: userColumns,
};

export default [usersDescriptor, selectedUsersDescriptor];
