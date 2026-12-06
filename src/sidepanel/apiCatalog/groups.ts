/**
 * @module sidepanel/apiCatalog/groups
 * @description The headings the endpoint list browses under, in display order.
 *
 * @remarks
 * - A closed ordered set, following `sidepanel/tabs.ts` rather than the endpoint
 *   registry's glob. The endpoints grow file by file, but the headings are a fixed
 *   vocabulary an endpoint must name, and the build breaks when an endpoint names one
 *   that does not exist.
 * - Ordered by how often an admin reaches for the family, not alphabetically. The list
 *   opens on Users because that is what the field is usually opened to ask about.
 *
 * @see docs/api-explorer.md
 */
import type { CatalogGroupId } from './types';

/** One browse heading. */
export interface CatalogGroupDef {
  /** The id endpoints name. */
  readonly id: CatalogGroupId;
  /** The heading text, rendered as a non-interactive row in the listbox. */
  readonly label: string;
}

/** Every heading, in display order. */
export const CATALOG_GROUPS: readonly CatalogGroupDef[] = [
  { id: 'users', label: 'Users' },
  { id: 'groups', label: 'Groups' },
  { id: 'rules', label: 'Group rules' },
  { id: 'apps', label: 'Apps' },
  { id: 'policies', label: 'Policies' },
  { id: 'logs', label: 'System Log' },
  { id: 'org', label: 'Org and admin' },
] as const;

/** Heading text for a group id. */
export const CATALOG_GROUP_LABEL: Readonly<Record<CatalogGroupId, string>> = Object.fromEntries(
  CATALOG_GROUPS.map((group) => [group.id, group.label]),
) as Record<CatalogGroupId, string>;
