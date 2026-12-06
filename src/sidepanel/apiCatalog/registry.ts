/**
 * @module sidepanel/apiCatalog/registry
 * @description Assembles the endpoint and parameter catalog from the files under
 * `./endpoints/` and `./params/`.
 *
 * @remarks
 * - Follows `sidepanel/export/registry.ts`. Every module is picked up by
 *   `import.meta.glob`, with its co-located test excluded, so adding a family means
 *   adding one file.
 * - Both lists are sorted deterministically. Glob order is a filesystem detail, and a
 *   suggestion list that reorders between machines is a bug nobody can reproduce.
 * - Duplicate endpoint ids throw at module load. A silently dropped duplicate would show
 *   up as a missing suggestion months later, in whichever file the glob visited second.
 *
 * @see docs/api-explorer.md
 */
import type { CatalogEndpoint, CatalogParam } from './types';

/** An endpoint module: default-exports its family. */
interface EndpointModule {
  default: readonly CatalogEndpoint[];
}

/** A parameter module: default-exports the parameters it describes. */
interface ParamModule {
  default: readonly CatalogParam[];
}

const endpointModules = import.meta.glob<EndpointModule>(
  ['./endpoints/*.ts', '!./endpoints/*.test.ts'],
  { eager: true },
);

const paramModules = import.meta.glob<ParamModule>(['./params/*.ts', '!./params/*.test.ts'], {
  eager: true,
});

/**
 * Every endpoint in the catalog, sorted by path then method.
 *
 * @remarks Sorted by path rather than by group so the order is a property of the
 * data; the browse view imposes its own grouping (`apiCatalog/groups`).
 */
export const CATALOG_ENDPOINTS: readonly CatalogEndpoint[] = Object.values(endpointModules)
  .flatMap((module) => module.default)
  .sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));

/** Every library parameter, sorted by name. */
export const CATALOG_PARAMS: readonly CatalogParam[] = Object.values(paramModules)
  .flatMap((module) => module.default)
  .sort((a, b) => a.name.localeCompare(b.name));

/** Endpoints by id, for the scope resolver and the hole picker. */
export const CATALOG_ENDPOINTS_BY_ID: ReadonlyMap<string, CatalogEndpoint> = (() => {
  const byId = new Map<string, CatalogEndpoint>();
  for (const endpoint of CATALOG_ENDPOINTS) {
    if (byId.has(endpoint.id)) {
      throw new Error(`Duplicate catalog endpoint id: ${endpoint.id}`);
    }
    byId.set(endpoint.id, endpoint);
  }
  return byId;
})();
