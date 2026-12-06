/**
 * @module sidepanel/export/descriptors/apps
 * @description The Applications export descriptor: a whole-org descriptor for
 * `GET /api/v1/apps`.
 *
 * @remarks
 * - It exports every application in the org, optionally narrowed by a `q` prefix search,
 *   with base metadata and profile identity columns.
 * - It follows the worked example in `sidepanel/export/descriptors/users`.
 */

import { oktaAppListItemSchema, type OktaAppListItem } from '@/shared/schemas/okta';
import { formatDateForCSV } from '@/shared/utils/csvUtils';
import type { EntityExport } from '../types';
import { APPS_Q } from '../filter/citations';

/** Whole-org Applications export with a `q` prefix filter and per-row deep links. */
export const appsDescriptor: EntityExport<OktaAppListItem> = {
  id: 'apps',
  displayName: 'Applications',
  icon: 'app',
  description: 'All applications in the org with metadata and identity attributes.',
  context: { kind: 'whole-org' },
  endpoint: '/api/v1/apps',
  defaultQuery: { limit: 200 },
  schema: oktaAppListItemSchema,
  // `q` is a starts-with match over name and label and nothing else, so the
  // reach sentence states that rather than offering a builder it cannot back.
  filter: {
    kind: 'q',
    label: 'Name or label starts with',
    reach:
      'Applications can be narrowed only by how the app name or label begins. Status, sign-on mode and dates are not filterable on this export.',
    placeholder: 'salesforce',
    source: APPS_Q,
  },
  // Built from the raw row, not the id cell: the Admin Console's app route is
  // `/admin/app/{name}/instance/{id}` and `name` is a column the reader can
  // switch off. A row with no `name` links nowhere rather than to an error page.
  linkify: { idColumnId: 'id', target: (a) => ({ type: 'app', id: a.id, name: a.name }) },
  columnCatalog: [
    { id: 'id', label: 'App ID', group: 'base', defaultEnabled: true, accessor: (a) => a.id },
    {
      id: 'status',
      label: 'Status',
      group: 'base',
      defaultEnabled: true,
      accessor: (a) => a.status,
    },
    {
      id: 'signOnMode',
      label: 'Sign-On Mode',
      group: 'base',
      defaultEnabled: true,
      accessor: (a) => a.signOnMode,
    },
    {
      id: 'created',
      label: 'Created',
      group: 'base',
      defaultEnabled: false,
      accessor: (a) => a.created,
      format: (v) => formatDateForCSV(v as string | null | undefined),
    },
    {
      id: 'lastUpdated',
      label: 'Last Updated',
      group: 'base',
      defaultEnabled: false,
      accessor: (a) => a.lastUpdated,
      format: (v) => formatDateForCSV(v as string | null | undefined),
    },
    {
      id: 'label',
      label: 'App Name',
      group: 'profile',
      defaultEnabled: true,
      accessor: (a) => a.label,
    },
    {
      id: 'name',
      label: 'App Key',
      group: 'profile',
      defaultEnabled: false,
      accessor: (a) => a.name,
    },
  ],
};

export default appsDescriptor;
