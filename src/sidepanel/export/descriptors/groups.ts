/**
 * @module sidepanel/export/descriptors/groups
 * @description The Groups (with stats) export descriptor, whole-org and from a selection.
 *
 * @remarks
 * - Exports every group in the org, optionally narrowed by a built `search` expression,
 *   with base identity, profile, and membership/app/push-mapping counts.
 * - Counts come from `expand=stats`, nested under `_embedded.stats`. The shared
 *   {@link oktaGroupListItemSchema} does not expose that shape, so this descriptor extends
 *   it locally.
 */

import { z } from 'zod';
import { oktaGroupListItemSchema } from '@/shared/schemas/okta';
import { formatDateForCSV } from '@/shared/utils/csvUtils';
import type { EntityExport, ExportColumn, FilterField } from '../types';
import {
  GROUPS_SEARCH_CONTAINS,
  GROUPS_SEARCH_CREATED_LT,
  GROUPS_SEARCH_MEMBERSHIP_GT,
  GROUPS_SEARCH_OPERATORS,
} from '../filter/citations';

/**
 * Stats-aware extension of {@link oktaGroupListItemSchema}: the base list's
 * timestamps plus the `_embedded.stats` block `expand=stats` returns. Lenient and
 * passthrough, so a group missing `_embedded` still validates.
 */
export const groupWithStatsSchema = oktaGroupListItemSchema.extend({
  created: z.string().nullish(),
  lastUpdated: z.string().nullish(),
  /** When the roster last changed. Nullish: Okta documents no guarantee it is set. */
  lastMembershipUpdated: z.string().nullish(),
  _embedded: z
    .object({
      stats: z
        .object({
          usersCount: z.number().optional(),
          appsCount: z.number().optional(),
          groupPushMappingsCount: z.number().optional(),
        })
        .partial()
        .passthrough()
        .optional(),
    })
    .partial()
    .passthrough()
    .optional(),
});

/** A validated group row including optional `expand=stats` counts. */
export type GroupWithStats = z.infer<typeof groupWithStatsSchema>;

/**
 * The columns available when exporting groups. `base` reads the top-level group
 * object, `profile` reads `group.profile`, and `custom` reads the `expand=stats`
 * counts under `_embedded.stats`.
 */
export const groupColumns: ExportColumn<GroupWithStats>[] = [
  { id: 'id', label: 'Group ID', group: 'base', defaultEnabled: true, accessor: (g) => g.id },
  { id: 'type', label: 'Type', group: 'base', defaultEnabled: true, accessor: (g) => g.type },
  {
    id: 'created',
    label: 'Created',
    group: 'base',
    defaultEnabled: false,
    accessor: (g) => g.created,
    format: (v) => formatDateForCSV(v as string | null | undefined),
  },
  {
    id: 'lastUpdated',
    label: 'Last Updated',
    group: 'base',
    defaultEnabled: false,
    accessor: (g) => g.lastUpdated,
    format: (v) => formatDateForCSV(v as string | null | undefined),
  },
  {
    // `lastMembershipUpdated` moves when the roster changes; `lastUpdated` above
    // moves only on a profile edit. This is the only column that sees membership
    // written by Workflows, SCIM, HR provisioning or IdP sync.
    id: 'lastMembershipUpdated',
    label: 'Membership Changed',
    group: 'base',
    defaultEnabled: false,
    accessor: (g) => g.lastMembershipUpdated,
    format: (v) => formatDateForCSV(v as string | null | undefined),
  },
  {
    id: 'name',
    label: 'Group Name',
    group: 'profile',
    defaultEnabled: true,
    accessor: (g) => g.profile?.name,
  },
  {
    id: 'description',
    label: 'Description',
    group: 'profile',
    defaultEnabled: true,
    accessor: (g) => g.profile?.description,
  },
  {
    id: 'memberCount',
    label: 'Member Count',
    group: 'custom',
    defaultEnabled: true,
    accessor: (g) => g._embedded?.stats?.usersCount,
  },
  {
    id: 'appsCount',
    label: 'Apps Count',
    group: 'custom',
    defaultEnabled: false,
    accessor: (g) => g._embedded?.stats?.appsCount,
  },
  {
    id: 'pushMappings',
    label: 'Group Push Mappings',
    group: 'custom',
    defaultEnabled: false,
    accessor: (g) => g._embedded?.stats?.groupPushMappingsCount,
  },
];

