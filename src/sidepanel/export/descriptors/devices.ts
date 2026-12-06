/**
 * @module sidepanel/export/descriptors/devices
 * @description The Devices export descriptor: a whole-org device inventory export.
 *
 * @remarks
 * - Exports every device in the org, optionally narrowed by a built `search` expression,
 *   with base lifecycle and profile (platform, model, serial) columns.
 * - Validates with a local lenient schema, so org-specific device profile fields pass
 *   through untouched.
 */

import { z } from 'zod';
import { formatDateForCSV } from '@/shared/utils/csvUtils';
import type { EntityExport, ExportColumn, FilterField } from '../types';
import {
  DEVICES_SEARCH_CONTAINS,
  DEVICES_SEARCH_LAST_UPDATED_GT,
  DEVICES_SEARCH_NAME_EQ,
  DEVICES_SEARCH_PLATFORM_EQ,
  DEVICES_SEARCH_STATUS_EQ,
} from '../filter/citations';

/**
 * Lenient device list-item schema. Only the fields the columns read are named;
 * `passthrough()` preserves org-specific device + profile attributes so nothing
 * is dropped at the validation boundary.
 */
const deviceSchema = z
  .object({
    id: z.string(),
    status: z.string().optional(),
    created: z.string().nullish(),
    lastUpdated: z.string().nullish(),
    profile: z
      .object({
        displayName: z.string().optional(),
        platform: z.string().optional(),
        manufacturer: z.string().optional(),
        model: z.string().optional(),
        osVersion: z.string().optional(),
        registered: z.boolean().optional(),
        serialNumber: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

/** A validated Okta device list row. */
type Device = z.infer<typeof deviceSchema>;

/** The base-lifecycle + profile columns available when exporting devices. */
const deviceColumns: ExportColumn<Device>[] = [
  { id: 'id', label: 'Device ID', group: 'base', defaultEnabled: true, accessor: (d) => d.id },
  { id: 'status', label: 'Status', group: 'base', defaultEnabled: true, accessor: (d) => d.status },
  {
    id: 'created',
    label: 'Created',
    group: 'base',
    defaultEnabled: false,
    accessor: (d) => d.created,
    format: (v) => formatDateForCSV(v as string | null | undefined),
  },
  {
    id: 'lastUpdated',
    label: 'Last Updated',
    group: 'base',
    defaultEnabled: false,
    accessor: (d) => d.lastUpdated,
    format: (v) => formatDateForCSV(v as string | null | undefined),
  },
  {
    id: 'displayName',
    label: 'Name',
    group: 'profile',
    defaultEnabled: true,
    accessor: (d) => d.profile?.displayName,
  },
  {
    id: 'platform',
    label: 'Platform',
    group: 'profile',
    defaultEnabled: true,
    accessor: (d) => d.profile?.platform,
  },
  {
    id: 'manufacturer',
    label: 'Manufacturer',
    group: 'profile',
    defaultEnabled: false,
    accessor: (d) => d.profile?.manufacturer,
  },
  {
    id: 'model',
    label: 'Model',
    group: 'profile',
    defaultEnabled: true,
    accessor: (d) => d.profile?.model,
  },
  {
    id: 'osVersion',
    label: 'OS Version',
    group: 'profile',
    defaultEnabled: false,
    accessor: (d) => d.profile?.osVersion,
  },
  {
    id: 'registered',
    label: 'Registered',
    group: 'profile',
    defaultEnabled: false,
    accessor: (d) => d.profile?.registered,
    format: (v) => (v ? 'Yes' : 'No'),
  },
  {
    id: 'serialNumber',
    label: 'Serial Number',
    group: 'profile',
    defaultEnabled: false,
    accessor: (d) => d.profile?.serialNumber,
  },
];

/**
 * The attributes the Devices filter builder offers, each with only the operators
 * `GET /api/v1/devices` `search` documents for it: `co` on the attributes the
 * description names, and `eq` / `gt` exactly where its examples show them.
 */
export const DEVICE_FILTER_FIELDS: readonly FilterField[] = [
  {
    path: 'status',
    label: 'Status',
    type: 'enum',
    operators: { eq: DEVICES_SEARCH_STATUS_EQ },
    values: [
      { value: 'ACTIVE', label: 'Active' },
      { value: 'SUSPENDED', label: 'Suspended' },
      { value: 'DEACTIVATED', label: 'Deactivated' },
    ],
  },
  {
    path: 'profile.displayName',
    label: 'Display name',
    type: 'string',
    operators: { eq: DEVICES_SEARCH_NAME_EQ, co: DEVICES_SEARCH_CONTAINS },
  },
  {
    path: 'profile.platform',
    label: 'Platform',
    type: 'enum',
    operators: { eq: DEVICES_SEARCH_PLATFORM_EQ },
    values: [
      { value: 'WINDOWS', label: 'Windows' },
      { value: 'MACOS', label: 'macOS' },
      { value: 'IOS', label: 'iOS' },
      { value: 'ANDROID', label: 'Android' },
    ],
  },
  {
    path: 'profile.serialNumber',
    label: 'Serial number',
    type: 'string',
    operators: { co: DEVICES_SEARCH_CONTAINS },
  },
  {
    path: 'lastUpdated',
    label: 'Last updated',
    type: 'date',
    operators: { gt: DEVICES_SEARCH_LAST_UPDATED_GT },
  },
];

/** Whole-org Devices export with a built `search` filter over the device inventory. */
export const devicesDescriptor: EntityExport<Device> = {
  id: 'devices',
  displayName: 'Devices',
  icon: 'lock',
  description: 'All devices in the org with lifecycle and hardware profile attributes.',
  context: { kind: 'whole-org' },
  endpoint: '/api/v1/devices',
  defaultQuery: { limit: 200, expand: 'user' },
  schema: deviceSchema,
  filter: {
    kind: 'search',
    placeholder: 'status eq "ACTIVE"',
    fields: DEVICE_FILTER_FIELDS,
  },
  columnCatalog: deviceColumns,
};

export default devicesDescriptor;
