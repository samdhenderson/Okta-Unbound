/**
 * @module sidepanel/export/descriptors/groups
 * @description The Groups (with stats) export descriptor.
 *
 * Exports every group in the org (optionally narrowed by a raw SCIM `search`
 * expression) with base identity, profile, and membership/app/push-mapping
 * counts. Counts come from `expand=stats`, nested under `_embedded.stats` — a
 * shape the shared {@link oktaGroupListItemSchema} does not expose, so this
 * descriptor extends it locally.
 */

import { z } from 'zod';
import { oktaGroupListItemSchema } from '@/shared/schemas/okta';
import { formatDateForCSV } from '@/shared/utils/csvUtils';
import type { EntityExport, ExportColumn } from '../types';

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

/** Whole-org Groups export with `expand=stats` counts, a raw `search` filter, and deep links. */
export const groupsDescriptor: EntityExport<GroupWithStats> = {
  id: 'groups',
  displayName: 'Groups',
  icon: 'building',
  description: 'All groups in the org with membership, app, and push-mapping counts.',
  context: { kind: 'whole-org' },
  endpoint: '/api/v1/groups',
  defaultQuery: { limit: 200, expand: 'stats' },
  schema: groupWithStatsSchema,
  filter: {
    kind: 'search',
    placeholder: 'type eq "OKTA_GROUP"',
    help: 'Optional Okta `search` expression (SCIM). Leave blank to export all groups.',
  },
  linkify: { idColumnId: 'id', target: (g) => ({ type: 'group', id: g.id }) },
  columnCatalog: groupColumns,
};

/**
 * The ticked groups, and only those. One `GET /api/v1/groups/{id}?expand=stats`
 * per tick, so the member/app/push-mapping counts the catalog reads are present
 * on a selection-scoped row exactly as they are on a whole-org one. A ticked
 * group that has since been deleted 404s and is counted as missing.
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
