/**
 * @module sidepanel/export/descriptors/users
 * @description The Users export descriptor — the reference whole-org descriptor.
 *
 * Exports every user in the org (optionally narrowed by a `search` expression the
 * condition builder compiles from {@link USER_FILTER_FIELDS} and the org's custom
 * attributes) with base identity + profile columns. Serves as the worked example
 * every other descriptor follows.
 *
 * Its selection-scoped sibling exports exactly the users ticked in the basket,
 * over the same columns — the row set is scoped, the catalog is not.
 */

import type { EntityExport, FilterField } from '../types';
import { userColumns, exportUserSchema, type ExportUser } from '../columns/userColumns';
import {
  USERS_SEARCH_CONTAINS,
  USERS_SEARCH_CREATED_LT,
  USERS_SEARCH_LAST_UPDATED_GT,
  USERS_SEARCH_OPERATORS,
  USERS_SEARCH_STATUS_EQ,
} from '../filter/citations';

/** A profile string attribute: `eq` and `sw`, from the operator sentence. */
function profileString(path: string, label: string): FilterField {
  return {
    path,
    label,
    type: 'string',
    operators: { eq: USERS_SEARCH_OPERATORS, sw: USERS_SEARCH_OPERATORS },
  };
}

/** A profile string attribute Okta also allows `co` on. */
function profileContains(path: string, label: string): FilterField {
  return {
    ...profileString(path, label),
    operators: {
      eq: USERS_SEARCH_OPERATORS,
      sw: USERS_SEARCH_OPERATORS,
      co: USERS_SEARCH_CONTAINS,
    },
  };
}

/**
 * The attributes the Users filter builder offers, each with only the operators
 * `GET /api/v1/users` `search` documents for it. Withheld, and why:
 * - `lastLogin` — not among the documented `search` properties (`id`, `status`,
 *   `created`, `activated`, `statusChanged`, `lastUpdated`, profile attributes).
 * - date `gt` on `created`, date `lt` on `lastUpdated`, and every `ge` / `le` / `pr`
 *   — the operator sentence names only `sw`, `eq`, `co`; the date operators are
 *   cited from the endpoint's own examples, for exactly the pairs they show.
 */
export const USER_FILTER_FIELDS: readonly FilterField[] = [
  {
    path: 'status',
    label: 'Status',
    type: 'enum',
    operators: { eq: USERS_SEARCH_STATUS_EQ },
    values: [
      { value: 'ACTIVE', label: 'Active' },
      { value: 'STAGED', label: 'Staged' },
      { value: 'PROVISIONED', label: 'Pending activation' },
      { value: 'RECOVERY', label: 'Password reset' },
      { value: 'PASSWORD_EXPIRED', label: 'Password expired' },
      { value: 'LOCKED_OUT', label: 'Locked out' },
      { value: 'SUSPENDED', label: 'Suspended' },
      { value: 'DEPROVISIONED', label: 'Deactivated' },
    ],
  },
  profileString('profile.department', 'Department'),
  profileString('profile.title', 'Title'),
  profileContains('profile.login', 'Username'),
  profileContains('profile.email', 'Email'),
  profileContains('profile.firstName', 'First name'),
  profileContains('profile.lastName', 'Last name'),
  { path: 'created', label: 'Created', type: 'date', operators: { lt: USERS_SEARCH_CREATED_LT } },
  {
    path: 'lastUpdated',
    label: 'Last updated',
    type: 'date',
    operators: { gt: USERS_SEARCH_LAST_UPDATED_GT },
  },
];

/** Whole-org Users export with a condition-built `search` filter and per-row deep links. */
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
    fields: USER_FILTER_FIELDS,
    profileSchema: 'user',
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