/**
 * The attributes the Groups filter builder offers, each with only the operators
 * `GET /api/v1/groups` `search` documents for it. Okta's own description lists
 * `sw`, `eq` and `co` while its examples use `gt`/`lt` on dates, so a date
 * operator is offered only for the exact attribute an example shows it on.
 * Group custom profile attributes are not offered (Advanced only).
 */
export const GROUP_FILTER_FIELDS: readonly FilterField[] = [
  {
    path: 'type',
    label: 'Type',
    type: 'enum',
    operators: { eq: GROUPS_SEARCH_OPERATORS },
    values: [
      { value: 'OKTA_GROUP', label: 'Okta group' },
      { value: 'APP_GROUP', label: 'App group' },
      { value: 'BUILT_IN', label: 'Built-in' },
    ],
  },
  {
    path: 'profile.name',
    label: 'Name',
    type: 'string',
    operators: {
      eq: GROUPS_SEARCH_OPERATORS,
      sw: GROUPS_SEARCH_OPERATORS,
      co: GROUPS_SEARCH_CONTAINS,
    },
  },
  {
    path: 'profile.description',
    label: 'Description',
    type: 'string',
    operators: {
      eq: GROUPS_SEARCH_OPERATORS,
      sw: GROUPS_SEARCH_OPERATORS,
      co: GROUPS_SEARCH_CONTAINS,
    },
  },
  { path: 'created', label: 'Created', type: 'date', operators: { lt: GROUPS_SEARCH_CREATED_LT } },
  {
    path: 'lastMembershipUpdated',
    label: 'Membership last changed',
    type: 'date',
    operators: { gt: GROUPS_SEARCH_MEMBERSHIP_GT },
  },
];

/** Whole-org Groups export with `expand=stats` counts, a built `search` filter, and deep links. */
export const groupsDescriptor: EntityExport<GroupWithStats> = {
  id: 'groups',
  displayName: 'Groups',
  icon: 'building',
  description: 'All groups in the org with membership, app, and push-mapping counts.',
  context: { kind: 'whole-org' },
  rowId: (g) => g.id,
  endpoint: '/api/v1/groups',
  defaultQuery: { limit: 200, expand: 'stats' },
  schema: groupWithStatsSchema,
  filter: {
    kind: 'search',
    placeholder: 'type eq "OKTA_GROUP"',
    fields: GROUP_FILTER_FIELDS,
  },
  linkify: { idColumnId: 'id', target: (g) => ({ type: 'group', id: g.id }) },
  columnCatalog: groupColumns,
};

/**
 * The Selected Groups export: the ticked groups, and only those.
 *
 * One `GET /api/v1/groups/{id}?expand=stats` per tick, so the member/app/push-mapping
 * counts the catalog reads are present on a selection-scoped row exactly as they are on
 * a whole-org one. A ticked group that has since been deleted 404s and is counted as
 * missing.
 */
export const selectedGroupsDescriptor: EntityExport<GroupWithStats> = {
  id: 'groups-selected',
  displayName: 'Selected Groups',
  icon: 'building',
  description: 'The groups ticked in the selection basket, with the same columns as Groups.',
  context: {
    kind: 'from-selection',
    kinds: ['group'],
    label: 'groups',
    rows: 'entity',
    endpoint: (ref) => `/api/v1/groups/${encodeURIComponent(ref.id)}`,
    query: { expand: 'stats' },
    identity: (g) => g.id,
  },
  defaultQuery: {},
  schema: groupWithStatsSchema,
  filter: { kind: 'none' },
  linkify: { idColumnId: 'id', target: (g) => ({ type: 'group', id: g.id }) },
  columnCatalog: groupColumns,
};

export default [groupsDescriptor, selectedGroupsDescriptor];
