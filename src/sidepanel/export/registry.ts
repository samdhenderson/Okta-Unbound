/**
 * @module sidepanel/export/registry
 * @description Auto-assembles the available {@link EntityExport} descriptors.
 *
 * @remarks
 * - Every module under `./descriptors/` that default-exports an {@link EntityExport}, an
 *   array of them, or a `(deps) => ...` factory is registered automatically via
 *   `import.meta.glob`. Adding an export is adding one descriptor file; nothing here
 *   changes.
 * - The array form is for sibling descriptors that share a row shape and a join, so they
 *   can live in one file.
 */

import { EMPTY_BASKET, type SelectionBasket } from '@/sidepanel/selection/selectionStore';
import { isExportAvailable } from './fromSelection';
import type { EntityExport } from './types';
import type { ExportApiDeps } from './types.deps';

/** What one descriptor module may default-export. */
type DescriptorExport = EntityExport | EntityExport[];

/** A descriptor module: default-exports descriptor(s) or a factory producing them. */
interface DescriptorModule {
  default: DescriptorExport | ((deps: ExportApiDeps) => DescriptorExport);
}

// Eagerly import every descriptor module (excluding co-located tests). Vite/Vitest/
// Storybook all resolve this at build time.
const descriptorModules = import.meta.glob<DescriptorModule>(
  ['./descriptors/*.ts', '!./descriptors/*.test.ts'],
  { eager: true },
);

/**
 * Build the descriptor registry keyed by {@link EntityExport.id}.
 *
 * @param deps - Live search functions the Export tab assembles from `useOktaApi`
 *   (consumed by search-to-select factory descriptors).
 * @returns A map of descriptor id → descriptor, for the entity hub and engine.
 */
export function buildRegistry(deps: ExportApiDeps): Record<string, EntityExport> {
  const descriptors = Object.values(descriptorModules).flatMap((mod) => {
    const exported = mod.default;
    const produced = typeof exported === 'function' ? exported(deps) : exported;
    return Array.isArray(produced) ? produced : [produced];
  });

  return Object.fromEntries(descriptors.map((descriptor) => [descriptor.id, descriptor]));
}

/**
 * Descriptors for the entity hub, sorted by display name so the order does not
 * depend on filesystem glob ordering.
 *
 * A `from-selection` descriptor is listed only while the basket actually holds
 * an entity of a kind it accepts: an export of nothing is **absent**, not a
 * disabled row (`docs/claims.md`). Omitting `basket` therefore omits every
 * `from-selection` descriptor, because a caller that cannot see the basket cannot
 * know such an export is available.
 *
 * @param registry - The built descriptor registry.
 * @param basket - The current selection basket, when the caller has one.
 */
export function listDescriptors(
  registry: Record<string, EntityExport>,
  basket: SelectionBasket = EMPTY_BASKET,
): EntityExport[] {
  return Object.values(registry)
    .filter((descriptor) => isExportAvailable(descriptor, basket))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/**
 * The hub section a descriptor belongs to. Decided by structure, never by name,
 * so renaming a report cannot move it:
 *
 * - `selection`: the ticked entities (`context.kind === 'from-selection'`).
 * - `report`: a finding joined out of the snapshot (`source.kind === 'snapshot'`).
 * - `one-entity`: rows inside one group or app (`context.kind === 'search-to-select'`).
 * - `whole-org`: everything else, a whole-org list endpoint.
 */
export type ExportHubSection = 'selection' | 'whole-org' | 'one-entity' | 'report';

/** The hub's sections, in display order. */
const HUB_SECTION_ORDER: readonly ExportHubSection[] = [
  'selection',
  'whole-org',
  'one-entity',
  'report',
];

/**
 * Which hub section a descriptor is listed under.
 *
 * @param descriptor - Any registered descriptor.
 */
export function hubSectionOf(descriptor: EntityExport): ExportHubSection {
  if (descriptor.context.kind === 'from-selection') return 'selection';
  if (descriptor.source?.kind === 'snapshot') return 'report';
  if (descriptor.context.kind === 'search-to-select') return 'one-entity';
  return 'whole-org';
}

/** One hub section and the descriptors listed under it. */
export interface ExportHubGroup {
  /** Which section this is. */
  section: ExportHubSection;
  /** Its descriptors, in display-name order. */
  descriptors: EntityExport[];
}

/**
 * Group an already-listed descriptor set into hub sections, in display order
 * (selection, whole org, one entity, reports). A section with nothing in it is
 * omitted, so `selection` appears only while the basket feeds a selection
 * export. Order within a section is the input order, which is display name, from
 * {@link listDescriptors}.
 *
 * @param descriptors - The output of {@link listDescriptors}.
 */
export function groupDescriptors(descriptors: readonly EntityExport[]): ExportHubGroup[] {
  return HUB_SECTION_ORDER.map((section) => ({
    section,
    descriptors: descriptors.filter((descriptor) => hubSectionOf(descriptor) === section),
  })).filter((group) => group.descriptors.length > 0);
}
